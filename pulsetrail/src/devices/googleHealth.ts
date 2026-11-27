/**
 * Google Health API client: browser OAuth (Google Identity Services token model),
 * paginated reads, history sync and near-live heart-rate polling.
 *
 * "Live" over the cloud means: as fresh as the Fitbit app's last sync with the
 * watch (typically every few minutes while the app is open). For true second-by-
 * second data use the Bluetooth path (bleHeartRate.ts).
 */
import { store } from "../lib/db";
import { appData } from "../state/app";
import { live, pushHeartRate } from "../state/live";
import type { DailyHealth } from "../lib/types";
import { GH_BASE_URL, GH_SCOPES, GH_TYPES, GOOGLE_CLIENT_ID, dataPointsPath, timeRangeParams, type GhMetric } from "./googleHealthConfig";
import { VALUE_KEYS, normalizeExercise, normalizeSleep, samples, toDaily } from "./googleHealthNormalize";

interface TokenResponse { access_token: string; expires_in: number; error?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void }
declare global {
  interface Window {
    google?: { accounts: { oauth2: {
      initTokenClient(c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { message?: string }) => void }): TokenClient;
      revoke(token: string, cb?: () => void): void;
    } } };
  }
}

let token: { value: string; exp: number } | undefined;
let pollTimer: number | undefined;

const setG = (patch: Partial<ReturnType<typeof live.get>["google"]>) => live.set((s) => ({ google: { ...s.google, ...patch } }));

export const googleConfigured = () => Boolean(GOOGLE_CLIENT_ID);

function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Couldn't load Google Identity Services."));
    document.head.appendChild(s);
  });
}

export async function connectGoogle(): Promise<void> {
  if (!googleConfigured()) {
    setG({ status: "error", error: "Set VITE_GOOGLE_CLIENT_ID in .env (see README) to enable Google sign-in." });
    return;
  }
  setG({ status: "connecting", error: undefined });
  try {
    await loadGis();
    await new Promise<void>((resolve, reject) => {
      const client = window.google!.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: GH_SCOPES.join(" "),
        callback: (r) => {
          if (r.error || !r.access_token) return reject(new Error(r.error ?? "Authorization failed"));
          // Token lives in memory only — never persisted — and is refreshed via the same popup flow.
          token = { value: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 };
          resolve();
        },
        error_callback: (e) => reject(new Error(e.message ?? "Sign-in was closed")),
      });
      client.requestAccessToken({ prompt: "" });
    });
    setG({ status: "connected" });
    await syncHistory(30);
  } catch (e) {
    setG({ status: "error", error: e instanceof Error ? e.message : String(e) });
  }
}

export function disconnectGoogle() {
  stopLivePolling();
  if (token) window.google?.accounts.oauth2.revoke(token.value);
  token = undefined;
  setG({ status: "idle", lastSync: undefined, error: undefined });
}

async function ghFetch(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  if (!token || Date.now() > token.exp) throw new Error("Google session expired — reconnect.");
  const url = new URL(GH_BASE_URL + path);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token.value}` } });
  if (res.status === 401) {
    token = undefined;
    throw new Error("Google session expired — reconnect.");
  }
  if (!res.ok) throw new Error(`Google Health API ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

/** List every data point of a type in [start, end), following nextPageToken. */
export async function listPoints(metric: GhMetric, start: Date, end: Date): Promise<unknown[]> {
  const out: unknown[] = [];
  let pageToken: string | undefined;
  do {
    const params = { ...timeRangeParams(start, end), ...(pageToken ? { pageToken } : {}) };
    const body = await ghFetch(dataPointsPath(GH_TYPES[metric]), params);
    const items = (body.dataPoints ?? body.points ?? body.items ?? []) as unknown[];
    out.push(...items);
    pageToken = body.nextPageToken as string | undefined;
  } while (pageToken);
  return out;
}

/** Fetch one metric but never let one missing/unsupported type abort the whole sync. */
async function safe<T>(label: string, fn: () => Promise<T>, errors: string[]): Promise<T | undefined> {
  try {
    return await fn();
  } catch (e) {
    errors.push(`${label}: ${e instanceof Error ? e.message : e}`);
    return undefined;
  }
}

export async function syncHistory(days = 30): Promise<void> {
  const end = new Date();
  const start = new Date(end.getTime() - days * 864e5);
  const errors: string[] = [];
  const daily: DailyHealth[] = [];

  const dailyMetrics: [GhMetric, keyof typeof VALUE_KEYS, "sum" | "mean", keyof DailyHealth][] = [
    ["steps", "steps", "sum", "steps"],
    ["distance", "distance", "sum", "distance"],
    ["calories", "calories", "sum", "calories"],
    ["activeMinutes", "activeMinutes", "sum", "activeMinutes"],
    ["restingHr", "restingHr", "mean", "restingHr"],
    ["hrv", "hrv", "mean", "hrv"],
    ["spo2", "spo2", "mean", "spo2"],
    ["respiratoryRate", "respiratoryRate", "mean", "respiratoryRate"],
    ["skinTemp", "skinTemp", "mean", "skinTempDelta"],
  ];
  await Promise.all(
    dailyMetrics.map(async ([metric, keys, mode, field]) => {
      const pts = await safe(metric, () => listPoints(metric, start, end), errors);
      if (pts) daily.push(...toDaily(samples(pts, VALUE_KEYS[keys]), mode, field));
    }),
  );
  const sleep = await safe("sleep", () => listPoints("sleep", start, end), errors);
  if (sleep) daily.push(...normalizeSleep(sleep));
  await store.mergeDaily(daily);

  const ex = await safe("exercise", () => listPoints("exercise", start, end), errors);
  if (ex) await store.putActivities(normalizeExercise(ex));

  await appData.reload();
  setG({ lastSync: Date.now(), error: errors.length === dailyMetrics.length + 2 ? errors[0] : undefined });
  if (errors.length) console.warn("[google-health] partial sync", errors);
}

/** Poll intraday heart rate and feed the live stream. */
export function startLivePolling(intervalMs = 60_000) {
  stopLivePolling();
  let lastT = Date.now() - 15 * 60_000;
  const tick = async () => {
    try {
      const pts = await listPoints("heartRate", new Date(lastT), new Date());
      for (const s of samples(pts, VALUE_KEYS.heartRate)) {
        if (s.t > lastT) {
          pushHeartRate(s.v, "google", s.t);
          lastT = s.t;
        }
      }
      setG({ lastSync: Date.now(), error: undefined });
    } catch (e) {
      setG({ error: e instanceof Error ? e.message : String(e) });
    }
  };
  void tick();
  pollTimer = window.setInterval(tick, intervalMs);
  setG({ polling: true });
}

export function stopLivePolling() {
  if (pollTimer) window.clearInterval(pollTimer);
  pollTimer = undefined;
  setG({ polling: false });
}

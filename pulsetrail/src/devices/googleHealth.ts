/**
 * Google Health API client (Fitbit Air, Pixel Watch and other Fitbit devices).
 *
 * - Sign-in: Google Identity Services token model (browser-only OAuth, no
 *   client secret). Access tokens live in memory and are never stored.
 * - Sync: paginated reads per data type; one failing type never aborts the rest,
 *   and each type's result is reported for the diagnostics panel.
 * - Freshness: background sync every N minutes and when the tab regains focus,
 *   plus optional 60 s heart-rate polling. Cloud data is as fresh as the watch's
 *   last sync with the Fitbit app; for second-by-second HR use Bluetooth.
 */
import { store } from "../lib/db";
import type { DailyHealth } from "../lib/types";
import { appData } from "../state/app";
import { live, pushHeartRate } from "../state/live";
import { dataPointsPath, ghConfig, isValidClientId, timeRangeParams, type GhMetric } from "./googleHealthConfig";
import { VALUE_KEYS, normalizeExercise, normalizeSleep, samples, toDaily } from "./googleHealthNormalize";

interface TokenResponse { access_token: string; expires_in: number; error?: string; error_description?: string }
interface TokenClient { requestAccessToken(o?: { prompt?: string }): void }
declare global {
  interface Window {
    google?: { accounts: { oauth2: {
      initTokenClient(c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type?: string; message?: string }) => void }): TokenClient;
      revoke(token: string, cb?: () => void): void;
    } } };
  }
}

const REMEMBER_KEY = "pulsetrail.google-connected";
let token: { value: string; exp: number } | undefined;
let pollTimer: number | undefined;
let syncTimer: number | undefined;

const setG = (patch: Partial<ReturnType<typeof live.get>["google"]>) => live.set((s) => ({ google: { ...s.google, ...patch } }));
const remember = (v: boolean) => { try { v ? localStorage.setItem(REMEMBER_KEY, "1") : localStorage.removeItem(REMEMBER_KEY); } catch { /* ignore */ } };
export const wasConnected = () => { try { return localStorage.getItem(REMEMBER_KEY) === "1"; } catch { return false; } };

export const googleConfigured = () => isValidClientId(ghConfig().clientId);
export const isSignedIn = () => !!token && Date.now() < token.exp;

function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => (window.google?.accounts?.oauth2 ? resolve() : reject(new Error("Google sign-in loaded but isn't available.")));
    s.onerror = () => reject(new Error("Couldn't reach Google sign-in. If you're in the hosted preview, Google is blocked there: run PulseTrail locally or on your own site to connect."));
    document.head.appendChild(s);
    setTimeout(() => reject(new Error("Google sign-in took too long to load. Check your connection and try again.")), 15000);
  });
}

/** Opens Google's consent popup. Must be called from a click. */
export async function connectGoogle(): Promise<boolean> {
  const cfg = ghConfig();
  if (!isValidClientId(cfg.clientId)) {
    setG({ status: "error", error: "Add your Google OAuth client ID first (it ends in .apps.googleusercontent.com)." });
    return false;
  }
  setG({ status: "connecting", error: undefined });
  try {
    await loadGis();
    await new Promise<void>((resolve, reject) => {
      const client = window.google!.accounts.oauth2.initTokenClient({
        client_id: cfg.clientId.trim(),
        scope: cfg.scopes.join(" "),
        callback: (r) => {
          if (r.error || !r.access_token) return reject(new Error(friendlyAuthError(r.error, r.error_description)));
          token = { value: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 };
          resolve();
        },
        error_callback: (e) => reject(new Error(e.type === "popup_closed" ? "The Google window was closed before you finished." : e.type === "popup_failed_to_open" ? "Your browser blocked the Google window. Allow pop-ups for this site and try again." : e.message ?? "Sign-in failed.")),
      });
      client.requestAccessToken({ prompt: wasConnected() ? "" : "consent" });
    });
    remember(true);
    setG({ status: "connected" });
    startAutoSync();
    void syncHistory(ghConfig().historyDays);
    return true;
  } catch (e) {
    setG({ status: "error", error: e instanceof Error ? e.message : String(e) });
    return false;
  }
}

function friendlyAuthError(code?: string, desc?: string) {
  if (code === "access_denied") return "Access wasn't granted. Allow PulseTrail to read your health data to sync.";
  if (code === "invalid_client" || code === "unauthorized_client") return "Google didn't recognise this client ID, or this site isn't one of its Authorized JavaScript origins.";
  if (code === "invalid_scope") return "Google rejected a permission scope. Check the scopes under Advanced.";
  return desc || code || "Authorization failed.";
}

export function disconnectGoogle() {
  stopLivePolling();
  stopAutoSync();
  if (token) window.google?.accounts.oauth2.revoke(token.value);
  token = undefined;
  remember(false);
  setG({ status: "idle", lastSync: undefined, error: undefined, report: undefined });
}

async function ghFetch(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  if (!isSignedIn()) {
    setG({ status: "error", error: "Your Google session expired. Reconnect to keep syncing." });
    throw new Error("Session expired");
  }
  const url = new URL(ghConfig().baseUrl.replace(/\/$/, "") + path);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${token!.value}` } });
  } catch {
    throw new Error("Network error. The API host may be blocked here or unreachable.");
  }
  if (res.status === 401) {
    token = undefined;
    setG({ status: "error", error: "Your Google session expired. Reconnect to keep syncing." });
    throw new Error("401 Unauthorized");
  }
  if (!res.ok) throw new Error(`${res.status} ${res.statusText || ""} ${(await res.text()).slice(0, 160)}`.trim());
  return res.json();
}

/** List every data point of a type in [start, end), following nextPageToken. */
export async function listPoints(metric: GhMetric, start: Date, end: Date, maxPages = 20): Promise<unknown[]> {
  const out: unknown[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const params = { ...timeRangeParams(start, end), ...(pageToken ? { pageToken } : {}) };
    const body = await ghFetch(dataPointsPath(ghConfig().types[metric]), params);
    out.push(...((body.dataPoints ?? body.points ?? body.items ?? []) as unknown[]));
    pageToken = body.nextPageToken as string | undefined;
  } while (pageToken && ++pages < maxPages);
  return out;
}

const DAILY: [GhMetric, keyof typeof VALUE_KEYS, "sum" | "mean", keyof DailyHealth][] = [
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

let syncing: Promise<void> | undefined;

/** Pull recent history for every enabled data type and merge it into local storage. */
export function syncHistory(days = ghConfig().historyDays): Promise<void> {
  syncing ??= doSync(days).finally(() => (syncing = undefined));
  return syncing;
}

async function doSync(days: number) {
  if (!isSignedIn()) return;
  const cfg = ghConfig();
  const end = new Date();
  const start = new Date(end.getTime() - days * 864e5);
  const report: NonNullable<ReturnType<typeof live.get>["google"]["report"]> = {};
  const daily: DailyHealth[] = [];
  setG({ syncing: true });

  const run = async (metric: GhMetric, handle: (pts: unknown[]) => number) => {
    if (!cfg.enabled[metric]) return;
    try {
      const pts = await listPoints(metric, start, end);
      report[metric] = { ok: true, count: handle(pts) };
    } catch (e) {
      report[metric] = { ok: false, count: 0, error: e instanceof Error ? e.message : String(e) };
    }
  };

  await Promise.all([
    ...DAILY.map(([metric, keys, mode, field]) => run(metric, (pts) => {
      const rows = toDaily(samples(pts, VALUE_KEYS[keys]), mode, field);
      daily.push(...rows);
      return rows.length;
    })),
    run("sleep", (pts) => {
      const rows = normalizeSleep(pts);
      daily.push(...rows);
      return rows.length;
    }),
  ]);
  try { await store.mergeDaily(daily); } catch { /* storage blocked: data still shown this session below */ }
  let workouts: Awaited<ReturnType<typeof normalizeExercise>> = [];
  await run("exercise", (pts) => (workouts = normalizeExercise(pts)).length);
  if (workouts.length) try { await store.putActivities(workouts); } catch { /* ignore */ }
  await appData.reload();

  const failures = Object.values(report).filter((r) => !r.ok).length;
  const total = Object.keys(report).length;
  setG({
    syncing: false,
    lastSync: Date.now(),
    report,
    error: total && failures === total ? `No data types synced. First error: ${Object.values(report)[0]?.error}` : undefined,
  });
}

/** Quick check of one cheap endpoint; returns status, timing and a sample point to verify the field mapping. */
export async function testConnection(): Promise<{ ok: boolean; ms: number; message: string; sample?: string }> {
  const t0 = performance.now();
  try {
    const pts = await listPoints("steps", new Date(Date.now() - 2 * 864e5), new Date(), 1);
    const ms = Math.round(performance.now() - t0);
    return { ok: true, ms, message: `Connected. ${pts.length} step records in the last 48 hours.`, sample: pts[0] ? JSON.stringify(pts[0], null, 2).slice(0, 1200) : undefined };
  } catch (e) {
    return { ok: false, ms: Math.round(performance.now() - t0), message: e instanceof Error ? e.message : String(e) };
  }
}

function onFocus() {
  const last = live.get().google.lastSync ?? 0;
  if (isSignedIn() && Date.now() - last > 5 * 60_000) void syncHistory(2);
}

export function startAutoSync() {
  stopAutoSync();
  const min = ghConfig().autoSyncMin;
  if (min > 0) syncTimer = window.setInterval(() => isSignedIn() && syncHistory(2), min * 60_000);
  window.addEventListener("focus", onFocus);
}

export function stopAutoSync() {
  if (syncTimer) window.clearInterval(syncTimer);
  syncTimer = undefined;
  window.removeEventListener("focus", onFocus);
}

/** Poll intraday heart rate every minute and feed the live stream. */
export function startLivePolling(intervalMs = 60_000) {
  stopLivePolling();
  let lastT = Date.now() - 15 * 60_000;
  const tick = async () => {
    try {
      const pts = await listPoints("heartRate", new Date(lastT), new Date(), 2);
      for (const s of samples(pts, VALUE_KEYS.heartRate)) {
        if (s.t > lastT) {
          pushHeartRate(s.v, "google", s.t);
          lastT = s.t;
        }
      }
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

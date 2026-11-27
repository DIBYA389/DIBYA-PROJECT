import { createStore } from "./createStore";
import { rmssd } from "../devices/hrParser";

export type HrSource = "ble" | "google" | "sim";
export type LinkStatus = "idle" | "connecting" | "connected" | "reconnecting" | "error" | "unsupported";

export interface LiveState {
  hr?: number;
  hrAt?: number;
  hrSource?: HrSource;
  contact?: boolean;
  liveHrv?: number;
  /** last ~10 minutes of readings for the live chart */
  history: { t: number; hr: number }[];
  rr: number[];
  ble: { status: LinkStatus; device?: string; battery?: number; error?: string };
  google: {
    status: LinkStatus;
    lastSync?: number;
    error?: string;
    polling: boolean;
    syncing?: boolean;
    /** Per-data-type result of the last sync, for the diagnostics panel. */
    report?: Record<string, { ok: boolean; count: number; error?: string }>;
  };
  sim: boolean;
}

export const live = createStore<LiveState>({
  history: [],
  rr: [],
  ble: { status: typeof navigator !== "undefined" && "bluetooth" in navigator ? "idle" : "unsupported" },
  google: { status: "idle", polling: false },
  sim: false,
});

const WINDOW_MS = 10 * 60 * 1000;

/** Single entry point for every HR source so the UI and recorder see one stream. */
export function pushHeartRate(bpm: number, source: HrSource, t = Date.now(), rr: number[] = [], contact?: boolean) {
  if (!(bpm > 20 && bpm < 250)) return;
  live.set((s) => {
    // A BLE strap/watch beats polled cloud data and the simulator; don't let lower-priority sources clobber it.
    const rank = { ble: 3, google: 2, sim: 1 } as const;
    const fresh = s.hrAt !== undefined && t - s.hrAt < 5000;
    if (fresh && s.hrSource && rank[source] < rank[s.hrSource]) return {};
    const history = [...s.history.filter((h) => t - h.t < WINDOW_MS), { t, hr: bpm }];
    const allRR = rr.length ? [...s.rr, ...rr].slice(-120) : s.rr;
    return { hr: bpm, hrAt: t, hrSource: source, contact, history, rr: allRR, liveHrv: rmssd(allRR) ?? s.liveHrv };
  });
}

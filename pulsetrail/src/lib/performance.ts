/**
 * Advanced running performance & load analytics.
 *
 * - VDOT, race prediction and training paces: Daniels & Gilbert (1979) oxygen-cost
 *   and drop-dead equations, as used in "Daniels' Running Formula".
 * - Riegel (1981) endurance model as a cross-check.
 * - Acute:chronic workload ratio (Gabbett 2016), training monotony & strain (Foster 1998).
 * - Efficiency factor and aerobic decoupling (Friel / TrainingPeaks conventions).
 * - Interval detection from smoothed speed.
 */
import { activeClock, dayKey } from "./metrics";
import type { Activity, TrackPoint } from "./types";

/* ------------------------------------------------------------------ */
/* VDOT                                                               */
/* ------------------------------------------------------------------ */

/** Oxygen cost (ml/kg/min) of running at v metres per minute. */
export const vo2AtVelocity = (v: number) => -4.6 + 0.182258 * v + 0.000104 * v * v;

/** Fraction of VO₂max sustainable for a race lasting t minutes. */
export const fractionSustainable = (tMin: number) => 0.8 + 0.1894393 * Math.exp(-0.012778 * tMin) + 0.2989558 * Math.exp(-0.1932605 * tMin);

/** VDOT from a race (or all-out effort) of distM metres in timeSec seconds. */
export function vdotFromRace(distM: number, timeSec: number): number {
  const t = timeSec / 60;
  return vo2AtVelocity(distM / t) / fractionSustainable(t);
}

/** Predicted race time (s) for a distance at a given VDOT, by bisection on time. */
export function predictTime(vdot: number, distM: number): number {
  let lo = distM / 1000 * 60; // 1 min/km: impossibly fast
  let hi = distM / 1000 * 60 * 20; // 20 min/km: walking
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (vdotFromRace(distM, mid) > vdot) lo = mid; // too fast for this VDOT
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Velocity (m/min) at which running costs `vo2` ml/kg/min (inverse of the cost equation). */
export function velocityAtVo2(vo2: number): number {
  const a = 0.000104, b = 0.182258, c = -4.6 - vo2;
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

/** Seconds per km at a fraction of VDOT. */
export const paceAtFraction = (vdot: number, frac: number) => 60000 / velocityAtVo2(vdot * frac);

export interface PaceZone {
  key: "E" | "M" | "T" | "I" | "R";
  name: string;
  purpose: string;
  /** seconds per km, [slow, fast] */
  range: [number, number];
}

/** Daniels training intensities expressed as %VO₂max (VDOT). */
export function paceZones(vdot: number): PaceZone[] {
  const z = (key: PaceZone["key"], name: string, purpose: string, lo: number, hi: number): PaceZone => ({ key, name, purpose, range: [paceAtFraction(vdot, lo), paceAtFraction(vdot, hi)] });
  return [
    z("E", "Easy", "Aerobic base, recovery, long runs", 0.59, 0.74),
    z("M", "Marathon", "Race-specific endurance", 0.75, 0.84),
    z("T", "Threshold", "Lactate clearance; 'comfortably hard'", 0.83, 0.88),
    z("I", "Interval", "VO₂max; 3–5 min reps", 0.95, 1.0),
    z("R", "Repetition", "Speed and economy; short reps", 1.05, 1.1),
  ];
}

/** Riegel: T2 = T1 · (D2/D1)^1.06 */
export const riegel = (t1: number, d1: number, d2: number, k = 1.06) => t1 * Math.pow(d2 / d1, k);

export const RACES = [
  { key: "5k", label: "5K", m: 5000 },
  { key: "10k", label: "10K", m: 10000 },
  { key: "half", label: "Half marathon", m: 21097.5 },
  { key: "marathon", label: "Marathon", m: 42195 },
] as const;
export type RaceKey = (typeof RACES)[number]["key"];

export interface FitnessEstimate {
  vdot: number;
  source: string;
  /** The effort it came from, if any. */
  basis?: { distM: number; time: number; date: number; activityId: string };
}

/**
 * Current VDOT: best VDOT among best efforts (≥ 1 mile) in the last `days` days.
 * Falls back to a VO₂max estimate (scaled, since VO₂max overstates race fitness
 * for runners who rarely race) when there are no qualifying efforts.
 */
export function currentVdot(
  activities: Activity[],
  bestById: Map<string, Map<number, number>>,
  vo2maxFallback?: number,
  days = 90,
  now = Date.now(),
): FitnessEstimate | undefined {
  let best: FitnessEstimate | undefined;
  for (const a of activities) {
    if (a.sport !== "run" || a.startTime < now - days * 864e5) continue;
    for (const [d, t] of bestById.get(a.id) ?? []) {
      if (d < 1600) continue;
      const v = vdotFromRace(d, t);
      if (!best || v > best.vdot) best = { vdot: v, source: "best effort", basis: { distM: d, time: t, date: a.startTime, activityId: a.id } };
    }
  }
  if (best) return { ...best, vdot: Math.round(best.vdot * 10) / 10 };
  if (vo2maxFallback) return { vdot: Math.round(vo2maxFallback * 0.9 * 10) / 10, source: "VO₂max estimate" };
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Load management                                                    */
/* ------------------------------------------------------------------ */

export interface LoadDay {
  date: string;
  load: number;
  acute: number; // 7-day average
  chronic: number; // 28-day average
  acwr?: number;
}

/** Daily load series with rolling 7/28-day averages and their ratio. */
export function loadSeries(daily: Map<string, number>, days: number, now = Date.now()): LoadDay[] {
  const all: { date: string; load: number }[] = [];
  const base = new Date(now);
  base.setHours(12, 0, 0, 0);
  for (let i = days + 27; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    const k = dayKey(d.getTime());
    all.push({ date: k, load: daily.get(k) ?? 0 });
  }
  const out: LoadDay[] = [];
  for (let i = 27; i < all.length; i++) {
    const acute = all.slice(i - 6, i + 1).reduce((s, x) => s + x.load, 0) / 7;
    const chronic = all.slice(i - 27, i + 1).reduce((s, x) => s + x.load, 0) / 28;
    out.push({ ...all[i], acute, chronic, acwr: chronic > 5 ? acute / chronic : undefined });
  }
  return out;
}

export type AcwrZone = "low" | "optimal" | "caution" | "high";
export const acwrZone = (r: number): AcwrZone => (r < 0.8 ? "low" : r <= 1.3 ? "optimal" : r <= 1.5 ? "caution" : "high");
export const ACWR_COLOR: Record<AcwrZone, string> = { low: "#7fb2e5", optimal: "#22d37c", caution: "#f5c542", high: "#ff4d5e" };
export const ACWR_LABEL: Record<AcwrZone, string> = {
  low: "Detraining: load is well below what you're used to",
  optimal: "Sweet spot: building fitness with low injury risk",
  caution: "Caution: load is rising faster than your body is used to",
  high: "High risk: a sharp spike vs your 4-week norm",
};

/** Foster: monotony = mean / SD of daily load across a week; strain = weekly load × monotony. */
export function monotony(weekLoads: number[]): { monotony: number; strain: number; total: number } {
  const n = weekLoads.length;
  const total = weekLoads.reduce((a, b) => a + b, 0);
  const mean = total / n;
  const sd = Math.sqrt(weekLoads.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const m = sd > 0 ? mean / sd : mean > 0 ? 10 : 0;
  return { monotony: Math.min(10, m), strain: total * Math.min(10, m), total };
}

/* ------------------------------------------------------------------ */
/* Efficiency & decoupling                                            */
/* ------------------------------------------------------------------ */

/** Efficiency factor: metres per minute per heartbeat-per-minute (higher = fitter). */
export function efficiencyFactor(a: Pick<Activity, "distance" | "movingTime" | "avgHr">): number | undefined {
  if (!a.avgHr || a.movingTime < 600 || a.distance < 1000) return undefined;
  return (a.distance / (a.movingTime / 60)) / a.avgHr;
}

/**
 * Aerobic decoupling (Pa:HR): how much the speed/HR ratio fades from the first to
 * the second half of the moving time. < 5 % suggests good aerobic endurance.
 */
export function aerobicDecoupling(points: TrackPoint[]): number | undefined {
  const pts = points.filter((p) => !p.paused);
  if (pts.length < 20) return undefined;
  const clock = activeClock(pts);
  const total = clock[clock.length - 1];
  if (total < 20 * 60) return undefined;
  const half = (from: number, to: number) => {
    const idx = pts.map((_, i) => i).filter((i) => clock[i] >= from && clock[i] <= to);
    if (idx.length < 5) return undefined;
    const d = (pts[idx[idx.length - 1]].dist ?? 0) - (pts[idx[0]].dist ?? 0);
    const t = clock[idx[idx.length - 1]] - clock[idx[0]];
    const hrs = idx.map((i) => pts[i].hr).filter((h): h is number => typeof h === "number");
    if (!hrs.length || t <= 0) return undefined;
    return d / t / (hrs.reduce((a, b) => a + b, 0) / hrs.length);
  };
  // Skip the first 10 % (warm-up HR lag distorts the first half).
  const a = half(total * 0.1, total * 0.55);
  const b = half(total * 0.55, total);
  if (!a || !b) return undefined;
  return ((a - b) / a) * 100;
}

/* ------------------------------------------------------------------ */
/* Interval detection                                                 */
/* ------------------------------------------------------------------ */

export interface Rep {
  index: number;
  kind: "work" | "recovery";
  startIndex: number;
  endIndex: number;
  distance: number;
  time: number;
  avgHr?: number;
  /** "Warm-up" / "Cool-down" for the first and last non-work blocks. */
  label?: string;
}

/**
 * Finds structured work/recovery reps: speed smoothed over ~20 s; samples faster
 * than the midpoint between median and 90th-percentile speed are "work"; work
 * blocks must last ≥ 45 s and cover ≥ 150 m. Returns [] unless ≥ 3 work reps.
 */
export function detectIntervals(points: TrackPoint[]): Rep[] {
  const pts = points.filter((p) => typeof p.dist === "number");
  if (pts.length < 60) return [];
  const clock = activeClock(pts);
  const speed: number[] = pts.map((_, i) => {
    let j = i;
    while (j > 0 && clock[i] - clock[j] < 20) j--;
    const dt = clock[i] - clock[j];
    return dt > 0 ? ((pts[i].dist ?? 0) - (pts[j].dist ?? 0)) / dt : 0;
  });
  const sorted = [...speed].sort((a, b) => a - b);
  const med = sorted[Math.floor(sorted.length * 0.5)];
  const p90 = sorted[Math.floor(sorted.length * 0.9)];
  if (p90 < med * 1.12) return []; // steady effort: no meaningful intervals
  const thr = (med + p90) / 2;

  const blocks: { work: boolean; s: number; e: number }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const work = speed[i] >= thr;
    const last = blocks[blocks.length - 1];
    if (last && last.work === work) last.e = i;
    else blocks.push({ work, s: i, e: i });
  }
  const mk = (b: { work: boolean; s: number; e: number }, index: number): Rep => {
    const hrs = pts.slice(b.s, b.e + 1).map((p) => p.hr).filter((h): h is number => typeof h === "number");
    return {
      index, kind: b.work ? "work" : "recovery", startIndex: b.s, endIndex: b.e,
      distance: (pts[b.e].dist ?? 0) - (pts[b.s].dist ?? 0), time: clock[b.e] - clock[b.s],
      avgHr: hrs.length ? hrs.reduce((a, c) => a + c, 0) / hrs.length : undefined,
    };
  };
  // Merge short blips into their neighbours, then keep real work reps.
  const merged: typeof blocks = [];
  for (const b of blocks) {
    const dur = clock[b.e] - clock[b.s];
    const prev = merged[merged.length - 1];
    if (prev && (dur < 15 || prev.work === b.work)) prev.e = b.e;
    else merged.push({ ...b });
  }
  // Work blocks too short to be reps become part of the surrounding recovery.
  const qualifies = (b: { work: boolean; s: number; e: number }) =>
    b.work && clock[b.e] - clock[b.s] >= 45 && (pts[b.e].dist ?? 0) - (pts[b.s].dist ?? 0) >= 150;
  const final: typeof blocks = [];
  for (const b of merged) {
    const work = qualifies(b);
    const prev = final[final.length - 1];
    if (prev && !prev.work && !work) prev.e = b.e;
    else final.push({ ...b, work });
  }
  if (final.filter((b) => b.work).length < 3) return [];
  let w = 0, r = 0;
  return final.map((b, i) => {
    const rep = mk(b, 0);
    if (rep.kind === "work") return { ...rep, index: ++w };
    const label = i === 0 ? "Warm-up" : i === final.length - 1 ? "Cool-down" : undefined;
    return { ...rep, index: ++r, label };
  });
}

/* ------------------------------------------------------------------ */
/* Matched activities                                                 */
/* ------------------------------------------------------------------ */

/** Other activities on the same route: same planned route, or same start ±100 m and distance ±8 %. */
export function matchedActivities(a: Activity, all: Activity[]): Activity[] {
  const s = a.points.find((p) => p.lat !== undefined);
  return all
    .filter((b) => b.id !== a.id && b.sport === a.sport)
    .filter((b) => {
      if (a.routeId && b.routeId === a.routeId) return Math.abs(b.distance - a.distance) / a.distance < 0.15;
      const t = b.points.find((p) => p.lat !== undefined);
      if (!s || !t) return false;
      const near = Math.abs(s.lat! - t.lat!) < 0.0009 && Math.abs(s.lon! - t.lon!) < 0.0012;
      return near && Math.abs(b.distance - a.distance) / a.distance < 0.08;
    })
    .sort((x, y) => x.startTime - y.startTime);
}

import { elevationGain, withCumulativeDistance } from "./geo";
import type { Activity, DailyHealth, Profile, Sport, TrackPoint } from "./types";

/* ------------------------------------------------------------------ */
/* Heart-rate zones (Karvonen / heart-rate reserve)                   */
/* ------------------------------------------------------------------ */

export interface Zone {
  index: number;
  name: string;
  min: number;
  max: number;
  color: string;
}

const ZONE_DEF = [
  { name: "Recovery", lo: 0.5, hi: 0.6, color: "#8fb8de" },
  { name: "Endurance", lo: 0.6, hi: 0.7, color: "#4caf7d" },
  { name: "Tempo", lo: 0.7, hi: 0.8, color: "#f2c037" },
  { name: "Threshold", lo: 0.8, hi: 0.9, color: "#f08a24" },
  { name: "Anaerobic", lo: 0.9, hi: 1.0, color: "#e03e2d" },
];

export function hrZones(maxHr: number, restingHr: number): Zone[] {
  const hrr = maxHr - restingHr;
  return ZONE_DEF.map((z, i) => ({
    index: i + 1,
    name: z.name,
    min: Math.round(restingHr + z.lo * hrr),
    max: Math.round(restingHr + z.hi * hrr),
    color: z.color,
  }));
}

/** 0 = below zone 1, otherwise 1..5. */
export function zoneOf(hr: number, zones: Zone[]): number {
  if (hr < zones[0].min) return 0;
  for (let i = zones.length - 1; i >= 0; i--) if (hr >= zones[i].min) return zones[i].index;
  return 0;
}

/** Seconds between consecutive active samples; long gaps are capped so dropouts don't inflate totals. */
function activeDeltas(points: TrackPoint[], capSec = 30): number[] {
  const out = [0];
  for (let i = 1; i < points.length; i++) {
    const dt = (points[i].t - points[i - 1].t) / 1000;
    out.push(points[i].paused ? 0 : Math.min(Math.max(dt, 0), capSec));
  }
  return out;
}

/** Seconds spent in each zone; index 0 = below zone 1. */
export function timeInZones(points: TrackPoint[], zones: Zone[]): number[] {
  const res = new Array(zones.length + 1).fill(0);
  const dts = activeDeltas(points);
  for (let i = 1; i < points.length; i++) {
    const hr = points[i].hr;
    if (typeof hr === "number") res[zoneOf(hr, zones)] += dts[i];
  }
  return res;
}

/* ------------------------------------------------------------------ */
/* Training load                                                      */
/* ------------------------------------------------------------------ */

const trimpK = (sex: Profile["sex"]) => (sex === "male" ? 1.92 : sex === "female" ? 1.67 : 1.795);

/** Banister TRIMP: Σ Δt(min) · HRr · 0.64 · e^(k·HRr). */
export function trimp(points: TrackPoint[], p: Pick<Profile, "maxHr" | "restingHr" | "sex">): number {
  const k = trimpK(p.sex);
  const dts = activeDeltas(points);
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const hr = points[i].hr;
    if (typeof hr !== "number") continue;
    const hrr = Math.min(1, Math.max(0, (hr - p.restingHr) / (p.maxHr - p.restingHr)));
    total += (dts[i] / 60) * hrr * 0.64 * Math.exp(k * hrr);
  }
  return total;
}

export interface FitnessDay {
  date: string;
  load: number;
  fitness: number; // CTL, 42-day
  fatigue: number; // ATL, 7-day
  form: number; // TSB = yesterday's CTL − ATL
}

export function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Performance-management chart (Banister impulse-response, EWMA form). */
export function fitnessSeries(activities: Pick<Activity, "startTime" | "load">[], days: number, today = Date.now()): FitnessDay[] {
  const loadByDay = new Map<string, number>();
  for (const a of activities) {
    const k = dayKey(a.startTime);
    loadByDay.set(k, (loadByDay.get(k) ?? 0) + (a.load ?? 0));
  }
  // Warm up over 3× the CTL constant so the visible window isn't biased by a cold start.
  const warm = 126;
  const out: FitnessDay[] = [];
  let ctl = 0, atl = 0;
  const base = new Date(today);
  base.setHours(12, 0, 0, 0);
  for (let i = days + warm - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    const k = dayKey(d.getTime());
    const load = loadByDay.get(k) ?? 0;
    const form = ctl - atl;
    ctl += (load - ctl) / 42;
    atl += (load - atl) / 7;
    if (i < days) out.push({ date: k, load, fitness: ctl, fatigue: atl, form });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Splits & best efforts                                              */
/* ------------------------------------------------------------------ */

/** Cumulative active (non-paused) seconds per point. */
export function activeClock(points: TrackPoint[]): number[] {
  const out: number[] = [];
  let acc = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0 && !points[i].paused) acc += Math.max(0, (points[i].t - points[i - 1].t) / 1000);
    out.push(acc);
  }
  return out;
}

export interface Split {
  index: number;
  distance: number; // metres in this split
  time: number; // seconds
  avgHr?: number;
  elevation: number;
}

function interpTime(dist: number[], clock: number[], target: number): number {
  let lo = 0, hi = dist.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (dist[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return clock[0];
  const d0 = dist[lo - 1], d1 = dist[lo];
  const f = d1 === d0 ? 0 : (target - d0) / (d1 - d0);
  return clock[lo - 1] + f * (clock[lo] - clock[lo - 1]);
}

export function splits(points: TrackPoint[], splitM = 1000): Split[] {
  if (points.length < 2) return [];
  const pts = points[0].dist === undefined ? withCumulativeDistance(points) : points;
  const dist = pts.map((p) => p.dist ?? 0);
  const clock = activeClock(pts);
  const total = dist[dist.length - 1];
  const out: Split[] = [];
  for (let start = 0, i = 1; start < total; start += splitM, i++) {
    const end = Math.min(total, start + splitM);
    if (end - start < 50 && out.length) break; // ignore a trailing sliver
    const t0 = interpTime(dist, clock, start);
    const t1 = interpTime(dist, clock, end);
    const seg = pts.filter((p) => (p.dist ?? 0) >= start && (p.dist ?? 0) <= end);
    const hrs = seg.map((p) => p.hr).filter((h): h is number => typeof h === "number");
    out.push({
      index: i,
      distance: end - start,
      time: t1 - t0,
      avgHr: hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : undefined,
      elevation: elevationGain(seg),
    });
  }
  return out;
}

export const BEST_EFFORT_DISTANCES: { label: string; m: number }[] = [
  { label: "400 m", m: 400 },
  { label: "1 km", m: 1000 },
  { label: "1 mile", m: 1609.34 },
  { label: "5 km", m: 5000 },
  { label: "10 km", m: 10000 },
  { label: "Half marathon", m: 21097.5 },
  { label: "Marathon", m: 42195 },
];

/** Fastest time (s) to cover each distance anywhere in the track, using interpolation. */
export function bestEfforts(points: TrackPoint[], distances = BEST_EFFORT_DISTANCES.map((d) => d.m)): Map<number, number> {
  const res = new Map<number, number>();
  if (points.length < 2) return res;
  const pts = points[0].dist === undefined ? withCumulativeDistance(points) : points;
  const dist = pts.map((p) => p.dist ?? 0);
  const clock = activeClock(pts);
  const total = dist[dist.length - 1];
  for (const d of distances) {
    if (total < d) continue;
    let best = Infinity;
    for (let j = 1; j < pts.length; j++) {
      if (dist[j] < d) continue;
      const tStart = interpTime(dist, clock, dist[j] - d);
      best = Math.min(best, clock[j] - tStart);
    }
    if (Number.isFinite(best)) res.set(d, best);
  }
  return res;
}

/* ------------------------------------------------------------------ */
/* Energy                                                             */
/* ------------------------------------------------------------------ */

const MET: Record<Sport, number> = { run: 9.8, ride: 7.5, walk: 3.5, hike: 6, workout: 5 };

/** kcal. Uses Keytel et al. (2005) HR equation when HR is available, else MET × kg × h. */
export function estimateCalories(points: TrackPoint[], sport: Sport, p: Profile, movingSec: number): number {
  const age = new Date().getFullYear() - p.birthYear;
  const dts = activeDeltas(points);
  let kcal = 0, hrSec = 0;
  for (let i = 1; i < points.length; i++) {
    const hr = points[i].hr;
    if (typeof hr !== "number") continue;
    const male = (-55.0969 + 0.6309 * hr + 0.1988 * p.weightKg + 0.2017 * age) / 4.184;
    const female = (-20.4022 + 0.4472 * hr - 0.1263 * p.weightKg + 0.074 * age) / 4.184;
    const perMin = p.sex === "male" ? male : p.sex === "female" ? female : (male + female) / 2;
    kcal += Math.max(0, perMin) * (dts[i] / 60);
    hrSec += dts[i];
  }
  const remaining = Math.max(0, movingSec - hrSec);
  kcal += MET[sport] * p.weightKg * (remaining / 3600);
  return Math.round(kcal);
}

/* ------------------------------------------------------------------ */
/* Activity summary                                                   */
/* ------------------------------------------------------------------ */

export function summarize(
  raw: TrackPoint[],
  sport: Sport,
  profile: Profile,
): Pick<Activity, "points" | "movingTime" | "elapsedTime" | "distance" | "elevationGain" | "avgHr" | "maxHr" | "calories" | "load"> {
  const points = withCumulativeDistance(raw);
  const clock = activeClock(points);
  const movingTime = clock[clock.length - 1] ?? 0;
  const elapsedTime = points.length ? (points[points.length - 1].t - points[0].t) / 1000 : 0;
  const hrs = points.filter((p) => !p.paused && typeof p.hr === "number").map((p) => p.hr as number);
  return {
    points,
    movingTime,
    elapsedTime,
    distance: points[points.length - 1]?.dist ?? 0,
    elevationGain: elevationGain(points),
    avgHr: hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : undefined,
    maxHr: hrs.length ? Math.max(...hrs) : undefined,
    calories: estimateCalories(points, sport, profile, movingTime),
    load: hrs.length ? Math.round(trimp(points, profile)) : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Readiness                                                          */
/* ------------------------------------------------------------------ */

export interface Readiness {
  score: number; // 0..100
  label: "Primed" | "Ready" | "Steady" | "Take it easy";
  factors: { name: string; impact: number; detail: string }[];
}

function zScore(x: number, xs: number[]): number {
  if (xs.length < 3) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)) || 1;
  return (x - m) / sd;
}

/**
 * Daily readiness: HRV and resting HR versus personal 30-day baseline,
 * last night's sleep, and training form (TSB). Transparent, additive model.
 */
export function readiness(today: DailyHealth | undefined, history: DailyHealth[], form: number): Readiness {
  const factors: Readiness["factors"] = [];
  const base = history.slice(-30);
  if (today?.hrv !== undefined) {
    const z = zScore(today.hrv, base.map((d) => d.hrv).filter((v): v is number => v !== undefined));
    factors.push({ name: "HRV", impact: clamp(z * 10, -20, 20), detail: `${today.hrv.toFixed(0)} ms (${fmtZ(z)} vs baseline)` });
  }
  if (today?.restingHr !== undefined) {
    const z = zScore(today.restingHr, base.map((d) => d.restingHr).filter((v): v is number => v !== undefined));
    factors.push({ name: "Resting HR", impact: clamp(-z * 8, -16, 16), detail: `${today.restingHr} bpm (${fmtZ(z)} vs baseline)` });
  }
  if (today?.sleep) {
    const h = today.sleep.minutesAsleep / 60;
    factors.push({ name: "Sleep", impact: clamp((h - 7) * 6, -18, 9), detail: `${h.toFixed(1)} h asleep` });
  }
  factors.push({ name: "Training form", impact: clamp(form * 0.6, -15, 10), detail: `TSB ${form >= 0 ? "+" : ""}${form.toFixed(0)}` });
  for (const f of factors) f.impact = Math.round(f.impact) || 0; // also normalises -0
  const score = Math.round(clamp(65 + factors.reduce((a, f) => a + f.impact, 0), 0, 100));
  const label = score >= 85 ? "Primed" : score >= 70 ? "Ready" : score >= 50 ? "Steady" : "Take it easy";
  return { score, label, factors };
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const fmtZ = (z: number) => `${z >= 0 ? "+" : ""}${z.toFixed(1)}σ`;

/* ------------------------------------------------------------------ */
/* Grade-adjusted pace                                                */
/* ------------------------------------------------------------------ */

/** Minetti et al. (2002) energy cost of running, J·kg⁻¹·m⁻¹, for gradient i (rise/run). */
export function minettiCost(i: number): number {
  const g = Math.max(-0.45, Math.min(0.45, i));
  return 155.4 * g ** 5 - 30.4 * g ** 4 - 43.3 * g ** 3 + 46.3 * g ** 2 + 19.5 * g + 3.6;
}

/**
 * Equivalent flat-ground distance: each stretch is weighted by its energy cost
 * relative to flat running (3.6 J/kg/m). GAP = flat-equivalent distance / moving time.
 * Gradient is measured over ≥ 40 m windows to smooth elevation noise.
 */
export function gradeAdjustedDistance(points: TrackPoint[], windowM = 40): number | undefined {
  const pts = points.filter((p) => typeof p.ele === "number" && typeof p.dist === "number" && !p.paused);
  if (pts.length < 2) return undefined;
  let total = 0;
  let a = 0;
  for (let b = 1; b < pts.length; b++) {
    const run = pts[b].dist! - pts[a].dist!;
    if (run < windowM && b < pts.length - 1) continue;
    if (run > 0) total += run * (minettiCost((pts[b].ele! - pts[a].ele!) / run) / 3.6);
    a = b;
  }
  return total;
}

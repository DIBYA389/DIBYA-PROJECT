/**
 * Body metrics: day strain, recovery, sleep need & performance, stress,
 * fitness age and journal insights.
 *
 * These are PulseTrail's own transparent models built on published physiology
 * (Banister TRIMP, Foster session-RPE, HRV/RHR z-scores vs personal baseline,
 * sleep-debt carry-over). They are similar in spirit to consumer recovery
 * wearables but are not any vendor's proprietary algorithm. Not medical advice.
 */
import { dayKey } from "./metrics";
import type { Activity, DailyHealth, JournalEntry, Profile } from "./types";

/* ------------------------------------------------------------------ */
/* Strain (0–21)                                                      */
/* ------------------------------------------------------------------ */

/** Load at which strain reaches ~63 % of its 21-point ceiling. */
export const STRAIN_K = 130;
export const MAX_STRAIN = 21;

/** Saturating map from cardiovascular load (TRIMP units) to a 0–21 strain score. */
export const strainFromLoad = (load: number) => MAX_STRAIN * (1 - Math.exp(-Math.max(0, load) / STRAIN_K));
/** Inverse: how much more load reaches a given strain. */
export const loadForStrain = (strain: number) => -STRAIN_K * Math.log(1 - Math.min(strain, MAX_STRAIN - 0.01) / MAX_STRAIN);

/** Load for an activity: HR-based TRIMP when available, else Foster session-RPE scaled to TRIMP units. */
export function activityLoad(a: Pick<Activity, "load" | "movingTime" | "rpe">): number {
  if (a.load !== undefined) return a.load;
  return (a.movingTime / 60) * (a.rpe ?? 5) / 5;
}

/** Non-exercise load from daily movement (≈ 2.5 TRIMP per 1,000 steps). */
export const backgroundLoad = (d?: Pick<DailyHealth, "steps">) => ((d?.steps ?? 0) / 1000) * 2.5;

export interface DayStrain {
  strain: number;
  load: number;
  activityLoad: number;
  backgroundLoad: number;
}

export function dayStrain(date: string, activities: Activity[], day?: DailyHealth): DayStrain {
  const aLoad = activities.filter((a) => dayKey(a.startTime) === date).reduce((s, a) => s + activityLoad(a), 0);
  const bg = backgroundLoad(day);
  return { strain: strainFromLoad(aLoad + bg), load: aLoad + bg, activityLoad: aLoad, backgroundLoad: bg };
}

/* ------------------------------------------------------------------ */
/* Recovery (0–100 %)                                                 */
/* ------------------------------------------------------------------ */

export type Zone3 = "green" | "yellow" | "red";
export const recoveryZone = (score: number): Zone3 => (score >= 67 ? "green" : score >= 34 ? "yellow" : "red");
export const ZONE_COLOR: Record<Zone3, string> = { green: "#16a34a", yellow: "#eab308", red: "#dc2626" };

/** Recommended day-strain range for a recovery level. */
export function strainTarget(recovery: number | undefined): [number, number] {
  if (recovery === undefined) return [10, 14];
  const z = recoveryZone(recovery);
  return z === "green" ? [14, 18] : z === "yellow" ? [10, 14] : [6, 10];
}

function stats(xs: number[]) {
  const n = xs.length;
  const mean = xs.reduce((a, b) => a + b, 0) / (n || 1);
  const sd = n > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  return { n, mean, sd };
}

const zOf = (x: number | undefined, xs: (number | undefined)[]) => {
  const v = xs.filter((y): y is number => typeof y === "number");
  if (x === undefined || v.length < 4) return undefined;
  const { mean, sd } = stats(v);
  // Floor the spread at 5 % of the mean so a very stable baseline can't turn tiny changes into extreme scores.
  const z = (x - mean) / Math.max(sd, mean * 0.05, 1e-6);
  return Math.max(-3, Math.min(3, z));
};

export interface Recovery {
  score: number;
  zone: Zone3;
  calibrating: boolean;
  contributions: { name: string; value: string; effect: number }[];
}

/**
 * Logistic model of standardised inputs vs a 30-day personal baseline:
 *   x = 0.55·z(HRV) − 0.35·z(RHR) + 2.5·(sleepPerf − 0.85) − 0.7·max(0, ΔRR − 0.5) − 1.0·max(0, ΔTemp − 0.3) + 0.55
 *   score = 100 / (1 + e^(−x))
 * A neutral day with 85 % sleep performance lands at ≈ 63 %.
 */
export function recovery(today: DailyHealth, baseline: DailyHealth[], sleepPerf?: number): Recovery | undefined {
  if (today.hrv === undefined && today.restingHr === undefined && sleepPerf === undefined) return undefined;
  const base = baseline.slice(-30);
  const zH = zOf(today.hrv, base.map((d) => d.hrv));
  const zR = zOf(today.restingHr, base.map((d) => d.restingHr));
  const rrBase = stats(base.map((d) => d.respiratoryRate).filter((v): v is number => v !== undefined));
  const dRR = today.respiratoryRate !== undefined && rrBase.n >= 4 ? today.respiratoryRate - rrBase.mean : 0;
  const temp = today.skinTempDelta ?? 0;

  const parts = [
    { name: "HRV", value: today.hrv !== undefined ? `${Math.round(today.hrv)} ms` : "–", x: 0.55 * (zH ?? 0) },
    { name: "Resting HR", value: today.restingHr !== undefined ? `${Math.round(today.restingHr)} bpm` : "–", x: -0.35 * (zR ?? 0) },
    { name: "Sleep performance", value: sleepPerf !== undefined ? `${Math.round(sleepPerf)} %` : "–", x: 2.5 * ((sleepPerf ?? 85) / 100 - 0.85) },
    { name: "Respiratory rate", value: today.respiratoryRate !== undefined ? `${today.respiratoryRate.toFixed(1)} rpm` : "–", x: -0.7 * Math.max(0, dRR - 0.5) },
    { name: "Skin temperature", value: today.skinTempDelta !== undefined ? `${temp > 0 ? "+" : ""}${temp.toFixed(1)} °C` : "–", x: -1.0 * Math.max(0, temp - 0.3) },
  ];
  const x = parts.reduce((s, p) => s + p.x, 0.55);
  const score = Math.round(Math.min(99, Math.max(1, 100 / (1 + Math.exp(-x)))));
  return {
    score,
    zone: recoveryZone(score),
    calibrating: zH === undefined && zR === undefined,
    // Effect in percentage points relative to a neutral day, for the explanation UI.
    contributions: parts.map((p) => ({ name: p.name, value: p.value, effect: Math.round(100 / (1 + Math.exp(-(0.55 + p.x))) - 100 / (1 + Math.exp(-0.55))) })),
  };
}

/* ------------------------------------------------------------------ */
/* Sleep                                                              */
/* ------------------------------------------------------------------ */

export interface SleepNeed {
  total: number; // minutes
  baseline: number;
  strain: number;
  debt: number;
}

/** Sleep need for the night after a day with `prevStrain`, carrying `debtMin` of sleep debt. */
export function sleepNeed(p: Pick<Profile, "sleepBaselineH">, prevStrain: number, debtMin: number): SleepNeed {
  const baseline = Math.round(p.sleepBaselineH * 60);
  const strain = Math.round(Math.max(0, prevStrain - 10) * 4); // +4 min per strain point above 10
  const debt = Math.round(Math.min(45, debtMin * 0.5)); // repay half of the debt, at most 45 min a night
  return { total: baseline + strain + debt, baseline, strain, debt };
}

/** Minutes past noon, so bed times either side of midnight average correctly. */
const minutesFromNoon = (t: number) => {
  const d = new Date(t);
  return (d.getHours() * 60 + d.getMinutes() + 12 * 60) % (24 * 60);
};

/** 0–100: how similar bed and wake times were over the given nights. */
export function sleepConsistency(nights: { start: number; end: number }[]): number | undefined {
  if (nights.length < 2) return undefined;
  const sdBed = stats(nights.map((n) => minutesFromNoon(n.start))).sd;
  const sdWake = stats(nights.map((n) => minutesFromNoon(n.end))).sd;
  return Math.round(Math.min(100, Math.max(0, 100 - ((sdBed + sdWake) / 2) * 0.9)));
}

export interface BodyDay {
  date: string;
  health?: DailyHealth;
  strain: DayStrain;
  sleepNeed?: SleepNeed;
  sleepPerformance?: number; // %
  sleepEfficiency?: number; // %
  restorative?: number; // % deep + REM
  consistency?: number;
  sleepDebt: number; // minutes carried into the next night
  recovery?: Recovery;
  strainTarget: [number, number];
}

/** Walks the history day by day, carrying sleep debt and the previous day's strain forward. */
export function computeBodyDays(daily: DailyHealth[], activities: Activity[], profile: Profile, days = 120, today = Date.now()): BodyDay[] {
  const byDate = new Map(daily.map((d) => [d.date, d]));
  const out: BodyDay[] = [];
  let debt = 0;
  let prevStrain = 10;
  const nights: { start: number; end: number }[] = [];
  const base = new Date(today);
  base.setHours(12, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    const date = dayKey(d.getTime());
    const health = byDate.get(date);
    const strain = dayStrain(date, activities, health);
    const day: BodyDay = { date, health, strain, sleepDebt: debt, strainTarget: [10, 14] };
    const s = health?.sleep;
    if (s) {
      const need = sleepNeed(profile, prevStrain, debt);
      day.sleepNeed = need;
      day.sleepPerformance = Math.round(Math.min(100, (s.minutesAsleep / need.total) * 100));
      const inBed = (s.end - s.start) / 60000;
      day.sleepEfficiency = inBed > 0 ? Math.round(Math.min(100, (s.minutesAsleep / inBed) * 100)) : undefined;
      day.restorative = s.minutesAsleep > 0 ? Math.round(((s.stages.deep + s.stages.rem) / s.minutesAsleep) * 100) : undefined;
      nights.push({ start: s.start, end: s.end });
      day.consistency = sleepConsistency(nights.slice(-4));
      debt = Math.min(240, debt * 0.5 + Math.max(0, need.total - s.minutesAsleep));
      day.sleepDebt = debt;
    }
    if (health) {
      const baseline = out.slice(-30).map((b) => b.health).filter((h): h is DailyHealth => !!h);
      day.recovery = recovery(health, baseline, day.sleepPerformance);
    }
    day.strainTarget = strainTarget(day.recovery?.score);
    prevStrain = strain.strain;
    out.push(day);
  }
  return out;
}

/** Bedtimes for three goals, given a wake time and expected sleep efficiency. */
export function sleepPlan(needMin: number, wakeTime: string, efficiency = 90, now = Date.now()) {
  const [h, m] = wakeTime.split(":").map(Number);
  const wake = new Date(now);
  wake.setHours(h, m, 0, 0);
  if (wake.getTime() <= now) wake.setDate(wake.getDate() + 1);
  const goals = [
    { name: "Peak", pct: 100 },
    { name: "Perform", pct: 85 },
    { name: "Get by", pct: 70 },
  ];
  return goals.map((g) => {
    const asleep = (needMin * g.pct) / 100;
    const inBed = asleep / (Math.max(60, Math.min(100, efficiency)) / 100);
    return { ...g, asleepMin: Math.round(asleep), bedtime: wake.getTime() - inBed * 60000, wake: wake.getTime() };
  });
}

/* ------------------------------------------------------------------ */
/* Stress (0–3)                                                       */
/* ------------------------------------------------------------------ */

/** Momentary stress while not exercising, from HR elevation and HRV suppression vs baseline. */
export function stressLevel(hr: number, p: Pick<Profile, "restingHr" | "maxHr">, liveHrv?: number, baselineHrv?: number): number {
  const hrPart = (1.8 * (hr - p.restingHr)) / (0.3 * (p.maxHr - p.restingHr));
  const hrvPart = liveHrv !== undefined && baselineHrv ? (1.2 * (baselineHrv - liveHrv)) / baselineHrv : 0;
  return Math.round(Math.min(3, Math.max(0, hrPart + hrvPart)) * 10) / 10;
}
export const stressLabel = (s: number) => (s < 1 ? "Low" : s < 2 ? "Medium" : "High");

/* ------------------------------------------------------------------ */
/* Fitness: VO₂max and fitness age                                    */
/* ------------------------------------------------------------------ */

/** Uth et al. (2004): VO₂max ≈ 15.3 × HRmax / HRrest (ml·kg⁻¹·min⁻¹). */
export const vo2maxFromHr = (maxHr: number, restingHr: number) => (15.3 * maxHr) / restingHr;

/**
 * From a steady run: ACSM running cost VO₂ = 3.5 + 0.2·v (v in m/min), scaled by
 * the fraction of heart-rate reserve used (%HRR ≈ %VO₂R, Swain & Leutholtz).
 */
export function vo2maxFromRun(distanceM: number, movingSec: number, avgHr: number, p: Pick<Profile, "restingHr" | "maxHr">): number | undefined {
  if (movingSec < 15 * 60 || !avgHr) return undefined;
  const v = distanceM / (movingSec / 60);
  const vo2 = 3.5 + 0.2 * v;
  const hrr = (avgHr - p.restingHr) / (p.maxHr - p.restingHr);
  if (hrr < 0.5 || hrr > 1) return undefined;
  return 3.5 + (vo2 - 3.5) / hrr;
}

/** Approximate population norms (HUNT Fitness Study): mean VO₂max declines ~0.3/yr from age 20. */
function normAt20(sex: Profile["sex"]) {
  return sex === "male" ? { v20: 54.4, slope: 0.32 } : sex === "female" ? { v20: 44.0, slope: 0.27 } : { v20: 49.2, slope: 0.295 };
}

export function fitnessAge(vo2max: number, sex: Profile["sex"]): number {
  const { v20, slope } = normAt20(sex);
  return Math.round(Math.min(90, Math.max(20, 20 + (v20 - vo2max) / slope)));
}

export function estimateVo2max(activities: Activity[], p: Profile): { value: number; method: string } {
  const since = Date.now() - 60 * 864e5;
  const runs = activities
    .filter((a) => a.sport === "run" && a.startTime >= since && a.avgHr)
    .map((a) => vo2maxFromRun(a.distance, a.movingTime, a.avgHr!, p))
    .filter((v): v is number => v !== undefined)
    .sort((a, b) => a - b);
  if (runs.length >= 3) return { value: Math.round(runs[Math.min(runs.length - 1, Math.floor(runs.length * 0.75))] * 10) / 10, method: `from ${runs.length} runs in the last 60 days` };
  return { value: Math.round(vo2maxFromHr(p.maxHr, p.restingHr) * 10) / 10, method: "from max and resting heart rate" };
}

/* ------------------------------------------------------------------ */
/* Journal insights                                                   */
/* ------------------------------------------------------------------ */

export interface Insight {
  id: string;
  yes: number; // mean next-day recovery when the behaviour was logged
  no: number;
  nYes: number;
  nNo: number;
  delta: number;
}

/** Compares next-morning recovery after days with vs without each behaviour (needs ≥ 3 of each). */
export function journalInsights(journal: JournalEntry[], body: BodyDay[], minN = 3): Insight[] {
  const rec = new Map(body.filter((b) => b.recovery).map((b) => [b.date, b.recovery!.score]));
  const nextDay = (date: string) => {
    const d = new Date(`${date}T12:00`);
    d.setDate(d.getDate() + 1);
    return dayKey(d.getTime());
  };
  const acc = new Map<string, { y: number[]; n: number[] }>();
  for (const e of journal) {
    const r = rec.get(nextDay(e.date));
    if (r === undefined) continue;
    for (const [id, v] of Object.entries(e.answers)) {
      if (!acc.has(id)) acc.set(id, { y: [], n: [] });
      (v ? acc.get(id)!.y : acc.get(id)!.n).push(r);
    }
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return [...acc]
    .filter(([, v]) => v.y.length >= minN && v.n.length >= minN)
    .map(([id, v]) => ({ id, yes: mean(v.y), no: mean(v.n), nYes: v.y.length, nNo: v.n.length, delta: mean(v.y) - mean(v.n) }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

/* ------------------------------------------------------------------ */
/* Trends                                                             */
/* ------------------------------------------------------------------ */

export interface PeriodSummary {
  recovery?: number;
  strain?: number;
  sleepPerformance?: number;
  hoursAsleep?: number;
  hrv?: number;
  restingHr?: number;
  greenDays: number;
  days: number;
}

export function summarizePeriod(days: BodyDay[]): PeriodSummary {
  const avg = (xs: (number | undefined)[]) => {
    const v = xs.filter((x): x is number => typeof x === "number");
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
  };
  return {
    recovery: avg(days.map((d) => d.recovery?.score)),
    strain: avg(days.map((d) => d.strain.strain)),
    sleepPerformance: avg(days.map((d) => d.sleepPerformance)),
    hoursAsleep: avg(days.map((d) => (d.health?.sleep ? d.health.sleep.minutesAsleep / 60 : undefined))),
    hrv: avg(days.map((d) => d.health?.hrv)),
    restingHr: avg(days.map((d) => d.health?.restingHr)),
    greenDays: days.filter((d) => d.recovery?.zone === "green").length,
    days: days.length,
  };
}

/**
 * Defensive normalisation of Google Health API data points into PulseTrail types.
 *
 * The response schema is matched by *field name* rather than fixed paths so that
 * small upstream renames (e.g. `sampleTime` vs `interval.startTime`) don't break
 * sync. Every extractor is pure and unit-tested.
 */
import { dayKey } from "../lib/metrics";
import type { Activity, DailyHealth, SleepSummary, Sport } from "../lib/types";

type Json = Record<string, unknown>;

/** Breadth-first search for the first key in `keys` (priority order) anywhere in `obj`. */
export function deepFind(obj: unknown, keys: string[], maxDepth = 5): unknown {
  for (const key of keys) {
    const queue: { v: unknown; d: number }[] = [{ v: obj, d: 0 }];
    while (queue.length) {
      const { v, d } = queue.shift()!;
      if (!v || typeof v !== "object") continue;
      if (!Array.isArray(v) && key in (v as Json)) return (v as Json)[key];
      if (d < maxDepth) for (const child of Object.values(v as Json)) queue.push({ v: child, d: d + 1 });
    }
  }
  return undefined;
}

export function toEpochMs(v: unknown): number | undefined {
  if (typeof v === "number") return v > 1e12 ? v : v * 1000;
  if (typeof v === "string") {
    if (/^\d+$/.test(v)) return toEpochMs(Number(v));
    const t = Date.parse(v);
    return Number.isNaN(t) ? undefined : t;
  }
  if (v && typeof v === "object") {
    const o = v as Json;
    if ("seconds" in o) return Number(o.seconds) * 1000 + Math.round(Number(o.nanos ?? 0) / 1e6);
    // Civil date {year, month, day}
    // Wrapper objects, e.g. sampleTime: { physicalTime: "…" }
    for (const k of ["physicalTime", "time", "dateTime", "civilTime", "startTime", "date"]) if (k in o) return toEpochMs(o[k]);
    if ("year" in o && "month" in o && "day" in o) return new Date(Number(o.year), Number(o.month) - 1, Number(o.day), 12).getTime();
  }
  return undefined;
}

export function toNumber(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  if (v && typeof v === "object") {
    const o = v as Json;
    for (const k of ["value", "doubleValue", "intValue", "fpVal", "intVal"]) if (k in o) return toNumber(o[k]);
  }
  return undefined;
}

const START_KEYS = ["sampleTime", "physicalTime", "time", "startTime", "start_time", "civilStartTime", "date"];
const END_KEYS = ["endTime", "end_time", "civilEndTime"];

export const pointStart = (p: unknown) => toEpochMs(deepFind(p, START_KEYS));
export const pointEnd = (p: unknown) => toEpochMs(deepFind(p, END_KEYS));

export function num(p: unknown, keys: string[]): number | undefined {
  return toNumber(deepFind(p, keys));
}

export const VALUE_KEYS = {
  heartRate: ["beatsPerMinute", "bpm", "heartRate", "value"],
  steps: ["count", "steps", "stepCount", "value"],
  distance: ["meters", "distanceMeters", "millimeters", "distance", "value"],
  calories: ["kcal", "kilocalories", "calories", "energy", "value"],
  activeMinutes: ["activeZoneMinutes", "minutes", "totalMinutes", "value"],
  restingHr: ["beatsPerMinute", "restingHeartRate", "bpm", "value"],
  hrv: ["rmssdMilliseconds", "rmssd", "averageHeartRateVariabilityMilliseconds", "dailyRmssd", "value"],
  spo2: ["percentage", "averagePercentage", "avg", "spo2", "value"],
  respiratoryRate: ["breathsPerMinute", "breathingRate", "value"],
  skinTemp: ["nightlyRelativeCelsius", "relativeCelsius", "celsius", "value"],
} as const;

export interface Sample {
  t: number;
  v: number;
}

export function samples(points: unknown[], keys: readonly string[]): Sample[] {
  const out: Sample[] = [];
  for (const p of points) {
    const t = pointStart(p);
    const v = num(p, [...keys]);
    if (t !== undefined && v !== undefined) out.push({ t, v });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Aggregate intraday samples to per-day values (sum for counts, mean for rates). */
export function toDaily(s: Sample[], mode: "sum" | "mean", field: keyof DailyHealth): DailyHealth[] {
  const by = new Map<string, number[]>();
  for (const x of s) {
    const k = dayKey(x.t);
    if (!by.has(k)) by.set(k, []);
    by.get(k)!.push(x.v);
  }
  return [...by].map(([date, vs]) => {
    const agg = mode === "sum" ? vs.reduce((a, b) => a + b, 0) : vs.reduce((a, b) => a + b, 0) / vs.length;
    return { date, source: "google-health", [field]: Math.round(agg * 10) / 10 } as DailyHealth;
  });
}

export function normalizeSleep(points: unknown[]): DailyHealth[] {
  const out: DailyHealth[] = [];
  for (const p of points) {
    const start = pointStart(p);
    const end = pointEnd(p);
    if (start === undefined || end === undefined) continue;
    const stages = { deep: 0, light: 0, rem: 0, awake: 0 };
    const segs = deepFind(p, ["stages", "segments", "levels"]);
    if (Array.isArray(segs)) {
      for (const s of segs) {
        const type = String(deepFind(s, ["type", "stage", "level"]) ?? "").toLowerCase();
        const a = pointStart(s), b = pointEnd(s);
        const mins = a !== undefined && b !== undefined ? (b - a) / 60000 : num(s, ["minutes", "durationMinutes"]) ?? 0;
        const key = type.includes("deep") ? "deep" : type.includes("rem") ? "rem" : type.includes("wake") || type.includes("awake") ? "awake" : "light";
        stages[key] += mins;
      }
    } else {
      stages.deep = num(p, ["deepMinutes", "deep"]) ?? 0;
      stages.light = num(p, ["lightMinutes", "light"]) ?? 0;
      stages.rem = num(p, ["remMinutes", "rem"]) ?? 0;
      stages.awake = num(p, ["awakeMinutes", "wakeMinutes", "awake"]) ?? 0;
    }
    const staged = stages.deep + stages.light + stages.rem;
    const minutesAsleep = num(p, ["minutesAsleep", "asleepMinutes"]) ?? (staged || (end - start) / 60000 - stages.awake);
    const sleep: SleepSummary = { start, end, minutesAsleep: Math.round(minutesAsleep), stages: roundAll(stages) };
    out.push({ date: dayKey(end), sleep, source: "google-health" });
  }
  return out;
}

const roundAll = <T extends Record<string, number>>(o: T) =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)])) as T;

export function mapExerciseType(raw: unknown): Sport {
  const s = String(raw ?? "").toLowerCase();
  if (/run|jog|treadmill/.test(s)) return "run";
  if (/bik|cycl|ride|spin/.test(s)) return "ride";
  if (/hik/.test(s)) return "hike";
  if (/walk/.test(s)) return "walk";
  return "workout";
}

export function normalizeExercise(points: unknown[]): Activity[] {
  const out: Activity[] = [];
  for (const p of points) {
    const start = pointStart(p);
    const end = pointEnd(p);
    if (start === undefined || end === undefined) continue;
    const sport = mapExerciseType(deepFind(p, ["exerciseType", "activityType", "type", "displayName"]));
    const name = String(deepFind(p, ["displayName", "title", "name"]) ?? "");
    const durationSec = (end - start) / 1000;
    const activeSec = num(p, ["activeDurationSeconds", "activeDuration", "movingTime"]);
    let distance = num(p, ["distanceMeters", "meters", "distance"]) ?? 0;
    if (deepFind(p, ["millimeters"]) !== undefined) distance = (num(p, ["millimeters"]) ?? 0) / 1000;
    const id = String(deepFind(p, ["name", "id", "dataPointId"]) ?? `${start}`);
    out.push({
      id: `gh:${id}`,
      name: name && name !== id ? name : `${sport[0].toUpperCase()}${sport.slice(1)} (Fitbit)`,
      sport,
      startTime: start,
      movingTime: activeSec ?? durationSec,
      elapsedTime: durationSec,
      distance,
      elevationGain: num(p, ["elevationGainMeters", "elevationGain"]) ?? 0,
      avgHr: num(p, ["averageHeartRate", "avgHeartRate", "averageBeatsPerMinute"]),
      maxHr: num(p, ["maxHeartRate", "maxBeatsPerMinute"]),
      calories: num(p, ["kcal", "calories", "caloriesBurned", "energyKcal"]),
      points: [],
      source: "google-health",
    });
  }
  return out;
}

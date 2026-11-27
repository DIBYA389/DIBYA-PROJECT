/**
 * Deterministic demo data so the app is explorable before any device is paired.
 * Everything generated here is tagged as demo and can be wiped in Settings.
 *
 * Activities reuse a small pool of loops (as real athletes repeat routes), so
 * segments match many times. Journal behaviours have built-in effects on the
 * next morning's HRV, resting HR and sleep, so journal insights have something
 * real to find.
 */
import { dayKey, minettiCost, summarize } from "./metrics";
import { makeSegment, polylineLength, resample } from "./segments";
import type { Activity, DailyHealth, Gear, JournalEntry, LatLon, Profile, Route, Segment, Sport, TrackPoint } from "./types";

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const HOME = { lat: 37.7694, lon: -122.4862 }; // Golden Gate Park, SF

/** Smooth closed loop around a centre; `phase` in [0,1). Returns lat/lon/elevation. */
export function loopPosition(phase: number, cLat: number, cLon: number, rM: number, wobble: number[], eleBase = 60, amp = 1) {
  const th = phase * 2 * Math.PI;
  const r = rM * (1 + wobble[0] * Math.sin(2 * th + wobble[1]) + 0.12 * Math.sin(5 * th + wobble[2]));
  const dy = r * Math.sin(th) * 0.55;
  const dx = r * Math.cos(th);
  return {
    lat: cLat + dy / 111_320,
    lon: cLon + dx / (111_320 * Math.cos((cLat * Math.PI) / 180)),
    ele: eleBase + amp * (18 * Math.sin(th + wobble[1]) + 6 * Math.sin(3 * th)),
  };
}

/**
 * Arc-length parameterised loop: maps distance travelled (m) to a position,
 * so constant speed in gives constant speed out along the route.
 */
export function loopSampler(cLat: number, cLon: number, rM: number, wobble: number[], eleBase = 60, amp = 1) {
  const N = 2000;
  const pts = Array.from({ length: N + 1 }, (_, i) => loopPosition(i / N, cLat, cLon, rM, wobble, eleBase, amp));
  const cum = [0];
  const mLat = 111_320, mLon = 111_320 * Math.cos((cLat * Math.PI) / 180);
  for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot((pts[i].lat - pts[i - 1].lat) * mLat, (pts[i].lon - pts[i - 1].lon) * mLon));
  const length = cum[N];
  return {
    length,
    at(distM: number) {
      const d = ((distM % length) + length) % length;
      let lo = 0, hi = N;
      while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (cum[mid] <= d) lo = mid;
        else hi = mid;
      }
      const f = (d - cum[lo]) / (cum[hi] - cum[lo] || 1);
      const a = pts[lo], b = pts[hi];
      return { lat: a.lat + f * (b.lat - a.lat), lon: a.lon + f * (b.lon - a.lon), ele: a.ele + f * (b.ele - a.ele) };
    },
  };
}

/** First-order HR response toward a target, with noise. */
export function nextHr(hr: number, target: number, dtSec: number, noise: number) {
  const tau = target > hr ? 35 : 55;
  return hr + (target - hr) * (1 - Math.exp(-dtSec / tau)) + noise;
}

/* ---------------- Route pool ---------------- */

interface Loop { name: string; sport: Sport; c: [number, number]; r: number; w: number[]; ele: number; amp: number }
export const LOOPS: Loop[] = [
  { name: "Lakeside Loop", sport: "run", c: [HOME.lat, HOME.lon], r: 700, w: [0.18, 1.2, 4.1], ele: 55, amp: 1.2 },
  { name: "Panhandle & Back", sport: "run", c: [HOME.lat + 0.004, HOME.lon + 0.022], r: 1100, w: [0.22, 2.4, 0.7], ele: 70, amp: 1 },
  { name: "Ocean Beach Out-and-Back", sport: "run", c: [HOME.lat - 0.006, HOME.lon - 0.018], r: 1500, w: [0.1, 0.3, 2.2], ele: 15, amp: 0.3 },
  { name: "Twin Peaks Hike", sport: "hike", c: [HOME.lat - 0.017, HOME.lon + 0.04], r: 1300, w: [0.25, 3.3, 1.5], ele: 210, amp: 5 },
  { name: "Presidio Ride", sport: "ride", c: [HOME.lat + 0.02, HOME.lon + 0.005], r: 3400, w: [0.15, 0.9, 5.1], ele: 80, amp: 3 },
  { name: "Coast Highway Ride", sport: "ride", c: [HOME.lat - 0.03, HOME.lon - 0.01], r: 5200, w: [0.12, 4.2, 2.8], ele: 40, amp: 1.5 },
];
const samplers = new Map<number, ReturnType<typeof loopSampler>>();
export const loopRoute = (i: number) => {
  if (!samplers.has(i)) { const l = LOOPS[i]; samplers.set(i, loopSampler(l.c[0], l.c[1], l.r, l.w, l.ele, l.amp)); }
  return samplers.get(i)!;
};
const loopPolyline = (i: number, from = 0, to = loopRoute(i).length, step = 25): LatLon[] => {
  const out: LatLon[] = [];
  for (let d = from; d <= to; d += step) out.push(loopRoute(i).at(d));
  return out;
};

/* ---------------- Activities ---------------- */

const DEMO_VO2MAX = 46;

const PLAN: Record<Sport, { mins: [number, number]; speed: [number, number]; intensity: [number, number]; loops: number[] }> = {
  run: { mins: [25, 70], speed: [2.35, 3.1], intensity: [0.62, 0.86], loops: [0, 0, 1, 1, 2] },
  ride: { mins: [45, 140], speed: [6.0, 7.8], intensity: [0.58, 0.8], loops: [4, 4, 5] },
  walk: { mins: [25, 50], speed: [1.3, 1.6], intensity: [0.35, 0.45], loops: [0, 1] },
  hike: { mins: [70, 150], speed: [1.0, 1.4], intensity: [0.5, 0.66], loops: [3] },
  workout: { mins: [30, 50], speed: [0, 0], intensity: [0.55, 0.75], loops: [] },
};

const NAMES: Record<Sport, string[]> = {
  run: ["Easy shakeout", "Tempo Tuesday", "Long run", "Sunset miles", "Recovery jog", "Progression run"],
  ride: ["Coast spin", "Hill repeats", "Recovery ride", "Bridge loop", "Endurance ride"],
  walk: ["Lunch walk", "Evening stroll", "Dog walk"],
  hike: ["Trail day", "Ridge hike", "Sunrise summit"],
  workout: ["Strength session", "Core & mobility", "Circuit training"],
};

function makeActivity(rand: () => number, start: number, p: Profile, i: number, sport: Sport, gearId?: string): Activity {
  const plan = PLAN[sport];
  const lerp = (r: [number, number]) => r[0] + rand() * (r[1] - r[0]);
  const mins = lerp(plan.mins);
  const v = lerp(plan.speed);
  const intensity = lerp(plan.intensity);
  const step = sport === "ride" ? 3 : 5;
  const loopIdx = plan.loops.length ? plan.loops[Math.floor(rand() * plan.loops.length)] : -1;
  const route = loopIdx >= 0 ? loopRoute(loopIdx) : undefined;
  const intervals = sport === "run" && rand() < 0.25;
  const fitnessGain = 1 + (i / 400); // athletes get a little faster over the demo period

  const pts: TrackPoint[] = [];
  let hr = p.restingHr + 25;
  let along = 0;
  for (let s = 0; s <= mins * 60; s += step) {
    const surge = intervals && Math.floor(s / 180) % 2 === 1 ? 1.18 : 1;
    const warm = Math.min(1, 0.85 + s / 600 * 0.15); // first ~10 min a bit slower
    const fade = 1 - 0.05 * (s / (mins * 60)); // slight fatigue late on
    const grade = route ? (route.at(along + 15).ele - route.at(along).ele) / 15 : 0;
    const hill = Math.min(1.35, Math.max(0.55, 1 - grade * (sport === "ride" ? 9 : 4))); // slower uphill, faster down
    const vNow = v * surge * warm * fade * hill * fitnessGain * (0.95 + rand() * 0.1);
    along += vNow * step;
    const pos = route ? route.at(along) : {};
    const jitter = route ? { lat: (pos as LatLon).lat + (rand() - 0.5) * 3e-5, lon: (pos as LatLon).lon + (rand() - 0.5) * 3e-5 } : {};
    // Runs: %HRR ≈ %VO₂ reserve for the oxygen cost of this speed on this gradient (athlete VO₂max ≈ 46).
    const runPct = ((0.2 * vNow * 60 * (minettiCost(grade) / 3.6)) / (DEMO_VO2MAX - 3.5));
    const pct = sport === "run" ? runPct : intensity * surge;
    const target = p.restingHr + (p.maxHr - p.restingHr) * Math.min(0.98, pct + (s / (mins * 60)) * 0.04);
    hr = nextHr(hr, target, step, (rand() - 0.5) * 3);
    pts.push({ t: start + s * 1000, ...pos, ...jitter, hr: Math.round(hr) });
  }
  const sum = summarize(pts, sport, p);
  const list = NAMES[sport];
  return {
    id: `demo-${i}`,
    name: intervals ? "Interval session" : list[Math.floor(rand() * list.length)],
    sport,
    startTime: start,
    source: "demo",
    kudos: Math.floor(rand() * 24),
    rpe: Math.max(1, Math.min(10, Math.round(intensity * 10 + (rand() - 0.5) * 2))),
    gearId,
    routeId: loopIdx >= 0 ? `demo-route-${loopIdx}` : undefined,
    ...sum,
  };
}

/* ---------------- Daily health with journal effects ---------------- */

export function generateDemo(p: Profile, days = 90, now = Date.now()) {
  const rand = rng(42);
  const activities: Activity[] = [];
  const daily: DailyHealth[] = [];
  const journal: JournalEntry[] = [];
  const gear: Gear[] = [
    { id: "demo-gear-1", name: "Daily trainers", kind: "shoes", defaultFor: ["run"], retireKm: 700, retired: false, startKm: 412 },
    { id: "demo-gear-2", name: "Trail shoes", kind: "shoes", defaultFor: ["hike"], retireKm: 800, retired: false, startKm: 120 },
    { id: "demo-gear-3", name: "Road bike", kind: "bike", defaultFor: ["ride"], retireKm: 30000, retired: false, startKm: 2150 },
  ];
  let hrvBase = 52;
  let prev: Record<string, boolean> = {};
  for (let d = days; d >= 0; d--) {
    const day = new Date(now);
    day.setDate(day.getDate() - d);
    const dateKey = dayKey(day.getTime());

    // Morning metrics reflect *yesterday's* behaviours.
    let hrvAdj = 1, rhrAdj = 0, sleepAdj = 0, effAdj = 0;
    if (prev.alcohol) { hrvAdj *= 0.92; rhrAdj += 2; effAdj -= 3; }
    if (prev["late-caffeine"]) { sleepAdj -= 28; effAdj -= 3; }
    if (prev["late-meal"]) { rhrAdj += 1; hrvAdj *= 0.97; }
    if (prev["screen-in-bed"]) sleepAdj -= 18;
    if (prev.meditation) hrvAdj *= 1.07;
    if (prev.mobility) hrvAdj *= 1.03;
    if (prev.hydrated) hrvAdj *= 1.03;
    if (prev["stressful-day"]) { hrvAdj *= 0.94; rhrAdj += 1; sleepAdj -= 12; }

    const isRestDay = day.getDay() === 1 || rand() < 0.18;
    if (!isRestDay && d > 0) {
      const pick = rand();
      const sport: Sport = pick < 0.52 ? "run" : pick < 0.74 ? "ride" : pick < 0.84 ? "walk" : pick < 0.92 ? "hike" : "workout";
      const start = new Date(day);
      start.setHours(rand() < 0.6 ? 6 + Math.floor(rand() * 3) : 17 + Math.floor(rand() * 2), Math.floor(rand() * 60), 0, 0);
      const gearId = sport === "run" ? (rand() < 0.75 ? "demo-gear-1" : "demo-gear-2") : sport === "hike" ? "demo-gear-2" : sport === "ride" ? "demo-gear-3" : undefined;
      activities.push(makeActivity(rand, start.getTime(), p, activities.length, sport, gearId));
    }

    hrvBase += (rand() - 0.5) * 2.5 + (52 - hrvBase) * 0.05;
    const bed = new Date(day);
    bed.setDate(bed.getDate() - 1);
    bed.setHours(22, 15 + Math.floor(rand() * 70), 0, 0);
    const asleep = Math.max(240, 380 + rand() * 120 + sleepAdj);
    const efficiency = Math.min(97, 88 + rand() * 7 + effAdj) / 100;
    const awake = asleep / efficiency - asleep;
    const deep = Math.round(asleep * (0.13 + rand() * 0.07));
    const rem = Math.round(asleep * (0.18 + rand() * 0.06));
    daily.push({
      date: dateKey,
      steps: Math.round(5500 + rand() * 8000 + (isRestDay ? 0 : 3000)),
      activeMinutes: Math.round(15 + rand() * 50 + (isRestDay ? 0 : 35)),
      calories: Math.round(1900 + rand() * 900),
      restingHr: Math.round(p.restingHr + (rand() - 0.5) * 7 + rhrAdj),
      hrv: Math.round((hrvBase + (rand() - 0.5) * 18) * hrvAdj),
      spo2: Math.round((95.5 + rand() * 3) * 10) / 10,
      respiratoryRate: Math.round((14.2 + rand() * 1.4 + (prev.alcohol ? 0.6 : 0)) * 10) / 10,
      skinTempDelta: Math.round(((rand() - 0.5) * 0.6 + (prev.alcohol ? 0.3 : 0)) * 10) / 10,
      sleep: {
        start: bed.getTime(),
        end: bed.getTime() + (asleep + awake) * 60000,
        minutesAsleep: Math.round(asleep),
        stages: { deep, rem, light: Math.round(asleep) - deep - rem, awake: Math.round(awake) },
      },
      source: "demo",
    });

    // Today's behaviours (logged for every day except today, which the user fills in).
    const answers: Record<string, boolean> = {
      alcohol: rand() < (day.getDay() === 5 || day.getDay() === 6 ? 0.55 : 0.12),
      "late-caffeine": rand() < 0.25,
      "late-meal": rand() < 0.3,
      "screen-in-bed": rand() < 0.45,
      meditation: rand() < 0.35,
      mobility: rand() < 0.4,
      hydrated: rand() < 0.6,
      "stressful-day": rand() < 0.25,
    };
    if (d > 0) journal.push({ date: dateKey, answers });
    prev = answers;
  }

  const routes: Route[] = LOOPS.map((l, i) => {
    const points = loopPolyline(i, 0, loopRoute(i).length, 40);
    return { id: `demo-route-${i}`, name: l.name, sport: l.sport, points, distance: polylineLength(points), createdAt: now - 100 * 864e5 };
  });

  const seg = (id: string, name: string, loop: number, from: number, to: number, sport: Sport): Segment => ({
    ...makeSegment(resample(loopPolyline(loop, from, to, 10), 20), name, sport),
    id,
    createdAt: now - 95 * 864e5,
  });
  /** Start of the stretch of `len` metres with the greatest climb, so "hill" segments really go uphill. */
  const steepest = (loop: number, len: number) => {
    const r = loopRoute(loop);
    let best = 0, bestGain = -Infinity;
    for (let d = 0; d + len < r.length; d += 25) {
      const gain = r.at(d + len).ele - r.at(d).ele;
      if (gain > bestGain) { bestGain = gain; best = d; }
    }
    return best;
  };
  const climb = (id: string, name: string, loop: number, len: number, sport: Sport) => {
    const start = steepest(loop, len);
    return seg(id, name, loop, start, start + len, sport);
  };
  const segments: Segment[] = [
    climb("demo-seg-1", "Lakeside Climb", 0, 900, "run"),
    seg("demo-seg-2", "Panhandle Mile", 1, 1500, 3109, "run"),
    seg("demo-seg-3", "Beach Sprint", 2, 4000, 4800, "run"),
    climb("demo-seg-4", "Presidio Hill", 4, 3000, "ride"),
    climb("demo-seg-5", "Summit Push", 3, 1500, "hike"),
  ];

  return { activities, daily, journal, gear, routes, segments };
}

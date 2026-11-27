/**
 * Deterministic demo data so the app is explorable before any device is paired.
 * Everything generated here is tagged `source: "demo"` and can be wiped in Settings.
 */
import { dayKey, summarize } from "./metrics";
import type { Activity, DailyHealth, Profile, Sport, TrackPoint } from "./types";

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
export function loopPosition(phase: number, cLat: number, cLon: number, rM: number, wobble: number[], eleBase = 60) {
  const th = phase * 2 * Math.PI;
  const r = rM * (1 + wobble[0] * Math.sin(2 * th + wobble[1]) + 0.12 * Math.sin(5 * th + wobble[2]));
  const dy = r * Math.sin(th) * 0.55;
  const dx = r * Math.cos(th);
  return {
    lat: cLat + dy / 111_320,
    lon: cLon + dx / (111_320 * Math.cos((cLat * Math.PI) / 180)),
    ele: eleBase + 18 * Math.sin(th + wobble[1]) + 6 * Math.sin(3 * th),
  };
}

/**
 * Arc-length parameterised loop: returns a sampler mapping distance travelled (m)
 * to a position, so constant speed in → constant speed out along the route.
 */
export function loopSampler(cLat: number, cLon: number, rM: number, wobble: number[], eleBase = 60) {
  const N = 2000;
  const pts = Array.from({ length: N + 1 }, (_, i) => loopPosition(i / N, cLat, cLon, rM, wobble, eleBase));
  const cum = [0];
  const mLat = 111_320, mLon = 111_320 * Math.cos((cLat * Math.PI) / 180);
  for (let i = 1; i <= N; i++) {
    cum.push(cum[i - 1] + Math.hypot((pts[i].lat - pts[i - 1].lat) * mLat, (pts[i].lon - pts[i - 1].lon) * mLon));
  }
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

const PLAN: { sport: Sport; mins: [number, number]; speed: [number, number]; intensity: [number, number] }[] = [
  { sport: "run", mins: [28, 65], speed: [2.7, 3.6], intensity: [0.62, 0.85] },
  { sport: "ride", mins: [45, 120], speed: [6.5, 8.5], intensity: [0.58, 0.78] },
  { sport: "walk", mins: [25, 50], speed: [1.3, 1.6], intensity: [0.35, 0.45] },
  { sport: "hike", mins: [60, 150], speed: [1.1, 1.5], intensity: [0.5, 0.65] },
];

function makeActivity(rand: () => number, start: number, p: Profile, i: number): Activity {
  const pick = rand();
  const plan = pick < 0.55 ? PLAN[0] : pick < 0.8 ? PLAN[1] : pick < 0.92 ? PLAN[2] : PLAN[3];
  const lerp = (r: [number, number]) => r[0] + rand() * (r[1] - r[0]);
  const mins = lerp(plan.mins);
  const v = lerp(plan.speed);
  const intensity = lerp(plan.intensity);
  const step = plan.sport === "ride" ? 3 : 5;
  const radius = 600 + rand() * 1400 * (plan.sport === "ride" ? 2.5 : 1);
  const cLat = HOME.lat + (rand() - 0.5) * 0.02;
  const cLon = HOME.lon + (rand() - 0.5) * 0.04;
  const wobble = [0.1 + rand() * 0.2, rand() * 6, rand() * 6];
  const route = loopSampler(cLat, cLon, radius, wobble);
  const intervals = plan.sport === "run" && rand() < 0.3;

  const pts: TrackPoint[] = [];
  let hr = p.restingHr + 25;
  let along = 0;
  for (let s = 0; s <= mins * 60; s += step) {
    const surge = intervals && Math.floor(s / 180) % 2 === 1 ? 1.18 : 1;
    const vNow = v * surge * (0.95 + rand() * 0.1);
    along += vNow * step;
    const pos = route.at(along);
    const target = p.restingHr + (p.maxHr - p.restingHr) * Math.min(0.98, intensity * surge + s / (mins * 60) * 0.05);
    hr = nextHr(hr, target, step, (rand() - 0.5) * 3);
    pts.push({ t: start + s * 1000, ...pos, hr: Math.round(hr) });
  }
  const sum = summarize(pts, plan.sport, p);
  const names: Record<Sport, string[]> = {
    run: ["Park loop", "Easy shakeout", "Tempo Tuesday", "Long run", "Sunset miles", "Intervals by the lake"],
    ride: ["Coast spin", "Hill repeats", "Recovery ride", "Bridge loop"],
    walk: ["Lunch walk", "Evening stroll", "Dog walk"],
    hike: ["Trail day", "Ridge hike", "Canyon hike"],
  } as Record<Sport, string[]>;
  const list = names[plan.sport];
  return {
    id: `demo-${i}`,
    name: intervals ? "Interval session" : list[Math.floor(rand() * list.length)],
    sport: plan.sport,
    startTime: start,
    source: "demo",
    kudos: Math.floor(rand() * 24),
    ...sum,
  };
}

export function generateDemo(p: Profile, days = 70, now = Date.now()) {
  const rand = rng(42);
  const activities: Activity[] = [];
  const daily: DailyHealth[] = [];
  let hrvBase = 52;
  for (let d = days; d >= 0; d--) {
    const day = new Date(now);
    day.setDate(day.getDate() - d);
    const isRestDay = day.getDay() === 1 || rand() < 0.2;
    if (!isRestDay && d > 0) {
      const start = new Date(day);
      start.setHours(rand() < 0.6 ? 6 + Math.floor(rand() * 3) : 17 + Math.floor(rand() * 2), Math.floor(rand() * 60), 0, 0);
      activities.push(makeActivity(rand, start.getTime(), p, activities.length));
    }
    hrvBase += (rand() - 0.5) * 3;
    const bed = new Date(day);
    bed.setDate(bed.getDate() - 1);
    bed.setHours(22, 30 + Math.floor(rand() * 60), 0, 0);
    const asleep = 360 + rand() * 140;
    const awake = 20 + rand() * 30;
    daily.push({
      date: dayKey(day.getTime()),
      steps: Math.round(5500 + rand() * 9000 + (isRestDay ? 0 : 3500)),
      activeMinutes: Math.round(15 + rand() * 50 + (isRestDay ? 0 : 35)),
      calories: Math.round(1900 + rand() * 900),
      restingHr: Math.round(p.restingHr + (rand() - 0.5) * 6),
      hrv: Math.round(hrvBase + (rand() - 0.5) * 14),
      spo2: Math.round((95.5 + rand() * 3) * 10) / 10,
      respiratoryRate: Math.round((13.5 + rand() * 2.5) * 10) / 10,
      skinTempDelta: Math.round((rand() - 0.5) * 8) / 10,
      sleep: {
        start: bed.getTime(),
        end: bed.getTime() + (asleep + awake) * 60000,
        minutesAsleep: Math.round(asleep),
        stages: { deep: Math.round(asleep * (0.13 + rand() * 0.07)), rem: Math.round(asleep * (0.18 + rand() * 0.06)), light: 0, awake: Math.round(awake) },
      },
      source: "demo",
    });
    const s = daily[daily.length - 1].sleep!;
    s.stages.light = s.minutesAsleep - s.stages.deep - s.stages.rem;
  }
  return { activities, daily };
}

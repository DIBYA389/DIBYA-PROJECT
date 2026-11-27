import { describe, expect, it } from "vitest";
import { computeBodyDays } from "./body";
import { generateDemo, loopRoute } from "./demo";
import { bodySignals, coachInsights } from "./insights";
import { LiveSegmentTracker } from "./liveSegments";
import { dayKey, summarize } from "./metrics";
import {
  acwrZone, aerobicDecoupling, detectIntervals, loadSeries, matchedActivities, monotony, paceZones, predictTime, riegel, vdotFromRace,
} from "./performance";
import { adaptWorkout, generatePlan, workoutStatus } from "./plan";
import { makeSegment, resample } from "./segments";
import { DEFAULT_PROFILE as P, type Activity, type DailyHealth, type TrackPoint } from "./types";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

describe("VDOT & race prediction (Daniels' tables)", () => {
  it("VDOT 50 predicts ≈ 19:57 5K, 41:21 10K, 1:31:35 half, 3:10:49 marathon", () => {
    expect(Math.abs(predictTime(50, 5000) - (19 * 60 + 57))).toBeLessThan(10);
    expect(Math.abs(predictTime(50, 10000) - (41 * 60 + 21))).toBeLessThan(20);
    expect(Math.abs(predictTime(50, 21097.5) - (91 * 60 + 35))).toBeLessThan(45);
    expect(Math.abs(predictTime(50, 42195) - (190 * 60 + 49))).toBeLessThan(120);
  });
  it("vdotFromRace and predictTime are inverses", () => {
    expect(vdotFromRace(10000, predictTime(42.3, 10000))).toBeCloseTo(42.3, 3);
  });
  it("pace zones for VDOT 50: threshold ≈ 4:15/km, interval ≈ 3:55/km, ordered slow→fast", () => {
    const z = Object.fromEntries(paceZones(50).map((p) => [p.key, p.range]));
    const mid = (r: [number, number]) => (r[0] + r[1]) / 2;
    expect(Math.abs(mid(z.T) - 255)).toBeLessThan(12);
    expect(Math.abs(mid(z.I) - 235)).toBeLessThan(12);
    expect(mid(z.E)).toBeGreaterThan(mid(z.M));
    expect(mid(z.M)).toBeGreaterThan(mid(z.T));
    expect(mid(z.R)).toBeLessThan(mid(z.I));
    expect(mmss(z.E[1])).toMatch(/^[45]:\d\d$/);
  });
  it("Riegel: doubling distance costs 2^1.06", () => {
    expect(riegel(1200, 5000, 10000)).toBeCloseTo(1200 * Math.pow(2, 1.06), 6);
  });
});

describe("load management", () => {
  it("steady load gives ACWR 1; a spike pushes it into the danger zone", () => {
    const now = new Date(2026, 5, 30, 12).getTime();
    const m = new Map<string, number>();
    for (let i = 0; i < 60; i++) m.set(dayKey(now - i * 864e5), 50);
    expect(loadSeries(m, 10, now).at(-1)!.acwr).toBeCloseTo(1, 6);
    for (let i = 0; i < 7; i++) m.set(dayKey(now - i * 864e5), 150);
    const r = loadSeries(m, 10, now).at(-1)!.acwr!;
    expect(acwrZone(r)).toBe("high");
  });
  it("monotony: identical days are maximally monotonous; varied days are not", () => {
    expect(monotony([50, 50, 50, 50, 50, 50, 50]).monotony).toBe(10);
    expect(monotony([0, 100, 0, 80, 0, 120, 0]).monotony).toBeLessThan(1.5);
  });
});

/** 1 Hz track: speed(s) m/s and hr(s), straight north. */
function track(seconds: number, speed: (s: number) => number, hr: (s: number) => number): TrackPoint[] {
  let d = 0;
  const pts: TrackPoint[] = [];
  for (let s = 0; s <= seconds; s++) {
    pts.push({ t: s * 1000, lat: d / 111_195, lon: 0, hr: hr(s), dist: d });
    d += speed(s);
  }
  return pts;
}

describe("efficiency & intervals", () => {
  it("decoupling ≈ 0 when steady, positive when HR drifts up at the same pace", () => {
    expect(Math.abs(aerobicDecoupling(track(3600, () => 3, () => 150))!)).toBeLessThan(0.5);
    expect(aerobicDecoupling(track(3600, () => 3, (s) => 140 + s / 180))!).toBeGreaterThan(4);
  });
  it("finds 5 work reps in 5 × (2 min hard / 2 min easy) and none in a steady run", () => {
    const iv = track(20 * 60 + 600, (s) => (s >= 300 && s < 1500 && Math.floor((s - 300) / 120) % 2 === 0 ? 4.5 : 2.5), () => 150);
    const reps = detectIntervals(iv).filter((r) => r.kind === "work");
    expect(reps).toHaveLength(5);
    expect(reps[0].distance).toBeGreaterThan(400);
    expect(reps[0].distance).toBeLessThan(620);
    expect(detectIntervals(track(1800, () => 3, () => 150))).toHaveLength(0);
    const all = detectIntervals(iv);
    for (let i = 1; i < all.length; i++) expect(all[i].kind === "recovery" && all[i - 1].kind === "recovery").toBe(false);
    expect(all[0].label).toBe("Warm-up");
    expect(all.at(-1)!.label).toBe("Cool-down");
  });
});

describe("training plan", () => {
  const today = new Date(2026, 0, 5, 12); // Monday
  const plan = generatePlan({ race: "half", raceDate: "2026-03-29", daysPerWeek: 4, currentWeeklyKm: 25, vdot: 45, createdAt: 0 }, today);

  it("periodises into base → build → peak → taper ending on race day", () => {
    expect(plan.weeks.map((w) => w.phase)).toEqual([...plan.weeks.map((w) => w.phase)].sort((a, b) => ["Base", "Build", "Peak", "Taper"].indexOf(a) - ["Base", "Build", "Peak", "Taper"].indexOf(b)));
    expect(plan.weeks.at(-1)!.phase).toBe("Taper");
    expect(plan.workouts.at(-1)!).toMatchObject({ type: "race", date: "2026-03-29" });
  });
  it("never ramps volume by more than ~10 % week to week and tapers down", () => {
    for (let i = 1; i < plan.weeks.length; i++) expect(plan.weeks[i].km).toBeLessThanOrEqual(Math.ceil(plan.weeks[i - 1].km * 1.1) + 7); // cut-back weeks rebound
    const peak = Math.max(...plan.weeks.map((w) => w.km));
    expect(plan.weeks.at(-1)!.km).toBeLessThan(peak * 0.6);
  });
  it("schedules the chosen number of runs per week with one long run ≤ 20 km", () => {
    const wk3 = plan.workouts.filter((w) => w.week === 3);
    expect(wk3).toHaveLength(4);
    expect(wk3.filter((w) => w.type === "long")).toHaveLength(1);
    expect(Math.max(...plan.workouts.filter((w) => w.type === "long").map((w) => w.distanceKm))).toBeLessThanOrEqual(20);
  });
  it("a plan created mid-week schedules nothing before its start day", () => {
    const fri = new Date(2026, 0, 9, 12);
    const p2 = generatePlan({ race: "10k", raceDate: "2026-03-14", daysPerWeek: 4, currentWeeklyKm: 20, vdot: 40, createdAt: 0 }, fri);
    expect(p2.workouts.every((w) => w.date >= "2026-01-09")).toBe(true);
  });
  it("adapts to recovery: red turns a key session into recovery; yellow trims intervals", () => {
    const key = plan.workouts.find((w) => w.type === "intervals")!;
    expect(adaptWorkout(key, "red").workout.type).toBe("recovery");
    expect(adaptWorkout(key, "yellow").workout.distanceKm).toBeLessThan(key.distanceKm);
    expect(adaptWorkout(key, "green").workout).toEqual(key);
  });
  it("marks workouts done / partial / missed from activities", () => {
    const w = plan.workouts[0];
    const run = (km: number): Activity => ({ id: "x", name: "", sport: "run", startTime: new Date(`${w.date}T07:00`).getTime(), movingTime: 1, elapsedTime: 1, distance: km * 1000, elevationGain: 0, points: [], source: "recorded" });
    expect(workoutStatus(w, [run(w.distanceKm)], "2026-12-31").status).toBe("done");
    expect(workoutStatus(w, [run(w.distanceKm * 0.5)], "2026-12-31").status).toBe("partial");
    expect(workoutStatus(w, [], "2026-12-31").status).toBe("missed");
  });
});

describe("body signals", () => {
  const base: DailyHealth[] = Array.from({ length: 30 }, (_, i) => ({ date: `d${i}`, restingHr: 55 + (i % 3) - 1, hrv: 60 + (i % 5) - 2, respiratoryRate: 14.5, spo2: 97, source: "demo" }));
  it("normal day → level 0; RHR up + HRV down + breathing up → level 2", () => {
    expect(bodySignals({ date: "t", restingHr: 55, hrv: 60, respiratoryRate: 14.6, source: "demo" }, base).level).toBe(0);
    const s = bodySignals({ date: "t", restingHr: 62, hrv: 45, respiratoryRate: 16, skinTempDelta: 0.7, source: "demo" }, base);
    expect(s.level).toBe(2);
    expect(s.signals.map((x) => x.key)).toEqual(["restingHr", "hrv", "respiratoryRate", "skinTemp"]);
  });
  it("needs two weeks of baseline before flagging anything", () => {
    expect(bodySignals({ date: "t", restingHr: 80, source: "demo" }, base.slice(0, 5)).level).toBe(0);
  });
});

describe("live segments", () => {
  const route = loopRoute(0);
  const seg = makeSegment(resample(Array.from({ length: 46 }, (_, i) => route.at(300 + i * 20)), 20), "Test climb", "run");
  it("starts at the segment, tracks progress and delta, finishes with a PR", () => {
    const tr = new LiveSegmentTracker([seg], new Map([[seg.id, 400]]));
    const events: string[] = [];
    let maxFrac = 0, delta: number | undefined;
    for (let t = 0; t < 600; t++) {
      const u = tr.update(route.at(t * 3), t);
      if (u.started) events.push("start");
      if (u.active) { maxFrac = Math.max(maxFrac, u.active.frac); delta = u.active.delta; }
      if (u.finished) { events.push(`finish:${Math.round(u.finished.time)}:${u.finished.isPr}`); break; }
    }
    expect(events[0]).toBe("start");
    const [, time, pr] = events[1].split(":");
    expect(Math.abs(Number(time) - seg.distance / 3)).toBeLessThan(15);
    expect(pr).toBe("true"); // ~300 s < 400 s PR
    expect(maxFrac).toBeGreaterThan(0.85);
    expect(delta).toBeLessThan(0); // ahead of PR pace
  });
  it("announces an upcoming segment and abandons when leaving the path", () => {
    const tr = new LiveSegmentTracker([seg], new Map());
    expect(tr.update(route.at(150), 0).upcoming?.name).toBe("Test climb");
    tr.update(route.at(300), 1);
    expect(tr.update({ lat: route.at(400).lat + 0.002, lon: route.at(400).lon }, 30).abandoned).toBe("Test climb");
  });
});

describe("insights & matched activities on demo data", () => {
  const now = new Date(2026, 10, 27, 12).getTime();
  const demo = generateDemo(P, 90, now);
  it("coach insights produce ranked, non-empty observations", () => {
    const body = computeBodyDays(demo.daily, demo.activities, P, 90, now);
    const load = new Map<string, number>();
    for (const a of demo.activities) load.set(dayKey(a.startTime), (load.get(dayKey(a.startTime)) ?? 0) + (a.load ?? 0));
    const ins = coachInsights(body, demo.activities, loadSeries(load, 30, now), 2);
    expect(ins.length).toBeGreaterThan(3);
    expect(ins.every((i) => i.title && i.detail)).toBe(true);
  });
  it("matched activities share a route and similar distance", () => {
    const a = demo.activities.find((x) => x.routeId === "demo-route-0" && x.sport === "run")!;
    const m = matchedActivities(a, demo.activities);
    expect(m.length).toBeGreaterThan(0);
    expect(m.every((x) => x.sport === a.sport && Math.abs(x.distance - a.distance) / a.distance < 0.15)).toBe(true);
  });
  it("summarize output feeds decoupling for real demo runs", () => {
    const a = demo.activities.find((x) => x.sport === "run" && x.movingTime > 1800)!;
    const s = summarize(a.points, "run", P);
    expect(aerobicDecoupling(s.points)).toBeDefined();
  });
});

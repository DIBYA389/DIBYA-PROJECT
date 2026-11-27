import { describe, expect, it } from "vitest";
import {
  STRAIN_K, computeBodyDays, estimateVo2max, fitnessAge, journalInsights, loadForStrain, recovery, recoveryZone, sleepConsistency, sleepNeed, sleepPlan,
  strainFromLoad, strainTarget, stressLevel, vo2maxFromHr, vo2maxFromRun,
} from "./body";
import { CHALLENGES, challengeProgress, weekStreak } from "./challenges";
import { generateDemo, loopRoute } from "./demo";
import { gradeAdjustedDistance, minettiCost, summarize } from "./metrics";
import { allEfforts, findEfforts, makeSegment, polylineLength, resample } from "./segments";
import { DEFAULT_PROFILE, type Activity, type DailyHealth, type TrackPoint } from "./types";

const P = DEFAULT_PROFILE;

describe("strain", () => {
  it("is 0 at rest, saturates below 21 and is invertible", () => {
    expect(strainFromLoad(0)).toBe(0);
    expect(strainFromLoad(10_000)).toBeLessThanOrEqual(21);
    expect(strainFromLoad(STRAIN_K)).toBeCloseTo(21 * (1 - Math.exp(-1)), 6);
    expect(strainFromLoad(loadForStrain(14))).toBeCloseTo(14, 6);
  });
  it("is diminishing: the same extra load adds less strain on a big day", () => {
    expect(strainFromLoad(60) - strainFromLoad(0)).toBeGreaterThan(strainFromLoad(260) - strainFromLoad(200));
  });
  it("targets follow recovery zones", () => {
    expect(strainTarget(80)).toEqual([14, 18]);
    expect(strainTarget(50)).toEqual([10, 14]);
    expect(strainTarget(20)).toEqual([6, 10]);
  });
});

describe("recovery", () => {
  const base: DailyHealth[] = Array.from({ length: 30 }, (_, i) => ({ date: `d${i}`, hrv: 50 + ((i % 5) - 2) * 2, restingHr: 56 + ((i % 3) - 1), respiratoryRate: 14.5, source: "demo" }));
  it("neutral day ≈ low 60s, zones at 34/67", () => {
    const r = recovery({ date: "t", hrv: 50, restingHr: 56, respiratoryRate: 14.5, source: "demo" }, base, 85)!;
    expect(r.score).toBeGreaterThan(58);
    expect(r.score).toBeLessThan(67);
    expect(recoveryZone(67)).toBe("green");
    expect(recoveryZone(66)).toBe("yellow");
    expect(recoveryZone(33)).toBe("red");
  });
  it("high HRV + low RHR + full sleep → green; the opposite → red", () => {
    expect(recovery({ date: "t", hrv: 58, restingHr: 54, source: "demo" }, base, 100)!.zone).toBe("green");
    expect(recovery({ date: "t", hrv: 40, restingHr: 60, respiratoryRate: 16.5, skinTempDelta: 0.9, source: "demo" }, base, 65)!.zone).toBe("red");
  });
  it("flags calibration when there is no baseline", () => {
    expect(recovery({ date: "t", hrv: 50, restingHr: 56, source: "demo" }, [], 90)!.calibrating).toBe(true);
  });
});

describe("sleep", () => {
  it("need grows with strain above 10 and repays half the debt, capped at 45 min", () => {
    expect(sleepNeed(P, 8, 0).total).toBe(465);
    expect(sleepNeed(P, 16, 0).strain).toBe(24);
    expect(sleepNeed(P, 10, 60).debt).toBe(30);
    expect(sleepNeed(P, 10, 500).debt).toBe(45);
  });
  it("consistency: identical nights = 100, scattered nights lower; handles midnight", () => {
    const n = (bedH: number, bedM: number) => {
      const s = new Date(2026, 0, 10, bedH, bedM).getTime();
      return { start: s, end: s + 8 * 3600e3 };
    };
    expect(sleepConsistency([n(23, 0), n(23, 0), n(23, 0)])).toBe(100);
    expect(sleepConsistency([n(23, 50), n(0, 10), n(23, 55)])).toBeGreaterThan(80); // straddles midnight
    expect(sleepConsistency([n(21, 0), n(1, 0), n(23, 0)])!).toBeLessThan(10);
  });
  it("planner: Peak bedtime is earliest and asks for the full need", () => {
    const now = new Date(2026, 0, 10, 15, 0).getTime();
    const [peak, perform, getBy] = sleepPlan(480, "06:30", 90, now);
    expect(peak.asleepMin).toBe(480);
    expect(peak.bedtime).toBeLessThan(perform.bedtime);
    expect(perform.bedtime).toBeLessThan(getBy.bedtime);
    expect(new Date(peak.wake).getHours()).toBe(6);
    expect((peak.wake - peak.bedtime) / 60000).toBeCloseTo(480 / 0.9, 0);
  });
});

describe("stress & fitness", () => {
  it("stress is 0 at resting HR and capped at 3", () => {
    expect(stressLevel(P.restingHr, P)).toBe(0);
    expect(stressLevel(180, P)).toBe(3);
    expect(stressLevel(P.restingHr, P, 30, 50)).toBeGreaterThan(0);
  });
  it("Uth VO₂max and fitness age", () => {
    expect(vo2maxFromHr(190, 50)).toBeCloseTo(58.14, 2);
    expect(fitnessAge(54.4, "male")).toBe(20);
    expect(fitnessAge(54.4 - 0.32 * 20, "male")).toBe(40);
  });
  it("run-based VO₂max: 10 km in 50 min at 85 % HRR ≈ 48", () => {
    const v = vo2maxFromRun(10_000, 3000, 50 + 0.85 * 140, { restingHr: 50, maxHr: 190 })!;
    expect(v).toBeGreaterThan(45);
    expect(v).toBeLessThan(52);
  });
});

describe("grade-adjusted pace", () => {
  it("Minetti cost: flat 3.6, uphill costs more, gentle downhill less", () => {
    expect(minettiCost(0)).toBeCloseTo(3.6, 6);
    expect(minettiCost(0.1)).toBeGreaterThan(5);
    expect(minettiCost(-0.1)).toBeLessThan(3.6);
  });
  it("uphill track has a larger flat-equivalent distance", () => {
    const pts: TrackPoint[] = Array.from({ length: 101 }, (_, i) => ({ t: i * 1000, dist: i * 10, ele: i * 0.5 })); // 5 % grade
    expect(gradeAdjustedDistance(pts)!).toBeGreaterThan(1000 * 1.2);
    const flat = pts.map((p) => ({ ...p, ele: 0 }));
    expect(gradeAdjustedDistance(flat)!).toBeCloseTo(1000, 0);
  });
});

describe("segments", () => {
  const route = loopRoute(0);
  const lapTrack = (laps: number, speed: number, t0 = 0): TrackPoint[] => {
    const pts: TrackPoint[] = [];
    for (let s = 0; s * speed <= route.length * laps; s += 2) pts.push({ t: t0 + s * 1000, ...route.at(s * speed) });
    return pts;
  };
  const act = (id: string, pts: TrackPoint[]): Activity => ({ id, name: id, sport: "run", startTime: pts[0].t, source: "demo", ...summarize(pts, "run", P) });
  const seg = makeSegment(resample(Array.from({ length: 50 }, (_, i) => route.at(300 + i * 20)), 20), "Test", "run");

  it("resample keeps length and spacing", () => {
    const line = [{ lat: 0, lon: 0 }, { lat: 0.01, lon: 0 }];
    const r = resample(line, 50);
    expect(polylineLength(r)).toBeCloseTo(polylineLength(line), 0);
    expect(r.length).toBe(Math.ceil(polylineLength(line) / 50) + 1);
  });
  it("finds one effort per lap with the right time", () => {
    const a = act("a", lapTrack(3, 4));
    const e = findEfforts(a, seg);
    expect(e).toHaveLength(3);
    expect(e[0].time).toBeGreaterThan(seg.distance / 4 - 6);
    expect(e[0].time).toBeLessThan(seg.distance / 4 + 6);
  });
  it("faster activity ranks first; unrelated track has no effort", () => {
    const slow = act("slow", lapTrack(1, 3));
    const fast = act("fast", lapTrack(1, 4.5, 1e9));
    const other = act("other", Array.from({ length: 200 }, (_, i) => ({ t: i * 1000, lat: 10 + i * 1e-4, lon: 10 })));
    const efforts = allEfforts([slow, fast, other], [seg]).sort((x, y) => x.time - y.time);
    expect(efforts.map((x) => x.activityId)).toEqual(["fast", "slow"]);
  });
  it("reverse direction doesn't count", () => {
    const fwd = lapTrack(1, 4);
    const rev = fwd.map((p, i) => ({ ...fwd[fwd.length - 1 - i], t: p.t }));
    expect(findEfforts(act("rev", rev), seg)).toHaveLength(0);
  });
});

describe("demo data + challenges + journal", () => {
  const now = new Date(2026, 10, 27, 12).getTime();
  const demo = generateDemo(P, 90, now);
  const body = computeBodyDays(demo.daily, demo.activities, P, 90, now);

  it("demo climb segments actually climb", () => {
    for (const id of ["demo-seg-1", "demo-seg-4", "demo-seg-5"]) {
      const sg = demo.segments.find((x) => x.id === id)!;
      expect(sg.avgGrade).toBeGreaterThan(1);
      expect(sg.elevationGain).toBeGreaterThan(10);
    }
  });
  it("demo segments get many efforts", () => {
    const efforts = allEfforts(demo.activities, demo.segments);
    const bySeg = new Set(efforts.map((e) => e.segmentId));
    expect(efforts.length).toBeGreaterThan(30);
    expect(bySeg.size).toBeGreaterThanOrEqual(4);
  });
  it("body days: recovery spans all three zones and sleep metrics are filled", () => {
    const zones = new Set(body.map((b) => b.recovery?.zone).filter(Boolean));
    expect(zones).toEqual(new Set(["green", "yellow", "red"]));
    const last = body.at(-1)!;
    expect(last.sleepPerformance).toBeGreaterThan(40);
    expect(last.consistency).toBeDefined();
  });
  it("journal insights recover the built-in effects (alcohol hurts, meditation helps)", () => {
    const ins = journalInsights(demo.journal, body);
    const alcohol = ins.find((i) => i.id === "alcohol")!;
    expect(alcohol.delta).toBeLessThan(-8);
    expect(ins.find((i) => i.id === "meditation")!.delta).toBeGreaterThan(0);
  });
  it("VO₂max estimator recovers the demo athlete's true VO₂max (46) from runs", () => {
    const v = estimateVo2max([...demo.activities].reverse().map((a) => ({ ...a, startTime: a.startTime - now + Date.now() })), P);
    expect(v.method).toMatch(/runs/);
    expect(Math.abs(v.value - 46)).toBeLessThan(3);
  });
  it("challenges compute progress and streaks", () => {
    const month = "2026-11";
    const p = challengeProgress(month, demo.activities, demo.daily);
    expect(p).toHaveLength(CHALLENGES.length);
    expect(p.find((c) => c.def.id === "days-15")!.value).toBeGreaterThan(10);
    expect(weekStreak(demo.activities, now)).toBeGreaterThan(5);
  });
});

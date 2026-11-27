import { describe, expect, it } from "vitest";
import { elevationGain, haversine, withCumulativeDistance } from "./geo";
import { activeClock, bestEfforts, fitnessSeries, hrZones, readiness, splits, summarize, timeInZones, trimp, zoneOf } from "./metrics";
import { DEFAULT_PROFILE, type DailyHealth, type TrackPoint } from "./types";
import * as f from "./format";

/** Straight line north at constant speed v (m/s), one sample per second. */
function line(seconds: number, v: number, hr?: (s: number) => number): TrackPoint[] {
  const pts: TrackPoint[] = [];
  for (let s = 0; s <= seconds; s++) pts.push({ t: s * 1000, lat: (s * v) / 111_195, lon: 0, hr: hr?.(s) });
  return pts;
}

describe("geo", () => {
  it("haversine: 1° latitude ≈ 111.2 km", () => {
    expect(haversine(0, 0, 1, 0)).toBeCloseTo(111_195, -2);
  });
  it("cumulative distance ignores GPS spikes", () => {
    const pts = line(10, 3);
    pts[5] = { ...pts[5], lat: 1 }; // 111 km jump
    const out = withCumulativeDistance(pts);
    expect(out.at(-1)!.dist!).toBeLessThan(40);
  });
  it("elevation gain ignores sub-threshold jitter", () => {
    const pts = [0, 1, 0, 1, 0, 5, 4, 10].map((ele, i) => ({ t: i, ele }));
    expect(elevationGain(pts, 3)).toBe(10);
  });
});

describe("zones & load", () => {
  const z = hrZones(190, 50);
  it("Karvonen zone boundaries", () => {
    expect(z[0].min).toBe(120); // 50 + 0.5·140
    expect(z[4].max).toBe(190);
    expect(zoneOf(100, z)).toBe(0);
    expect(zoneOf(150, z)).toBe(3);
    expect(zoneOf(185, z)).toBe(5);
  });
  it("time in zones sums to active time", () => {
    const pts = line(600, 3, (s) => (s < 300 ? 130 : 170));
    const t = timeInZones(pts, z);
    expect(t.reduce((a, b) => a + b, 0)).toBe(600);
    expect(t[1]).toBe(299);
    expect(t[4]).toBe(301);
  });
  it("TRIMP grows with intensity and duration", () => {
    const p = { maxHr: 190, restingHr: 50, sex: "male" as const };
    const easy = trimp(line(1800, 3, () => 130), p);
    const hard = trimp(line(1800, 3, () => 170), p);
    expect(hard).toBeGreaterThan(easy * 1.5);
    // 30 min at HRr = 0.857: 30·0.857·0.64·e^(1.92·0.857) ≈ 85
    expect(hard).toBeCloseTo(30 * (120 / 140) * 0.64 * Math.exp(1.92 * (120 / 140)), 0);
  });
});

describe("pause handling", () => {
  it("paused samples add neither distance nor moving time", () => {
    const pts = line(20, 3);
    for (let i = 5; i < 10; i++) pts[i].paused = true;
    const clock = activeClock(pts);
    expect(clock.at(-1)).toBe(15);
    const s = summarize(pts, "run", DEFAULT_PROFILE);
    expect(s.movingTime).toBe(15);
    expect(s.elapsedTime).toBe(20);
  });
});

describe("splits & best efforts", () => {
  it("negative-split run produces 1 km splits with correct times", () => {
    // 1 km at 4 m/s (250 s) then 1 km at 5 m/s (200 s)
    const pts: TrackPoint[] = [];
    let d = 0;
    for (let s = 0; s <= 450; s++) {
      pts.push({ t: s * 1000, lat: d / 111_195, lon: 0 });
      d += s < 250 ? 4 : 5;
    }
    const sp = splits(pts, 1000);
    expect(sp).toHaveLength(2);
    expect(sp[0].time).toBeCloseTo(250, 0);
    expect(sp[1].time).toBeCloseTo(200, 0);
    const be = bestEfforts(pts, [1000]);
    expect(be.get(1000)).toBeCloseTo(200, 0);
  });
});

describe("fitness model", () => {
  it("CTL approaches steady daily load; form goes negative after a hard block", () => {
    const now = new Date(2026, 5, 30, 12).getTime();
    const acts = Array.from({ length: 200 }, (_, i) => ({ startTime: now - i * 864e5, load: 100 }));
    const s = fitnessSeries(acts, 10, now);
    expect(s.at(-1)!.fitness).toBeGreaterThan(95);
    expect(Math.abs(s.at(-1)!.form)).toBeLessThan(5);
    const block = fitnessSeries([...acts.map((a) => ({ ...a, load: 40 })), ...[0, 1, 2, 3, 4].map((i) => ({ startTime: now - i * 864e5, load: 250 }))], 5, now);
    expect(block.at(-1)!.form).toBeLessThan(-20);
  });
});

describe("readiness", () => {
  const hist: DailyHealth[] = Array.from({ length: 30 }, (_, i) => ({ date: `d${i}`, hrv: 50 + (i % 5) - 2, restingHr: 55 + (i % 3) - 1, source: "demo" }));
  it("high HRV + low RHR + good sleep scores higher than the opposite", () => {
    const good = readiness({ date: "t", hrv: 65, restingHr: 50, sleep: { start: 0, end: 0, minutesAsleep: 480, stages: { deep: 0, light: 0, rem: 0, awake: 0 } }, source: "demo" }, hist, 5);
    const bad = readiness({ date: "t", hrv: 35, restingHr: 62, sleep: { start: 0, end: 0, minutesAsleep: 300, stages: { deep: 0, light: 0, rem: 0, awake: 0 } }, source: "demo" }, hist, -30);
    expect(good.score).toBeGreaterThan(85);
    expect(bad.score).toBeLessThan(30);
  });
});

describe("format", () => {
  it("pace and duration", () => {
    expect(f.duration(3725)).toBe("1:02:05");
    expect(f.pace(5000, 1500, "metric")).toBe("5:00 /km");
    expect(f.pace(1609.344, 480, "imperial")).toBe("8:00 /mi");
    expect(f.speed(10000, 1200, "metric")).toBe("30.0 km/h");
  });
});

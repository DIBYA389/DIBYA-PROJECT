import { describe, expect, it } from "vitest";
import { parseHeartRateMeasurement, rmssd } from "./hrParser";
import { deepFind, mapExerciseType, normalizeExercise, normalizeSleep, samples, toDaily, toEpochMs, VALUE_KEYS } from "./googleHealthNormalize";

const dv = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer);

describe("BLE Heart Rate Measurement (0x2A37)", () => {
  it("uint8 HR, no extras", () => {
    expect(parseHeartRateMeasurement(dv([0x00, 72]))).toEqual({ bpm: 72, contact: undefined, energyKJ: undefined, rr: [] });
  });
  it("uint16 HR with contact detected", () => {
    const m = parseHeartRateMeasurement(dv([0x07, 0x2c, 0x01])); // 300 bpm LE, contact supported+detected
    expect(m.bpm).toBe(300);
    expect(m.contact).toBe(true);
  });
  it("contact supported but not detected", () => {
    expect(parseHeartRateMeasurement(dv([0x04, 80])).contact).toBe(false);
  });
  it("energy expended + two RR intervals", () => {
    // flags: energy(0x08) | rr(0x10); hr 65; energy 0x0102; rr 1024 (=1000ms), 512 (=500ms)
    const m = parseHeartRateMeasurement(dv([0x18, 65, 0x02, 0x01, 0x00, 0x04, 0x00, 0x02]));
    expect(m.bpm).toBe(65);
    expect(m.energyKJ).toBe(258);
    expect(m.rr).toEqual([1000, 500]);
  });
  it("RMSSD from RR series filters ectopic beats", () => {
    expect(rmssd([1000, 1010, 1000, 1010])).toBeCloseTo(10, 5);
    expect(rmssd([1000, 1010, 400, 1000, 1010])).toBeCloseTo(10, 5); // 400 ms dropped
  });
});

describe("Google Health normalisation", () => {
  it("time parsing handles ISO, epoch s/ms, Timestamp and civil date", () => {
    expect(toEpochMs("2026-11-01T10:00:00Z")).toBe(Date.UTC(2026, 10, 1, 10));
    expect(toEpochMs(1_700_000_000)).toBe(1_700_000_000_000);
    expect(toEpochMs({ seconds: "1700000000", nanos: 5e8 })).toBe(1_700_000_000_500);
    expect(toEpochMs({ year: 2026, month: 11, day: 1 })).toBe(new Date(2026, 10, 1, 12).getTime());
  });
  it("deepFind respects key priority over depth", () => {
    expect(deepFind({ a: { beatsPerMinute: 61 }, value: 3 }, ["beatsPerMinute", "value"])).toBe(61);
  });
  it("extracts HR samples from nested data points and aggregates steps per day", () => {
    const hr = [
      { name: "x/2", heartRate: { sampleTime: { physicalTime: "2026-11-01T10:00:05Z" }, beatsPerMinute: "64" } },
      { name: "x/1", heartRate: { sampleTime: { physicalTime: "2026-11-01T10:00:00Z" }, beatsPerMinute: 62 } },
      { name: "bad" },
    ];
    const s = samples(hr, VALUE_KEYS.heartRate);
    expect(s.map((x) => x.v)).toEqual([62, 64]);
    const steps = [
      { steps: { interval: { startTime: "2026-11-01T09:00:00" }, count: "1200" } },
      { steps: { interval: { startTime: "2026-11-01T10:00:00" }, count: 800 } },
    ];
    expect(toDaily(samples(steps, VALUE_KEYS.steps), "sum", "steps")).toEqual([{ date: "2026-11-01", source: "google-health", steps: 2000 }]);
  });
  it("sleep: stage segments → minutes", () => {
    const [d] = normalizeSleep([
      {
        sleep: {
          interval: { startTime: "2026-11-01T22:00:00", endTime: "2026-11-02T06:00:00" },
          stages: [
            { type: "LIGHT", startTime: "2026-11-01T22:00:00", endTime: "2026-11-02T01:00:00" },
            { type: "DEEP", startTime: "2026-11-02T01:00:00", endTime: "2026-11-02T02:30:00" },
            { type: "REM", startTime: "2026-11-02T02:30:00", endTime: "2026-11-02T05:30:00" },
            { type: "AWAKE", startTime: "2026-11-02T05:30:00", endTime: "2026-11-02T06:00:00" },
          ],
        },
      },
    ]);
    expect(d.date).toBe("2026-11-02");
    expect(d.sleep!.stages).toEqual({ light: 180, deep: 90, rem: 180, awake: 30 });
    expect(d.sleep!.minutesAsleep).toBe(450);
  });
  it("exercise sessions → activities", () => {
    expect(mapExerciseType("RUNNING")).toBe("run");
    expect(mapExerciseType("Outdoor Bike")).toBe("ride");
    const [a] = normalizeExercise([
      { name: "users/me/dataTypes/exercise/dataPoints/abc", exercise: { interval: { startTime: "2026-11-01T07:00:00Z", endTime: "2026-11-01T07:45:00Z" }, exerciseType: "RUNNING", displayName: "Morning Run", distanceMeters: 8000, averageHeartRate: 151 } },
    ]);
    expect(a.sport).toBe("run");
    expect(a.distance).toBe(8000);
    expect(a.movingTime).toBe(2700);
    expect(a.avgHr).toBe(151);
    expect(a.id.startsWith("gh:")).toBe(true);
  });
});

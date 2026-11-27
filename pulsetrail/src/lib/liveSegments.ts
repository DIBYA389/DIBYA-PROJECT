/**
 * Live segments: detect segment starts during recording, track progress along
 * the segment, and compare against the personal record in real time.
 * Comparison assumes the PR was run at even pace (time at fraction f = PR × f).
 */
import { haversine } from "./geo";
import type { Segment } from "./types";

export interface LiveSegment {
  segmentId: string;
  name: string;
  length: number;
  startMoving: number;
  frac: number; // 0..1 progress along the segment
  elapsed: number; // s
  prTime?: number;
  /** + = behind the PR pace line, − = ahead (seconds) */
  delta?: number;
}

export interface LiveSegmentResult {
  segmentId: string;
  name: string;
  time: number;
  prTime?: number;
  isPr: boolean;
}

export interface TrackerUpdate {
  active?: LiveSegment;
  started?: LiveSegment;
  finished?: LiveSegmentResult;
  abandoned?: string;
  upcoming?: { name: string; meters: number };
}

const START_R = 22; // m
const END_R = 25;
const OFF_PATH = 60;

export class LiveSegmentTracker {
  private cum = new Map<string, number[]>();
  private active?: LiveSegment & { lastIdx: number };
  private cooldown = new Map<string, number>(); // segmentId → moving time when it may re-trigger

  constructor(private segments: Segment[], private pr: Map<string, number>) {
    for (const s of segments) {
      const c = [0];
      for (let i = 1; i < s.points.length; i++) c.push(c[i - 1] + haversine(s.points[i - 1].lat, s.points[i - 1].lon, s.points[i].lat, s.points[i].lon));
      this.cum.set(s.id, c);
    }
  }

  update(pos: { lat?: number; lon?: number }, movingTime: number): TrackerUpdate {
    if (pos.lat === undefined || pos.lon === undefined) return { active: this.public() };
    const { lat, lon } = pos;

    if (this.active) {
      const seg = this.segments.find((s) => s.id === this.active!.segmentId)!;
      const cum = this.cum.get(seg.id)!;
      // Nearest segment vertex, allowing only small backwards movement.
      let best = -1, bestD = Infinity;
      for (let i = Math.max(0, this.active.lastIdx - 3); i < seg.points.length; i++) {
        const d = haversine(lat, lon, seg.points[i].lat, seg.points[i].lon);
        if (d < bestD) { bestD = d; best = i; }
      }
      const elapsed = movingTime - this.active.startMoving;
      if (bestD > OFF_PATH || elapsed > (this.active.prTime ?? seg.distance / 1.2) * 3) {
        const name = this.active.name;
        this.cooldown.set(seg.id, movingTime + 30);
        this.active = undefined;
        return { abandoned: name };
      }
      const frac = Math.min(1, cum[best] / seg.distance);
      this.active = { ...this.active, lastIdx: best, frac, elapsed, delta: this.active.prTime !== undefined ? elapsed - this.active.prTime * frac : undefined };
      const end = seg.points[seg.points.length - 1];
      if ((frac >= 0.9 && haversine(lat, lon, end.lat, end.lon) <= END_R) || frac >= 0.995) {
        const pr = this.active.prTime;
        const res: LiveSegmentResult = { segmentId: seg.id, name: seg.name, time: elapsed, prTime: pr, isPr: pr === undefined || elapsed < pr };
        if (res.isPr) this.pr.set(seg.id, elapsed);
        this.cooldown.set(seg.id, movingTime + 60);
        this.active = undefined;
        return { finished: res };
      }
      return { active: this.public() };
    }

    // Not on a segment: look for a start nearby.
    let upcoming: TrackerUpdate["upcoming"];
    for (const s of this.segments) {
      const st = s.points[0];
      const d = haversine(lat, lon, st.lat, st.lon);
      if (d <= START_R && (this.cooldown.get(s.id) ?? -1) <= movingTime) {
        this.active = { segmentId: s.id, name: s.name, length: s.distance, startMoving: movingTime, frac: 0, elapsed: 0, prTime: this.pr.get(s.id), delta: 0, lastIdx: 0 };
        return { started: this.public(), active: this.public() };
      }
      if (d < 400 && (!upcoming || d < upcoming.meters)) upcoming = { name: s.name, meters: Math.round(d) };
    }
    return { upcoming };
  }

  private public(): LiveSegment | undefined {
    if (!this.active) return undefined;
    const { lastIdx: _l, ...rest } = this.active;
    return rest;
  }
}

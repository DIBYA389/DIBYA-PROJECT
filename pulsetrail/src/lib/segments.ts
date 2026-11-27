/**
 * Segments: user-defined stretches of road or trail. Every activity is scanned
 * for passes over each segment, giving per-segment leaderboards and medals.
 */
import { elevationGain, haversine, hasFix, withCumulativeDistance } from "./geo";
import { activeClock } from "./metrics";
import type { Activity, LatLon, Segment, TrackPoint } from "./types";

export interface Effort {
  segmentId: string;
  activityId: string;
  startIndex: number;
  endIndex: number;
  startTime: number;
  time: number; // seconds
  avgHr?: number;
}

/** Resample a polyline so consecutive points are ~`stepM` apart (keeps segments small and matching fast). */
export function resample(points: LatLon[], stepM = 20): LatLon[] {
  if (points.length < 2) return points;
  const out: LatLon[] = [points[0]];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const d = haversine(a.lat, a.lon, b.lat, b.lon);
    let pos = stepM - carry;
    while (pos <= d) {
      const f = pos / d;
      out.push({
        lat: a.lat + f * (b.lat - a.lat),
        lon: a.lon + f * (b.lon - a.lon),
        ele: a.ele !== undefined && b.ele !== undefined ? a.ele + f * (b.ele - a.ele) : undefined,
      });
      pos += stepM;
    }
    carry = d - (pos - stepM);
  }
  const last = points[points.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

export function polylineLength(points: LatLon[]): number {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += haversine(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon);
  return d;
}

/** Build a segment from the part of an activity between two cumulative distances. */
export function segmentFromActivity(a: Activity, startM: number, endM: number, name: string): Segment {
  const pts = (a.points[0]?.dist === undefined ? withCumulativeDistance(a.points) : a.points).filter(
    (p) => hasFix(p) && (p.dist ?? 0) >= startM && (p.dist ?? 0) <= endM,
  );
  const points = resample(pts.map((p) => ({ lat: p.lat!, lon: p.lon!, ele: p.ele })), 20);
  return makeSegment(points, name, a.sport);
}

export function makeSegment(points: LatLon[], name: string, sport: Segment["sport"]): Segment {
  const distance = polylineLength(points);
  const first = points[0]?.ele, last = points[points.length - 1]?.ele;
  return {
    id: crypto.randomUUID(),
    name,
    sport,
    points,
    distance,
    elevationGain: elevationGain(points.map((p, i) => ({ t: i, ele: p.ele }))),
    avgGrade: first !== undefined && last !== undefined && distance > 0 ? ((last - first) / distance) * 100 : 0,
    createdAt: Date.now(),
  };
}

const START_TOL = 30; // m: must pass this close to the start and end
const PATH_TOL = 50; // m: and this close to each checkpoint along the way

/** Find every pass over `seg` in an activity's track. */
export function findEfforts(a: Activity, seg: Segment): Effort[] {
  if (seg.points.length < 2 || a.points.length < 2) return [];
  const pts = a.points[0]?.dist === undefined ? withCumulativeDistance(a.points) : a.points;
  const start = seg.points[0], end = seg.points[seg.points.length - 1];
  const checkpoints = [0.25, 0.5, 0.75].map((f) => seg.points[Math.floor(f * (seg.points.length - 1))]);
  const near = (p: TrackPoint, q: LatLon, tol: number) => hasFix(p) && haversine(p.lat, p.lon, q.lat, q.lon) <= tol;
  const clock = activeClock(pts);
  const out: Effort[] = [];

  let i = 0;
  while (i < pts.length) {
    if (!near(pts[i], start, START_TOL)) { i++; continue; }
    // Choose the closest sample within this pass of the start.
    let bestI = i, bestD = Infinity;
    for (let k = i; k < pts.length && near(pts[k], start, START_TOL); k++) {
      const d = haversine(pts[k].lat!, pts[k].lon!, start.lat, start.lon);
      if (d < bestD) { bestD = d; bestI = k; }
    }
    const d0 = pts[bestI].dist ?? 0;
    let endIdx = -1;
    for (let j = bestI + 1; j < pts.length; j++) {
      const covered = (pts[j].dist ?? 0) - d0;
      if (covered > seg.distance * 1.3) break;
      if (covered >= seg.distance * 0.8 && near(pts[j], end, START_TOL)) {
        let bj = j, bd = Infinity;
        for (let k = j; k < pts.length && near(pts[k], end, START_TOL); k++) {
          const d = haversine(pts[k].lat!, pts[k].lon!, end.lat, end.lon);
          if (d < bd) { bd = d; bj = k; }
        }
        endIdx = bj;
        break;
      }
    }
    if (endIdx > 0) {
      const slice = pts.slice(bestI, endIdx + 1);
      const onPath = checkpoints.every((c) => slice.some((p) => near(p, c, PATH_TOL)));
      if (onPath) {
        const hrs = slice.map((p) => p.hr).filter((h): h is number => typeof h === "number");
        out.push({
          segmentId: seg.id,
          activityId: a.id,
          startIndex: bestI,
          endIndex: endIdx,
          startTime: pts[bestI].t,
          time: clock[endIdx] - clock[bestI],
          avgHr: hrs.length ? hrs.reduce((x, y) => x + y, 0) / hrs.length : undefined,
        });
        i = endIdx + 1;
        continue;
      }
    }
    i = bestI + 1;
    while (i < pts.length && near(pts[i], start, START_TOL)) i++;
  }
  return out;
}

/** Cheap bounding-box test so we only scan activities that could contain the segment. */
export function couldContain(a: Activity, seg: Segment): boolean {
  const s = seg.points[0];
  const pad = 0.0005;
  let found = false;
  for (const p of a.points) {
    if (hasFix(p) && Math.abs(p.lat - s.lat) < pad && Math.abs(p.lon - s.lon) < pad) { found = true; break; }
  }
  return found;
}

export function allEfforts(activities: Activity[], segments: Segment[]): Effort[] {
  const out: Effort[] = [];
  for (const seg of segments) {
    for (const a of activities) {
      if (a.sport !== seg.sport && !(seg.sport === "run" && (a.sport === "walk" || a.sport === "hike"))) continue;
      if (!couldContain(a, seg)) continue;
      out.push(...findEfforts(a, seg));
    }
  }
  return out;
}

/** Rank (1 = fastest) of an effort among all efforts on its segment up to and including its own date. */
export function historicalRank(e: Effort, efforts: Effort[]): number {
  return efforts.filter((x) => x.segmentId === e.segmentId && x.startTime <= e.startTime && x.time < e.time).length + 1;
}

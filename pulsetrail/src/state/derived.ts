/**
 * Expensive derived data (segment matching, best efforts, body metrics,
 * achievements), computed once per change of the underlying data and shared by
 * every component that asks for it.
 */
import { computeBodyDays, type BodyDay } from "../lib/body";
import { bestEfforts, BEST_EFFORT_DISTANCES, dayKey } from "../lib/metrics";
import { allEfforts, historicalRank, type Effort } from "../lib/segments";
import type { Activity, DailyHealth, Profile, Segment } from "../lib/types";
import { appData } from "./app";

export interface Achievement {
  kind: "best-effort" | "segment" | "longest" | "climb";
  label: string;
  rank: 1 | 2 | 3;
  time?: number;
  segmentId?: string;
}

export interface Derived {
  efforts: Effort[];
  effortsBySegment: Map<string, Effort[]>;
  effortsByActivity: Map<string, Effort[]>;
  bestById: Map<string, Map<number, number>>;
  body: BodyDay[];
  bodyByDate: Map<string, BodyDay>;
  today?: BodyDay;
  achievements(a: Activity): Achievement[];
}

let cache: { key: unknown[]; value: Derived } | undefined;

export function derive(activities: Activity[], segments: Segment[], daily: DailyHealth[], profile: Profile): Derived {
  const key = [activities, segments, daily, profile];
  if (cache && cache.key.every((k, i) => k === key[i])) return cache.value;

  const efforts = allEfforts(activities, segments);
  const effortsBySegment = new Map<string, Effort[]>();
  const effortsByActivity = new Map<string, Effort[]>();
  for (const e of efforts) {
    if (!effortsBySegment.has(e.segmentId)) effortsBySegment.set(e.segmentId, []);
    effortsBySegment.get(e.segmentId)!.push(e);
    if (!effortsByActivity.has(e.activityId)) effortsByActivity.set(e.activityId, []);
    effortsByActivity.get(e.activityId)!.push(e);
  }
  effortsBySegment.forEach((l) => l.sort((a, b) => a.time - b.time));

  const bestById = new Map<string, Map<number, number>>();
  for (const a of activities) if (a.sport === "run" && a.points.length) bestById.set(a.id, bestEfforts(a.points));

  const body = computeBodyDays(daily, activities, profile);
  const bodyByDate = new Map(body.map((b) => [b.date, b]));
  const achCache = new Map<string, Achievement[]>();

  const value: Derived = {
    efforts,
    effortsBySegment,
    effortsByActivity,
    bestById,
    body,
    bodyByDate,
    today: bodyByDate.get(dayKey(Date.now())),
    achievements(a) {
      if (achCache.has(a.id)) return achCache.get(a.id)!;
      const out: Achievement[] = [];
      const earlier = activities.filter((x) => x.id !== a.id && x.sport === a.sport && x.startTime <= a.startTime);

      const mine = bestById.get(a.id);
      if (mine) {
        for (const d of BEST_EFFORT_DISTANCES) {
          const t = mine.get(d.m);
          if (t === undefined) continue;
          const faster = earlier.filter((x) => (bestById.get(x.id)?.get(d.m) ?? Infinity) < t).length;
          if (faster < 3) out.push({ kind: "best-effort", label: d.label, rank: (faster + 1) as 1 | 2 | 3, time: t });
        }
      }
      const bestPerSeg = new Map<string, Effort>();
      for (const e of effortsByActivity.get(a.id) ?? []) {
        const cur = bestPerSeg.get(e.segmentId);
        if (!cur || e.time < cur.time) bestPerSeg.set(e.segmentId, e);
      }
      for (const e of bestPerSeg.values()) {
        const rank = historicalRank(e, effortsBySegment.get(e.segmentId) ?? []);
        if (rank <= 3) out.push({ kind: "segment", label: segments.find((s) => s.id === e.segmentId)?.name ?? "Segment", rank: rank as 1 | 2 | 3, time: e.time, segmentId: e.segmentId });
      }
      if (earlier.length >= 3) {
        if (a.distance > 0 && earlier.every((x) => x.distance < a.distance)) out.push({ kind: "longest", label: `Longest ${a.sport} yet`, rank: 1 });
        if (a.elevationGain > 20 && earlier.every((x) => x.elevationGain < a.elevationGain)) out.push({ kind: "climb", label: "Biggest climb yet", rank: 1 });
      }
      out.sort((x, y) => x.rank - y.rank);
      achCache.set(a.id, out);
      return out;
    },
  };
  cache = { key, value };
  return value;
}

export function useDerived(): Derived {
  const { activities, segments, daily, profile } = appData.use();
  return derive(activities, segments, daily, profile);
}

export const MEDAL: Record<1 | 2 | 3, { icon: string; label: string; color: string }> = {
  1: { icon: "🥇", label: "PR", color: "#d4a017" },
  2: { icon: "🥈", label: "2nd best", color: "#9ca3af" },
  3: { icon: "🥉", label: "3rd best", color: "#b87333" },
};

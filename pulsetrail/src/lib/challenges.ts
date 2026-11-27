/** Monthly challenges and the trophy case. All computed from the user's own data. */
import type { Activity, DailyHealth } from "./types";

export interface ChallengeDef {
  id: string;
  name: string;
  description: string;
  badge: string;
  target: number;
  unit: string;
  progress: (acts: Activity[], daily: DailyHealth[]) => number;
}

const km = (m: number) => m / 1000;

export const CHALLENGES: ChallengeDef[] = [
  { id: "run-50k", name: "50K Month", description: "Run 50 km this month.", badge: "run", target: 50, unit: "km",
    progress: (a) => km(a.filter((x) => x.sport === "run").reduce((s, x) => s + x.distance, 0)) },
  { id: "ride-200k", name: "200K Ride Month", description: "Ride 200 km this month.", badge: "ride", target: 200, unit: "km",
    progress: (a) => km(a.filter((x) => x.sport === "ride").reduce((s, x) => s + x.distance, 0)) },
  { id: "climb-1500", name: "Climb 1,500 m", description: "Gain 1,500 m of elevation in any sport.", badge: "mountain", target: 1500, unit: "m",
    progress: (a) => a.reduce((s, x) => s + x.elevationGain, 0) },
  { id: "hours-20", name: "20 Active Hours", description: "Log 20 hours of moving time.", badge: "timer", target: 20, unit: "h",
    progress: (a) => a.reduce((s, x) => s + x.movingTime, 0) / 3600 },
  { id: "days-15", name: "15 Active Days", description: "Be active on 15 different days.", badge: "calendar", target: 15, unit: "days",
    progress: (a) => new Set(a.map((x) => new Date(x.startTime).toDateString())).size },
  { id: "5k", name: "5K Finisher", description: "Complete a single run of at least 5 km.", badge: "flag", target: 1, unit: "run",
    progress: (a) => (a.some((x) => x.sport === "run" && x.distance >= 5000) ? 1 : 0) },
  { id: "half", name: "Half Marathon", description: "Complete a single run of at least 21.1 km.", badge: "trophy", target: 1, unit: "run",
    progress: (a) => (a.some((x) => x.sport === "run" && x.distance >= 21097) ? 1 : 0) },
  { id: "sleep-20", name: "Well Rested", description: "Sleep 7+ hours on 20 nights.", badge: "moon", target: 20, unit: "nights",
    progress: (_a, d) => d.filter((x) => (x.sleep?.minutesAsleep ?? 0) >= 420).length },
];

export const monthKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString([], { month: "long", year: "numeric" });
}

export interface ChallengeProgress {
  def: ChallengeDef;
  value: number;
  pct: number;
  done: boolean;
}

export function challengeProgress(month: string, activities: Activity[], daily: DailyHealth[]): ChallengeProgress[] {
  const acts = activities.filter((a) => monthKey(a.startTime) === month);
  const days = daily.filter((d) => d.date.startsWith(month));
  return CHALLENGES.map((def) => {
    const value = def.progress(acts, days);
    return { def, value, pct: Math.min(100, (value / def.target) * 100), done: value >= def.target };
  });
}

/** Every completed challenge in every month that has data, newest first. */
export function trophyCase(activities: Activity[], daily: DailyHealth[]) {
  const months = new Set([...activities.map((a) => monthKey(a.startTime)), ...daily.map((d) => d.date.slice(0, 7))]);
  return [...months]
    .sort()
    .reverse()
    .flatMap((m) => challengeProgress(m, activities, daily).filter((c) => c.done).map((c) => ({ month: m, ...c })));
}

/** Consecutive weeks (Mon–Sun) with at least one activity, ending this week or last. */
export function weekStreak(activities: Activity[], now = Date.now()): number {
  const weekOf = (t: number) => {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getTime();
  };
  const weeks = new Set(activities.map((a) => weekOf(a.startTime)));
  let w = weekOf(now);
  const prevWeek = (t: number) => {
    const d = new Date(t);
    d.setDate(d.getDate() - 7); // calendar arithmetic, safe across DST changes
    return d.getTime();
  };
  if (!weeks.has(w)) w = prevWeek(w); // the current week isn't over yet
  let n = 0;
  while (weeks.has(w)) {
    n++;
    w = prevWeek(w);
  }
  return n;
}


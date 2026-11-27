/**
 * Periodised running plan generator with daily recovery-based adaptation.
 *
 * Structure follows common coaching practice: base → build → peak → taper,
 * ≤ 10 % weekly volume increases, a cut-back week every 4th week, one long run
 * (~25–30 % of weekly volume), and quality sessions (threshold, intervals,
 * marathon pace) that scale with phase and goal distance. Paces come from VDOT.
 */
import { dayKey } from "./metrics";
import { paceZones, predictTime, RACES, type RaceKey } from "./performance";
import type { Activity } from "./types";
import type { Zone3 } from "./body";

export type WorkoutType = "easy" | "long" | "tempo" | "intervals" | "marathon" | "recovery" | "race" | "rest";

export interface Workout {
  date: string; // yyyy-mm-dd
  week: number; // 1-based
  phase: Phase;
  type: WorkoutType;
  title: string;
  distanceKm: number;
  detail: string;
  /** seconds per km [slow, fast] for the main set */
  pace?: [number, number];
  key: boolean;
}

export type Phase = "Base" | "Build" | "Peak" | "Taper";

export interface PlanGoal {
  race: RaceKey;
  raceDate: string; // yyyy-mm-dd
  daysPerWeek: 3 | 4 | 5 | 6;
  /** Average weekly km over the last 4 weeks (starting volume). */
  currentWeeklyKm: number;
  vdot: number;
  createdAt: number;
}

export interface Plan {
  goal: PlanGoal;
  workouts: Workout[];
  weeks: { week: number; phase: Phase; km: number; start: string }[];
  predicted: number; // s
}

const PEAK_KM: Record<RaceKey, number> = { "5k": 40, "10k": 50, half: 60, marathon: 75 };
const MIN_KM: Record<RaceKey, number> = { "5k": 15, "10k": 20, half: 25, marathon: 30 };
const TAPER_WEEKS: Record<RaceKey, number> = { "5k": 1, "10k": 1, half: 2, marathon: 3 };

/** Day-of-week (0 = Mon) slots per frequency: [quality1, quality2 | -1, long, ...easy]. */
const SLOTS: Record<PlanGoal["daysPerWeek"], { q1: number; q2: number; long: number; easy: number[] }> = {
  3: { q1: 1, q2: -1, long: 5, easy: [3] },
  4: { q1: 1, q2: 3, long: 5, easy: [6] },
  5: { q1: 1, q2: 3, long: 5, easy: [0, 6] },
  6: { q1: 1, q2: 3, long: 5, easy: [0, 2, 6] },
};

const fmtPace = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const paceText = (p: [number, number]) => `${fmtPace(p[1])}–${fmtPace(p[0])} /km`;
const round1 = (x: number) => Math.round(x * 2) / 2;

function mondayOf(d: Date) {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

export function generatePlan(goal: PlanGoal, today = new Date()): Plan {
  const race = RACES.find((r) => r.key === goal.race)!;
  const raceDay = new Date(`${goal.raceDate}T12:00`);
  const start = mondayOf(today);
  const nWeeks = Math.max(4, Math.min(24, Math.ceil((raceDay.getTime() - start.getTime() + 864e5) / (7 * 864e5))));
  const taper = TAPER_WEEKS[goal.race];
  const peakW = Math.max(1, Math.round((nWeeks - taper) * 0.2));
  const buildW = Math.max(1, Math.round((nWeeks - taper) * 0.4));
  const baseW = Math.max(1, nWeeks - taper - peakW - buildW);
  const phaseOf = (w: number): Phase => (w <= baseW ? "Base" : w <= baseW + buildW ? "Build" : w <= baseW + buildW + peakW ? "Peak" : "Taper");

  // Weekly volume: ramp ≤ 10 %/week towards the peak, cut back every 4th week, then taper.
  const startKm = Math.max(MIN_KM[goal.race], goal.currentWeeklyKm);
  const peakKm = Math.max(startKm, Math.min(PEAK_KM[goal.race], startKm * 1.8));
  const weeks: Plan["weeks"] = [];
  let km = startKm;
  for (let w = 1; w <= nWeeks; w++) {
    const phase = phaseOf(w);
    let vol: number;
    if (phase === "Taper") {
      const tw = w - (nWeeks - taper); // 1..taper
      vol = peakKm * (tw === taper ? 0.45 : tw === taper - 1 ? 0.65 : 0.8);
    } else {
      if (w > 1) km = Math.min(peakKm, km * 1.1);
      vol = w % 4 === 0 ? km * 0.8 : km;
    }
    const ws = new Date(start);
    ws.setDate(start.getDate() + (w - 1) * 7);
    weeks.push({ week: w, phase, km: Math.round(vol), start: dayKey(ws.getTime()) });
  }

  const z = Object.fromEntries(paceZones(goal.vdot).map((p) => [p.key, p.range])) as Record<"E" | "M" | "T" | "I" | "R", [number, number]>;
  const slots = SLOTS[goal.daysPerWeek];
  const workouts: Workout[] = [];
  const raceKey = goal.raceDate;

  for (const wk of weeks) {
    const ws = new Date(`${wk.start}T12:00`);
    const longKm = round1(Math.min(wk.km * (goal.race === "marathon" ? 0.32 : 0.28), goal.race === "marathon" ? 32 : goal.race === "half" ? 20 : 16));
    const qKm = round1(Math.max(6, wk.km * 0.18));
    const nEasy = slots.easy.length;
    const easyKm = round1(Math.max(3, (wk.km - longKm - qKm * (slots.q2 >= 0 ? 2 : 1)) / Math.max(1, nEasy)));
    const at = (dow: number) => {
      const d = new Date(ws);
      d.setDate(ws.getDate() + dow);
      return dayKey(d.getTime());
    };
    const push = (dow: number, w: Omit<Workout, "date" | "week" | "phase">) => {
      const date = at(dow);
      if (date > raceKey || date < dayKey(today.getTime())) return; // nothing before the plan starts
      workouts.push({ ...w, date, week: wk.week, phase: wk.phase });
    };

    const quality = (n: 1 | 2): Omit<Workout, "date" | "week" | "phase"> => {
      const p = wk.phase;
      if (p === "Base") {
        return n === 1
          ? { type: "easy", title: "Easy + strides", distanceKm: qKm, pace: z.E, key: false, detail: `${qKm} km easy at ${paceText(z.E)}, then 6 × 20 s relaxed strides.` }
          : { type: "tempo", title: "Steady threshold", distanceKm: qKm, pace: z.T, key: true, detail: `2 km warm-up, 3 × 6 min at threshold ${paceText(z.T)} with 2 min jog, cool down.` };
      }
      if (p === "Build") {
        if (n === 1) {
          const reps = goal.race === "5k" || goal.race === "10k" ? "5 × 1 km" : "4 × 1.6 km";
          return { type: "intervals", title: `Intervals ${reps}`, distanceKm: qKm, pace: z.I, key: true, detail: `2 km warm-up, ${reps} at ${paceText(z.I)} with 3 min jog recoveries, cool down.` };
        }
        return goal.race === "half" || goal.race === "marathon"
          ? { type: "marathon", title: "Marathon-pace run", distanceKm: qKm, pace: z.M, key: true, detail: `2 km easy, ${Math.max(5, Math.round(qKm - 3))} km at ${paceText(z.M)}, 1 km easy.` }
          : { type: "tempo", title: "Tempo run", distanceKm: qKm, pace: z.T, key: true, detail: `2 km warm-up, 20 min continuous at ${paceText(z.T)}, cool down.` };
      }
      if (p === "Peak") {
        return n === 1
          ? { type: "intervals", title: "Race-sharpening reps", distanceKm: qKm, pace: goal.race === "5k" ? z.R : z.I, key: true, detail: goal.race === "5k" ? `2 km warm-up, 8 × 400 m at ${paceText(z.R)} with 400 m jog, cool down.` : `2 km warm-up, 6 × 800 m at ${paceText(z.I)} with 2 min jog, cool down.` }
          : { type: "tempo", title: "Cruise intervals", distanceKm: qKm, pace: z.T, key: true, detail: `2 km warm-up, 4 × 2 km at ${paceText(z.T)} with 1 min rest, cool down.` };
      }
      return n === 1
        ? { type: "tempo", title: "Short sharpener", distanceKm: round1(qKm * 0.7), pace: z.T, key: true, detail: `2 km warm-up, 3 × 1 km at ${paceText(z.T)}, cool down. Stay relaxed.` }
        : { type: "easy", title: "Easy run", distanceKm: round1(qKm * 0.6), pace: z.E, key: false, detail: `Easy at ${paceText(z.E)}. Legs should feel fresh.` };
    };

    push(slots.q1, quality(1));
    if (slots.q2 >= 0) push(slots.q2, quality(2));
    push(slots.long, wk.phase === "Peak" && (goal.race === "half" || goal.race === "marathon")
      ? { type: "long", title: "Long run with fast finish", distanceKm: longKm, pace: z.E, key: true, detail: `${longKm} km: easy at ${paceText(z.E)}, last ${goal.race === "marathon" ? 6 : 4} km at marathon pace ${paceText(z.M)}.` }
      : { type: "long", title: "Long run", distanceKm: longKm, pace: z.E, key: true, detail: `${longKm} km steady at easy pace ${paceText(z.E)}. Fuel and hydrate as you would on race day.` });
    for (const d of slots.easy) push(d, { type: "easy", title: "Easy run", distanceKm: easyKm, pace: z.E, key: false, detail: `${easyKm} km conversational at ${paceText(z.E)}.` });
  }

  // Race day replaces whatever was planned.
  const predicted = predictTime(goal.vdot, race.m);
  const filtered = workouts.filter((w) => w.date !== raceKey);
  filtered.push({ date: raceKey, week: nWeeks, phase: "Taper", type: "race", title: `Race day: ${race.label}`, distanceKm: Math.round(race.m / 100) / 10, key: true, detail: `Predicted finish ${fmtTime(predicted)} (${fmtPace(predicted / (race.m / 1000))} /km). Start controlled and negative-split.` });
  filtered.sort((a, b) => a.date.localeCompare(b.date));
  return { goal, workouts: filtered, weeks, predicted };
}

export function fmtTime(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = Math.round(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${m}:${String(ss).padStart(2, "0")}`;
}

export type WorkoutStatus = "done" | "partial" | "missed" | "today" | "upcoming";

/** A planned run counts as done when a run that day covers ≥ 70 % of the target (≥ 40 % = partial). */
export function workoutStatus(w: Workout, activities: Activity[], today = dayKey(Date.now())): { status: WorkoutStatus; activity?: Activity } {
  const runs = activities.filter((a) => (a.sport === "run" || a.sport === "walk") && dayKey(a.startTime) === w.date);
  const km = runs.reduce((s, a) => s + a.distance, 0) / 1000;
  const activity = runs.sort((a, b) => b.distance - a.distance)[0];
  if (w.type === "rest") return { status: w.date < today ? "done" : w.date === today ? "today" : "upcoming" };
  if (km >= w.distanceKm * 0.7) return { status: "done", activity };
  if (km >= w.distanceKm * 0.4) return { status: "partial", activity };
  if (w.date < today) return { status: "missed" };
  return { status: w.date === today ? "today" : "upcoming" };
}

/** Adjust today's session to how recovered you are. */
export function adaptWorkout(w: Workout, zone: Zone3 | undefined, easyPace?: [number, number]): { workout: Workout; note?: string } {
  if (!zone || w.type === "race" || w.type === "rest") return { workout: w };
  if (zone === "red" && w.key) {
    return {
      workout: { ...w, type: "recovery", title: "Recovery run (adjusted)", distanceKm: Math.max(3, Math.round(w.distanceKm * 0.5)), pace: easyPace, key: false, detail: `Keep it very easy and short${easyPace ? ` (${paceText(easyPace)} or slower)` : ""}, or take a rest day.` },
      note: `Your recovery is in the red, so today's ${w.title.toLowerCase()} becomes an easy recovery run. Move the key session to your next green or yellow day.`,
    };
  }
  if (zone === "yellow" && (w.type === "intervals" || w.type === "tempo")) {
    return { workout: { ...w, distanceKm: Math.max(3, Math.round(w.distanceKm * 0.8)), detail: `${w.detail} Do about 20 % less of the main set today.` }, note: "Recovery is yellow: the session stays, with roughly 20 % less work in the main set." };
  }
  if (zone === "green" && w.type === "easy") return { workout: w, note: "You're well recovered. Add strides at the end if you feel good." };
  return { workout: w };
}

/** Average weekly running km over the last 4 full weeks. */
export function recentWeeklyKm(activities: Activity[], now = Date.now()): number {
  const since = now - 28 * 864e5;
  return Math.round(activities.filter((a) => a.sport === "run" && a.startTime >= since).reduce((s, a) => s + a.distance, 0) / 1000 / 4);
}

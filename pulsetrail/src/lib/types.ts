export type Sport = "run" | "ride" | "walk" | "hike" | "workout";

export const SPORTS: Record<Sport, { label: string; icon: string; usesPace: boolean }> = {
  run: { label: "Run", icon: "🏃", usesPace: true },
  ride: { label: "Ride", icon: "🚴", usesPace: false },
  walk: { label: "Walk", icon: "🚶", usesPace: true },
  hike: { label: "Hike", icon: "🥾", usesPace: true },
  workout: { label: "Workout", icon: "🏋️", usesPace: false },
};

/** One recorded sample. `t` is epoch ms. Any sensor channel may be absent. */
export interface TrackPoint {
  t: number;
  lat?: number;
  lon?: number;
  ele?: number;
  hr?: number;
  /** Cumulative distance in metres at this sample (filled by recorder / importer). */
  dist?: number;
  paused?: boolean;
}

export interface Activity {
  id: string;
  name: string;
  sport: Sport;
  startTime: number;
  /** Seconds the clock was running (excludes pauses). */
  movingTime: number;
  elapsedTime: number;
  distance: number; // metres
  elevationGain: number; // metres
  avgHr?: number;
  maxHr?: number;
  calories?: number;
  /** Training load (Banister TRIMP). */
  load?: number;
  points: TrackPoint[];
  source: "recorded" | "google-health" | "demo";
  notes?: string;
  kudos?: number;
  gearId?: string;
  /** Perceived exertion 1–10 (used for load when there's no heart rate). */
  rpe?: number;
  routeId?: string;
}

export interface DailyHealth {
  /** yyyy-mm-dd, local */
  date: string;
  steps?: number;
  distance?: number;
  activeMinutes?: number;
  calories?: number;
  restingHr?: number;
  hrv?: number; // RMSSD ms
  spo2?: number; // %
  skinTempDelta?: number; // °C vs baseline
  respiratoryRate?: number;
  sleep?: SleepSummary;
  source: "google-health" | "demo" | "computed";
}

export interface SleepSummary {
  start: number;
  end: number;
  minutesAsleep: number;
  stages: { deep: number; light: number; rem: number; awake: number }; // minutes
}

export interface Profile {
  name: string;
  birthYear: number;
  sex: "male" | "female" | "other";
  weightKg: number;
  maxHr: number;
  restingHr: number;
  units: "metric" | "imperial";
  weeklyGoalKm: number;
  dailyStepGoal: number;
  /** Baseline nightly sleep need in hours before strain and debt adjustments. */
  sleepBaselineH: number;
  /** Usual wake-up time "HH:MM", used by the sleep planner. */
  wakeTime: string;
  /** Journal behaviours the user wants to log (ids from JOURNAL_BEHAVIOURS). */
  journalBehaviours: string[];
}

export interface Gear {
  id: string;
  name: string;
  kind: "shoes" | "bike" | "other";
  /** Sports this gear is the default for. */
  defaultFor: Sport[];
  /** Distance at which to suggest retiring it (km). */
  retireKm: number;
  retired: boolean;
  /** Distance logged before it was added to PulseTrail (km). */
  startKm: number;
}

export interface LatLon {
  lat: number;
  lon: number;
  ele?: number;
}

export interface Segment {
  id: string;
  name: string;
  sport: Sport;
  points: LatLon[];
  distance: number; // m
  elevationGain: number; // m
  avgGrade: number; // %
  createdAt: number;
}

export interface Route {
  id: string;
  name: string;
  sport: Sport;
  points: LatLon[];
  distance: number; // m
  createdAt: number;
}

export interface JournalEntry {
  /** The day the behaviours happened (yyyy-mm-dd). Effects show in the next morning's recovery. */
  date: string;
  answers: Record<string, boolean>;
}

export const JOURNAL_BEHAVIOURS: { id: string; label: string; question: string }[] = [
  { id: "alcohol", label: "Alcohol", question: "Did you drink alcohol?" },
  { id: "late-caffeine", label: "Late caffeine", question: "Caffeine after 2 pm?" },
  { id: "late-meal", label: "Late meal", question: "Eat within 2 hours of bed?" },
  { id: "screen-in-bed", label: "Screen in bed", question: "Use a phone or screen in bed?" },
  { id: "meditation", label: "Meditation", question: "Meditate or do breathwork?" },
  { id: "mobility", label: "Stretching", question: "Stretch or do mobility work?" },
  { id: "hydrated", label: "Hydrated", question: "Drink 2+ litres of water?" },
  { id: "sauna", label: "Sauna", question: "Use a sauna or hot bath?" },
  { id: "stressful-day", label: "Stressful day", question: "Was today mentally stressful?" },
  { id: "travel", label: "Travel", question: "Travel today?" },
  { id: "sick", label: "Feeling ill", question: "Feeling sick or run-down?" },
  { id: "reading", label: "Read before bed", question: "Read a book before sleep?" },
];

export const DEFAULT_PROFILE: Profile = {
  name: "Athlete",
  birthYear: 1995,
  sex: "other",
  weightKg: 70,
  maxHr: 190,
  restingHr: 58,
  units: "metric",
  weeklyGoalKm: 30,
  dailyStepGoal: 10000,
  sleepBaselineH: 7.75,
  wakeTime: "06:45",
  journalBehaviours: ["alcohol", "late-caffeine", "late-meal", "screen-in-bed", "meditation", "mobility", "hydrated", "stressful-day"],
};

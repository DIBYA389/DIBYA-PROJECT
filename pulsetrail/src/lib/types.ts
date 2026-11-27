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
}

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
};

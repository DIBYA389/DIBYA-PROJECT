/**
 * Google Health API configuration (successor to the retired Fitbit Web API).
 *
 * Defaults come from build-time env vars; every value can be changed at runtime
 * from Connect → Advanced, and is saved in this browser. That lets you point
 * PulseTrail at your own OAuth client and fix any endpoint or data-type name
 * without rebuilding.
 *
 * ⚠️ VERIFY the defaults against https://developers.google.com/health before
 * production: they were written from Google's migration notes, and the API is
 * still evolving (Google lists new data types and webhook changes for 2026).
 */
const env = import.meta.env;
const STORAGE_KEY = "pulsetrail.google-health";

export const DEFAULT_TYPES = {
  heartRate: "heart-rate",
  steps: "steps",
  distance: "distance",
  calories: "total-calories",
  activeMinutes: "active-zone-minutes",
  restingHr: "daily-resting-heart-rate",
  hrv: "daily-heart-rate-variability",
  spo2: "daily-oxygen-saturation",
  respiratoryRate: "daily-respiratory-rate",
  skinTemp: "daily-skin-temperature",
  sleep: "sleep",
  exercise: "exercise",
} as const;

export type GhMetric = keyof typeof DEFAULT_TYPES;

export const METRIC_LABEL: Record<GhMetric, string> = {
  heartRate: "Heart rate",
  steps: "Steps",
  distance: "Distance",
  calories: "Calories",
  activeMinutes: "Active zone minutes",
  restingHr: "Resting heart rate",
  hrv: "Heart-rate variability",
  spo2: "Blood oxygen (SpO₂)",
  respiratoryRate: "Breathing rate",
  skinTemp: "Skin temperature",
  sleep: "Sleep & stages",
  exercise: "Workouts",
};

export const DEFAULT_SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
];

export interface GhConfig {
  clientId: string;
  baseUrl: string;
  scopes: string[];
  types: Record<GhMetric, string>;
  /** Which metrics to sync. */
  enabled: Record<GhMetric, boolean>;
  /** Minutes between background syncs while the app is open (0 = off). */
  autoSyncMin: number;
  /** Days of history pulled on the first sync. */
  historyDays: number;
}

export function defaultConfig(): GhConfig {
  return {
    clientId: env.VITE_GOOGLE_CLIENT_ID ?? "",
    baseUrl: env.VITE_GOOGLE_HEALTH_BASE_URL ?? "https://health.googleapis.com/v4",
    scopes: (env.VITE_GOOGLE_HEALTH_SCOPES?.split(/\s+/).filter(Boolean)) ?? DEFAULT_SCOPES,
    types: { ...DEFAULT_TYPES },
    enabled: Object.fromEntries(Object.keys(DEFAULT_TYPES).map((k) => [k, true])) as Record<GhMetric, boolean>,
    autoSyncMin: 15,
    historyDays: 30,
  };
}

let cached: GhConfig | undefined;

export function ghConfig(): GhConfig {
  if (cached) return cached;
  const base = defaultConfig();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<GhConfig> | null;
    cached = saved
      ? { ...base, ...saved, types: { ...base.types, ...saved.types }, enabled: { ...base.enabled, ...saved.enabled }, clientId: saved.clientId || base.clientId }
      : base;
  } catch {
    cached = base; // storage blocked: use defaults for this session
  }
  return cached;
}

export function saveGhConfig(patch: Partial<GhConfig>): GhConfig {
  cached = { ...ghConfig(), ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
  } catch {
    /* kept in memory only */
  }
  return cached;
}

export function resetGhConfig(): GhConfig {
  cached = undefined;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  return ghConfig();
}

/** A Google OAuth web client ID looks like 1234-abc.apps.googleusercontent.com */
export const isValidClientId = (id: string) => /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(id.trim());

/** Path for listing data points of a type for the signed-in user. */
export const dataPointsPath = (type: string) => `/users/me/dataTypes/${encodeURIComponent(type)}/dataPoints`;

/**
 * Query params restricting a list call to [start, end). Google APIs use AIP-160
 * `filter` expressions; adjust here if the reference differs.
 */
export function timeRangeParams(start: Date, end: Date): Record<string, string> {
  return {
    filter: `interval.start_time >= "${start.toISOString()}" AND interval.start_time < "${end.toISOString()}"`,
    pageSize: "1000",
  };
}

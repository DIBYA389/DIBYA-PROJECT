/**
 * Google Health API configuration (successor to the retired Fitbit Web API).
 *
 * ⚠️  VERIFY BEFORE PRODUCTION. These identifiers were written against Google's
 * migration docs at build time but the API is still evolving (Google lists new
 * data types and webhook changes on its 2026 roadmap). Every value below can be
 * overridden with env vars or by editing this one file — nothing else in the app
 * hard-codes Google paths. Reference: https://developers.google.com/health
 */
const env = import.meta.env;

export const GOOGLE_CLIENT_ID: string = env.VITE_GOOGLE_CLIENT_ID ?? "";

export const GH_BASE_URL: string = env.VITE_GOOGLE_HEALTH_BASE_URL ?? "https://health.googleapis.com/v4";

/** All Google Health scopes are classed as *Restricted* → your OAuth app needs Google's security review for public launch. */
export const GH_SCOPES: string[] = (
  env.VITE_GOOGLE_HEALTH_SCOPES ??
  [
    "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
    "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
    "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
  ].join(" ")
).split(/\s+/).filter(Boolean);

/** Logical metric → Google Health data-type id used in the REST path. */
export const GH_TYPES = {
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

export type GhMetric = keyof typeof GH_TYPES;

/** Path for listing data points of a type for the signed-in user. */
export const dataPointsPath = (type: string) => `/users/me/dataTypes/${encodeURIComponent(type)}/dataPoints`;

/**
 * Query params restricting a list call to [start, end). Google APIs use AIP-160
 * `filter` expressions; adjust the field name here if the reference differs.
 */
export function timeRangeParams(start: Date, end: Date): Record<string, string> {
  return {
    filter: `interval.start_time >= "${start.toISOString()}" AND interval.start_time < "${end.toISOString()}"`,
    pageSize: "1000",
  };
}

import type { TrackPoint } from "./types";

const R = 6371008.8; // mean Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export const hasFix = (p: TrackPoint): p is TrackPoint & { lat: number; lon: number } =>
  typeof p.lat === "number" && typeof p.lon === "number";

/**
 * Fill cumulative `dist` on every point, skipping paused segments.
 * GPS jumps implying > maxSpeed m/s are treated as noise and ignored.
 */
export function withCumulativeDistance(points: TrackPoint[], maxSpeed = 40): TrackPoint[] {
  let total = 0;
  let prev: (TrackPoint & { lat: number; lon: number }) | undefined;
  return points.map((p) => {
    if (hasFix(p)) {
      if (prev && !p.paused) {
        const d = haversine(prev.lat, prev.lon, p.lat, p.lon);
        const dt = Math.max(0.001, (p.t - prev.t) / 1000);
        if (d / dt <= maxSpeed) total += d;
      }
      prev = p;
    }
    return { ...p, dist: total };
  });
}

/**
 * Elevation gain with a hysteresis threshold to suppress barometric/GPS jitter.
 */
export function elevationGain(points: TrackPoint[], threshold = 3): number {
  let gain = 0;
  let ref: number | undefined;
  for (const p of points) {
    if (typeof p.ele !== "number") continue;
    if (ref === undefined) {
      ref = p.ele;
      continue;
    }
    const diff = p.ele - ref;
    if (diff >= threshold) {
      gain += diff;
      ref = p.ele;
    } else if (diff <= -threshold) {
      ref = p.ele;
    }
  }
  return gain;
}

export function bounds(points: TrackPoint[]): [[number, number], [number, number]] | null {
  const fixes = points.filter(hasFix);
  if (!fixes.length) return null;
  let s = 90, w = 180, n = -90, e = -180;
  for (const p of fixes) {
    s = Math.min(s, p.lat); n = Math.max(n, p.lat);
    w = Math.min(w, p.lon); e = Math.max(e, p.lon);
  }
  return [[s, w], [n, e]];
}

/** Project a track into an SVG path inside a w×h box (for lightweight feed thumbnails). */
export function trackToSvgPath(points: TrackPoint[], w: number, h: number, pad = 6): string {
  const b = bounds(points);
  if (!b) return "";
  const [[s, west], [n, east]] = b;
  const midLat = rad((s + n) / 2);
  const spanX = Math.max(1e-9, (east - west) * Math.cos(midLat));
  const spanY = Math.max(1e-9, n - s);
  const scale = Math.min((w - 2 * pad) / spanX, (h - 2 * pad) / spanY);
  const ox = (w - spanX * scale) / 2;
  const oy = (h - spanY * scale) / 2;
  return points
    .filter(hasFix)
    .map((p, i) => {
      const x = ox + (p.lon - west) * Math.cos(midLat) * scale;
      const y = oy + (n - p.lat) * scale;
      return `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join("");
}

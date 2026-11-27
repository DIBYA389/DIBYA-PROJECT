/**
 * Live activity recorder. Samples once per second, fusing GPS (Geolocation API
 * or a simulated route) with the live heart-rate stream.
 */
import { haversine, polylineSampler } from "../lib/geo";
import { loopRoute } from "../lib/demo";
import { summarize } from "../lib/metrics";
import { timeOfDayName } from "../lib/format";
import { SPORTS, type Activity, type Sport, type TrackPoint } from "../lib/types";
import { setSimEffort } from "../devices/simulator";
import { appData } from "./app";
import { createStore } from "./createStore";
import { live } from "./live";
import { derive } from "./derived";
import { LiveSegmentTracker, type LiveSegment, type LiveSegmentResult } from "../lib/liveSegments";

export type RecStatus = "idle" | "recording" | "paused" | "finished";

interface RecState {
  status: RecStatus;
  sport: Sport;
  points: TrackPoint[];
  distance: number;
  movingTime: number;
  startedAt?: number;
  gps: "off" | "searching" | "good" | "weak" | "denied" | "simulated";
  accuracy?: number;
  autoPaused: boolean;
  lastSplitAt: number;
  splitTimes: number[];
  settings: { autoPause: boolean; voice: boolean; simulateGps: boolean };
  /** Planned route being followed, if any. */
  routeId?: string;
  /** Segment currently being ridden/run, with live comparison to the PR. */
  liveSeg?: LiveSegment;
  segResults: LiveSegmentResult[];
  upcomingSeg?: { name: string; meters: number };
}

export const rec = createStore<RecState>({
  status: "idle",
  sport: "run",
  points: [],
  distance: 0,
  movingTime: 0,
  gps: "off",
  autoPaused: false,
  lastSplitAt: 0,
  splitTimes: [],
  settings: { autoPause: true, voice: true, simulateGps: false },
  segResults: [],
});

let tracker: LiveSegmentTracker | undefined;
const fmt = (s: number) => `${Math.floor(s / 60)} minutes ${Math.round(s % 60)} seconds`;

let watchId: number | undefined;
let tickTimer: number | undefined;
let lastFix: GeolocationPosition | undefined;
let simAlong = 0;
let wakeLock: { release(): Promise<void> } | undefined;
let stillSince: number | undefined;

/** Simulated GPS follows the chosen route, or the demo's Lakeside Loop (so demo segments match). */
let simRoute: { at(d: number): { lat: number; lon: number; ele?: number } } = loopRoute(0);
const SIM_SPEED: Record<Sport, number> = { run: 3.1, ride: 7.5, walk: 1.4, hike: 1.2, workout: 0 };

function startGps() {
  const { simulateGps } = rec.get().settings;
  if (simulateGps) {
    rec.set({ gps: "simulated" });
    return;
  }
  if (!("geolocation" in navigator)) {
    rec.set({ gps: "denied" });
    return;
  }
  rec.set({ gps: "searching" });
  watchId = navigator.geolocation.watchPosition(
    (pos) => {
      lastFix = pos;
      rec.set({ gps: pos.coords.accuracy <= 25 ? "good" : "weak", accuracy: pos.coords.accuracy });
    },
    (err) => rec.set({ gps: err.code === err.PERMISSION_DENIED ? "denied" : "weak" }),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
  );
}

function stopGps() {
  if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
  watchId = undefined;
}

function currentPosition(): Pick<TrackPoint, "lat" | "lon" | "ele"> {
  const s = rec.get();
  if (s.gps === "simulated") {
    if (s.status === "recording" && !s.autoPaused) simAlong += SIM_SPEED[s.sport] * (0.92 + Math.random() * 0.16);
    return simRoute.at(simAlong);
  }
  // Drop fixes that are stale or too inaccurate to be useful for distance.
  if (!lastFix || Date.now() - lastFix.timestamp > 10_000 || lastFix.coords.accuracy > 50) return {};
  return { lat: lastFix.coords.latitude, lon: lastFix.coords.longitude, ele: lastFix.coords.altitude ?? undefined };
}

function speak(text: string) {
  if (!rec.get().settings.voice || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.05;
  speechSynthesis.speak(u);
}

function tick() {
  const s = rec.get();
  if (s.status !== "recording") return;
  const now = Date.now();
  const l = live.get();
  const hr = l.hr !== undefined && l.hrAt !== undefined && now - l.hrAt < 5000 ? l.hr : undefined;
  const pos = currentPosition();

  // Distance increment vs previous fix
  let inc = 0;
  const prev = [...s.points].reverse().find((p) => p.lat !== undefined);
  if (prev && pos.lat !== undefined && pos.lon !== undefined) {
    inc = haversine(prev.lat!, prev.lon!, pos.lat, pos.lon);
    if (inc / Math.max(1, (now - prev.t) / 1000) > 40) inc = 0; // GPS spike
  }

  // Auto-pause when stationary for 8 s (only meaningful with real/sim GPS and moving sports)
  let autoPaused = s.autoPaused;
  if (s.settings.autoPause && s.sport !== "workout" && pos.lat !== undefined) {
    const v = inc; // m over ~1 s
    if (v < 0.5) {
      stillSince ??= now;
      if (now - stillSince > 8000) autoPaused = true;
    } else {
      stillSince = undefined;
      autoPaused = false;
    }
  }

  const paused = autoPaused;
  const distance = s.distance + (paused ? 0 : inc);
  const movingTime = s.movingTime + (paused ? 0 : 1);
  const point: TrackPoint = { t: now, ...pos, hr, dist: distance, paused: paused || undefined };

  // Split announcements
  const splitM = appData.get().profile.units === "imperial" ? 1609.344 : 1000;
  let { lastSplitAt, splitTimes } = s;
  if (distance - lastSplitAt >= splitM) {
    const splitSec = movingTime - (splitTimes.reduce((a, b) => a + b, 0));
    splitTimes = [...splitTimes, splitSec];
    lastSplitAt += splitM;
    const unit = splitM === 1000 ? "kilometer" : "mile";
    speak(`${splitTimes.length} ${unit}${splitTimes.length > 1 ? "s" : ""}. Split ${Math.floor(splitSec / 60)} minutes ${Math.round(splitSec % 60)} seconds.${hr ? ` Heart rate ${hr}.` : ""}`);
  }
  // Live segments
  let { segResults } = s;
  let liveSeg = s.liveSeg, upcomingSeg = s.upcomingSeg;
  if (tracker && !paused) {
    const u = tracker.update(pos, movingTime);
    liveSeg = u.active;
    upcomingSeg = u.active ? undefined : u.upcoming;
    if (u.started) speak(`Segment start: ${u.started.name}.${u.started.prTime ? ` Your record is ${fmt(u.started.prTime)}.` : ""}`);
    if (u.finished) {
      segResults = [...segResults, u.finished];
      const f = u.finished;
      speak(`${f.name} complete in ${fmt(f.time)}. ${f.prTime === undefined ? "First effort recorded." : f.isPr ? `New personal record, ${Math.round(f.prTime - f.time)} seconds faster!` : `${Math.round(f.time - f.prTime)} seconds off your record.`}`);
    }
  }
  rec.set({ points: [...s.points, point], distance, movingTime, autoPaused, lastSplitAt, splitTimes, liveSeg, upcomingSeg, segResults });
}

export async function startRecording(sport: Sport) {
  simAlong = 0;
  stillSince = undefined;
  const route = appData.get().routes.find((r) => r.id === rec.get().routeId);
  simRoute = route && route.points.length > 1 ? polylineSampler(route.points) : loopRoute(0);
  // Live segments for this sport (foot sports share run segments), seeded with current PRs.
  const { activities, segments, daily, profile } = appData.get();
  const foot = (x: Sport) => x === "run" || x === "walk" || x === "hike";
  const segs = segments.filter((g) => g.sport === sport || (foot(g.sport) && foot(sport)));
  const prs = new Map<string, number>();
  derive(activities, segments, daily, profile).effortsBySegment.forEach((list, id) => list[0] && prs.set(id, list[0].time));
  tracker = segs.length ? new LiveSegmentTracker(segs, prs) : undefined;
  rec.set({ status: "recording", sport, points: [], distance: 0, movingTime: 0, startedAt: Date.now(), autoPaused: false, lastSplitAt: 0, splitTimes: [], liveSeg: undefined, upcomingSeg: undefined, segResults: [] });
  startGps();
  setSimEffort(sport === "walk" ? 0.4 : sport === "workout" ? 0.65 : 0.72);
  tickTimer = window.setInterval(tick, 1000);
  try {
    wakeLock = await (navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } }).wakeLock?.request("screen");
  } catch {
    /* optional */
  }
  speak(`${SPORTS[sport].label} started`);
}

export function pauseRecording() {
  rec.set({ status: "paused" });
  setSimEffort(0.25);
}

export function resumeRecording() {
  // Marker point so the manual-pause gap is attributed to a paused sample, not moving time.
  rec.set((s) => ({ status: "recording", autoPaused: false, points: [...s.points, { t: Date.now(), paused: true, dist: s.distance }] }));
  // Resuming from the save screen: the ticker and GPS watch were torn down by stopRecording().
  if (tickTimer === undefined) {
    startGps();
    tickTimer = window.setInterval(tick, 1000);
  }
  setSimEffort(0.72);
}

export function stopRecording() {
  if (tickTimer) window.clearInterval(tickTimer);
  tickTimer = undefined;
  stopGps();
  void wakeLock?.release().catch(() => undefined);
  wakeLock = undefined;
  setSimEffort(0.1);
  rec.set({ status: "finished" });
}

export async function saveRecording(name?: string, notes?: string, extra: Pick<Activity, "rpe" | "gearId"> = {}): Promise<Activity | undefined> {
  const s = rec.get();
  if (s.points.length < 2) {
    discardRecording();
    return undefined;
  }
  const profile = appData.get().profile;
  const sum = summarize(s.points, s.sport, profile);
  const a: Activity = {
    id: crypto.randomUUID(),
    name: name || `${timeOfDayName(s.startedAt ?? Date.now())} ${SPORTS[s.sport].label}`,
    sport: s.sport,
    startTime: s.startedAt ?? s.points[0].t,
    source: "recorded",
    notes,
    kudos: 0,
    routeId: s.routeId,
    ...extra,
    ...sum,
  };
  await appData.saveActivity(a);
  discardRecording();
  return a;
}

export function discardRecording() {
  stopRecording();
  rec.set({ status: "idle", points: [], distance: 0, movingTime: 0, gps: "off", splitTimes: [], lastSplitAt: 0, routeId: undefined, liveSeg: undefined, upcomingSeg: undefined, segResults: [] });
  tracker = undefined;
}

import type { Profile } from "./types";

type Units = Profile["units"];
const MI = 1609.344;

export function duration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${m}:${String(ss).padStart(2, "0")}`;
}

export function durationWords(sec: number): string {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

export function distance(m: number, u: Units, digits = 2): string {
  return u === "imperial" ? `${(m / MI).toFixed(digits)} mi` : `${(m / 1000).toFixed(digits)} km`;
}

export const distUnit = (u: Units) => (u === "imperial" ? "mi" : "km");
export const splitLength = (u: Units) => (u === "imperial" ? MI : 1000);

/** Pace from metres + seconds, as m:ss /km or /mi. */
export function pace(m: number, sec: number, u: Units): string {
  if (m < 1 || sec <= 0) return "–";
  const perUnit = sec / (m / splitLength(u));
  if (!Number.isFinite(perUnit) || perUnit > 60 * 60) return "–";
  return `${duration(perUnit)} /${distUnit(u)}`;
}

export function speed(m: number, sec: number, u: Units): string {
  if (sec <= 0) return "–";
  const v = (m / sec) * 3.6;
  return u === "imperial" ? `${(v / 1.609344).toFixed(1)} mph` : `${v.toFixed(1)} km/h`;
}

export function elevation(m: number, u: Units): string {
  return u === "imperial" ? `${Math.round(m * 3.28084)} ft` : `${Math.round(m)} m`;
}

export function relativeDay(t: number): string {
  const d = new Date(t);
  const today = new Date();
  const diff = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (diff === 0) return `Today at ${time}`;
  if (diff === 1) return `Yesterday at ${time}`;
  return `${d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} at ${time}`;
}

export function timeOfDayName(t: number): string {
  const h = new Date(t).getHours();
  return h < 5 ? "Night" : h < 12 ? "Morning" : h < 14 ? "Lunch" : h < 18 ? "Afternoon" : h < 22 ? "Evening" : "Night";
}

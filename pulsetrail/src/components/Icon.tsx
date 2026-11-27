/** PulseTrail line-icon set (24×24, stroke = currentColor). */
import type { Sport } from "../lib/types";

const P: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  pulse: "M3 12h4l2.5-6 4 12 2.5-6H21",
  heart: "M12 20s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 10c0 5.65-7 10-7 10z",
  record: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  compass: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  watch: "M9 3h6l1 4H8zM8 17l1 4h6l1-4M7 7h10a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1zM12 10v2.5l1.5 1",
  bluetooth: "M7 7l10 10-5 4V3l5 4L7 17",
  cloud: "M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 9.2 4.5 4.5 0 0 0 7 18z",
  sync: "M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16m0 4v-4h-4",
  run: "M13.5 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM7 21l3.5-6 3 2.5V22M9.5 11.5 12 8l3 2 3 1M12 8l-1.5 4.5 3.5 3",
  ride: "M5.5 18.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 18.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5.5 15 9 8h5l4.5 7M9 8l3 7h1.5M14 5h2.5",
  walk: "M13 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM10 21l2-6 2.5 2.5V21M12 15l-.5-6.5L9 10v3M11.5 8.5 15 11",
  hike: "M3 20l6-9 3.5 5 2.5-3 6 7zM9 11l1.5-2.5M16.5 6.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  workout: "M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  flame: "M12 22a7 7 0 0 0 7-7c0-4-3-6-4-9-1.5 2-2 3.5-2 5-1.5-1-2.5-2.5-2.5-4.5C7.5 9 5 12 5 15a7 7 0 0 0 7 7z",
  trophy: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3",
  route: "M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 15V9a3 3 0 0 1 3-3h1M18 9v6a3 3 0 0 1-3 3h-1",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  layers: "M12 3 2 8l10 5 10-5zM2 13l10 5 10-5M2 17.5l10 5 10-5",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  check: "M4 12.5 9 17.5 20 6.5",
  plus: "M12 5v14M5 12h14",
  x: "M6 6l12 12M18 6 6 18",
  chevron: "M9 6l6 6-6 6",
  back: "M15 6l-6 6 6 6",
  alert: "M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4",
  calendar: "M4 5h16v16H4zM4 10h16M9 3v4M15 3v4",
  timer: "M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 1.5M9.5 2.5h5",
  mountain: "M2 20 9 8l4 6 3-4 6 10z",
  droplet: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z",
  wind: "M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8",
  thermo: "M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z",
  steps: "M8 3c1.5 0 2.5 1.5 2.5 4S9.5 12 8 12s-2.5-2-2.5-5S6.5 3 8 3zM6 15h4l-.5 3a1.5 1.5 0 0 1-3 0zM16 8c1.5 0 2.5 1.5 2.5 4s-1 5-2.5 5-2.5-2-2.5-5 1-4 2.5-4zM14 20h4",
  shoe: "M3 17h18v-2.5c0-1-1-1.5-2-1.8l-5-1.2-2.5-3.5H8L6.5 10 3 9z",
  bike: "M5.5 18.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 18.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5.5 15 9 8h5l4.5 7",
  journal: "M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6M9 11h4",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
  thumb: "M7 11v9H4v-9zM7 11l4-8a2 2 0 0 1 2 2v4h5.5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.3 20H7",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  battery: "M3 8h15v8H3zM21 11v2M6 11v2",
};

export type IconName = keyof typeof P | string;

export function Icon({ name, size = 20, className, strokeWidth = 1.9, title }: { name: IconName; size?: number; className?: string; strokeWidth?: number; title?: string }) {
  const d = P[name] ?? P.pulse;
  const filled = name === "record";
  return (
    <svg className={`icon ${className ?? ""}`} width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden={title ? undefined : true} role={title ? "img" : undefined}>
      {title && <title>{title}</title>}
      <path d={d} />
    </svg>
  );
}

const SPORT_ICON: Record<Sport, IconName> = { run: "run", ride: "ride", walk: "walk", hike: "hike", workout: "workout" };
export const SPORT_COLOR: Record<Sport, string> = { run: "#ff5a1f", ride: "#3b82f6", walk: "#22c55e", hike: "#c08a4b", workout: "#a855f7" };

export function SportIcon({ sport, size = 18, chip }: { sport: Sport; size?: number; chip?: boolean }) {
  if (!chip) return <Icon name={SPORT_ICON[sport]} size={size} />;
  return (
    <span className="sport-chip" style={{ color: SPORT_COLOR[sport], background: `color-mix(in srgb, ${SPORT_COLOR[sport]} 16%, transparent)` }}>
      <Icon name={SPORT_ICON[sport]} size={size} />
    </span>
  );
}

/** Medal disc for 1st / 2nd / 3rd. */
export function Medal({ rank, size = 18, title }: { rank: 1 | 2 | 3; size?: number; title?: string }) {
  const c = rank === 1 ? ["#ffe27a", "#d4a017"] : rank === 2 ? ["#f1f5f9", "#94a3b8"] : ["#f3c19b", "#b87333"];
  const id = `m${rank}`;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" role="img" aria-label={title ?? (rank === 1 ? "Personal record" : rank === 2 ? "2nd best" : "3rd best")} style={{ flex: "none" }}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={c[0]} /><stop offset="1" stopColor={c[1]} /></linearGradient></defs>
      <circle cx="10" cy="10" r="9" fill={`url(#${id})`} />
      <circle cx="10" cy="10" r="6.5" fill="none" stroke="rgba(0,0,0,.18)" strokeWidth="1" />
      <text x="10" y="13.6" textAnchor="middle" fontSize="10" fontWeight="800" fill="rgba(0,0,0,.62)" fontFamily="inherit">{rank}</text>
    </svg>
  );
}

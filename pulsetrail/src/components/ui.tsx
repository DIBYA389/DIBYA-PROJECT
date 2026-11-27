import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import * as f from "../lib/format";
import { trackToSvgPath } from "../lib/geo";
import { hrZones, zoneOf, type Zone } from "../lib/metrics";
import { SPORTS, type Activity, type Profile } from "../lib/types";
import { appData } from "../state/app";
import { live } from "../state/live";

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function Stat({ k, v, size }: { k: ReactNode; v: ReactNode; size?: "lg" | "xl" }) {
  return (
    <div className={`stat ${size ?? ""}`}>
      <div className="k">{k}</div>
      <div className="v">{v}</div>
    </div>
  );
}

export function Ring({ value, max, size = 120, stroke = 12, color = "var(--accent)", children }: { value: number; max: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, max ? value / max : 0));
  return (
    <div style={{ position: "relative", width: size, height: size, flex: "none" }}>
      <svg width={size} height={size} role="img" aria-label={`${Math.round(frac * 100)}%`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={`${c * frac} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: "stroke-dasharray .6s" }} />
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  );
}

export function useZones(): Zone[] {
  const p = appData.use((s) => s.profile);
  return hrZones(p.maxHr, p.restingHr);
}

export function ZoneBar({ seconds, zones }: { seconds: number[]; zones: Zone[] }) {
  const total = seconds.reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="zonebar" aria-label="Time in heart-rate zones">
      {zones.map((z) => (
        <div key={z.index} title={`Z${z.index} ${z.name}: ${f.durationWords(seconds[z.index])}`} style={{ width: `${(seconds[z.index] / total) * 100}%`, background: z.color }} />
      ))}
    </div>
  );
}

/** Live HR value if fresh (<10 s), else undefined. */
export function useLiveHr() {
  const now = useNow(1000);
  const l = live.use();
  const fresh = l.hr !== undefined && l.hrAt !== undefined && now - l.hrAt < (l.hrSource === "google" ? 5 * 60_000 : 10_000);
  return { ...l, fresh, hrNow: fresh ? l.hr : undefined };
}

export function LiveHrPill() {
  const { hrNow, hrSource } = useLiveHr();
  const zones = useZones();
  if (hrNow === undefined) return null;
  const z = zoneOf(hrNow, zones);
  return (
    <Link to="/health" className="pill on" title={`Live from ${hrSource}`}>
      <span className="beat" style={{ color: z ? zones[z - 1].color : undefined }}>♥</span>
      <span className="num">{hrNow}</span> bpm
    </Link>
  );
}

export function TrackThumb({ a, h = 220 }: { a: Activity; h?: number }) {
  const w = 600;
  const d = trackToSvgPath(a.points, w, h, 24);
  if (!d) {
    return (
      <div className="thumb" style={{ height: h, display: "grid", placeItems: "center", fontSize: 56 }} aria-hidden>
        {SPORTS[a.sport].icon}
      </div>
    );
  }
  return (
    <svg className="thumb" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMidYMid meet" style={{ height: h }} aria-label="Route map">
      <path d={d} fill="none" stroke="#fff" strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function primaryStats(a: Activity, u: Profile["units"]) {
  const usesPace = SPORTS[a.sport].usesPace;
  const out: [string, string][] = [];
  if (a.distance > 0) out.push(["Distance", f.distance(a.distance, u)]);
  if (a.distance > 0) out.push(usesPace ? ["Pace", f.pace(a.distance, a.movingTime, u)] : ["Speed", f.speed(a.distance, a.movingTime, u)]);
  out.push(["Time", f.durationWords(a.movingTime)]);
  if (a.avgHr) out.push(["Avg HR", `${a.avgHr} bpm`]);
  else if (a.elevationGain > 0) out.push(["Elev Gain", f.elevation(a.elevationGain, u)]);
  return out;
}

/** Two-step button: first tap arms it, second tap within 4 s runs the action. */
export function ConfirmButton({ label, confirmLabel = "Tap again to confirm", onConfirm, className = "btn danger" }: { label: string; confirmLabel?: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button className={className} onClick={() => (armed ? (setArmed(false), onConfirm()) : setArmed(true))}>
      {armed ? confirmLabel : label}
    </button>
  );
}

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="card">
      <div className="card-head"><h3>{title}</h3>{right}</div>
      {children}
    </section>
  );
}

/** Large score dial: 270° arc with the value in the middle and a caption underneath. */
export function Dial({ value, max, label, display, color, sub, size = 150 }: { value: number | undefined; max: number; label: string; display?: ReactNode; color: string; sub?: ReactNode; size?: number }) {
  const stroke = Math.round(size * 0.085);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const arc = c * 0.75;
  const frac = value === undefined ? 0 : Math.max(0, Math.min(1, value / max));
  return (
    <figure className="dial" style={{ width: size }}>
      <div style={{ position: "relative", width: size, height: size }}>
        <svg width={size} height={size} role="img" aria-label={`${label} ${value === undefined ? "no data" : display ?? value}`}>
          <g transform={`rotate(135 ${size / 2} ${size / 2})`}>
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${arc} ${c}`} />
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${arc * frac} ${c}`} style={{ transition: "stroke-dasharray .8s ease" }} />
          </g>
        </svg>
        <div className="ring-label">
          <div>
            <div className="dial-value" style={{ fontSize: size * 0.24 }}>{value === undefined ? "–" : display ?? value}</div>
          </div>
        </div>
      </div>
      <figcaption>
        <div className="dial-label" style={{ color }}>{label}</div>
        {sub && <div className="tiny muted">{sub}</div>}
      </figcaption>
    </figure>
  );
}

/** Up/down change vs a reference, coloured by whether higher is better. */
export function Delta({ now, base, higherIsBetter = true, unit = "", digits = 0 }: { now?: number; base?: number; higherIsBetter?: boolean; unit?: string; digits?: number }) {
  if (now === undefined || base === undefined) return <span className="tiny muted">–</span>;
  const d = now - base;
  if (Math.abs(d) < Math.pow(10, -digits) / 2) return <span className="tiny muted">= baseline</span>;
  const good = higherIsBetter ? d > 0 : d < 0;
  return (
    <span className="tiny" style={{ color: good ? "var(--good)" : "var(--bad)", fontWeight: 600 }}>
      {d > 0 ? "▲" : "▼"} {Math.abs(d).toFixed(digits)}{unit}
    </span>
  );
}

export function Tabs({ items }: { items: { to: string; label: string; end?: boolean }[] }) {
  return (
    <nav className="tabs" aria-label="Sections">
      {items.map((t) => (
        <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => (isActive ? "on" : "")}>{t.label}</NavLink>
      ))}
    </nav>
  );
}

export function MedalBadge({ rank, title }: { rank: 1 | 2 | 3; title?: string }) {
  const icon = rank === 1 ? "🥇" : rank === 2 ? "🥈" : "🥉";
  return <span title={title ?? (rank === 1 ? "Personal record" : rank === 2 ? "2nd best time" : "3rd best time")} aria-label={title}>{icon}</span>;
}

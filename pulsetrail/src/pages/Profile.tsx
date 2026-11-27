import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Section } from "../components/ui";
import { hrZones } from "../lib/metrics";
import type { Profile as P } from "../lib/types";
import { appData } from "../state/app";

export function Profile() {
  const saved = appData.use((s) => s.profile);
  const [p, setP] = useState<P>(saved);
  const [ok, setOk] = useState(false);
  useEffect(() => setP(saved), [saved]);
  const zones = hrZones(p.maxHr, p.restingHr);
  const set = <K extends keyof P>(k: K, v: P[K]) => { setP({ ...p, [k]: v }); setOk(false); };
  const numField = (k: keyof P, label: string, min: number, max: number) => (
    <label className="field"><span>{label}</span><input type="number" min={min} max={max} value={p[k] as number} onChange={(e) => set(k, Number(e.target.value) as never)} /></label>
  );
  const age = new Date().getFullYear() - p.birthYear;

  return (
    <div className="stack" style={{ maxWidth: 820, margin: "0 auto" }}>
      <div className="row"><h1>Profile & settings</h1><span className="spacer" /><Link className="btn" to="/devices">Devices →</Link></div>
      <Section title="Athlete">
        <div className="grid cols-3">
          <label className="field"><span>Name</span><input value={p.name} onChange={(e) => set("name", e.target.value)} /></label>
          {numField("birthYear", "Birth year", 1920, new Date().getFullYear())}
          <label className="field"><span>Sex (for calorie & TRIMP equations)</span>
            <select value={p.sex} onChange={(e) => set("sex", e.target.value as P["sex"])}><option value="female">Female</option><option value="male">Male</option><option value="other">Other / prefer not to say</option></select>
          </label>
          {numField("weightKg", "Weight (kg)", 25, 300)}
          <label className="field"><span>Units</span>
            <select value={p.units} onChange={(e) => set("units", e.target.value as P["units"])}><option value="metric">Metric (km)</option><option value="imperial">Imperial (mi)</option></select>
          </label>
        </div>
      </Section>
      <Section title="Heart rate" right={<button className="btn" onClick={() => set("maxHr", Math.round(208 - 0.7 * age))}>Estimate max ({Math.round(208 - 0.7 * age)})</button>}>
        <div className="grid cols-2">
          {numField("maxHr", "Max heart rate", 120, 230)}
          {numField("restingHr", "Resting heart rate", 30, 110)}
        </div>
        <table style={{ marginTop: 12 }}>
          <tbody>
            {zones.map((z) => <tr key={z.index}><td><span className="dot" style={{ background: z.color }} /> Z{z.index} {z.name}</td><td className="num">{z.min}–{z.max} bpm</td></tr>)}
          </tbody>
        </table>
        <p className="tiny muted">Zones use heart-rate reserve (Karvonen). Max HR estimate: Tanaka, 208 − 0.7 × age.</p>
      </Section>
      <Section title="Goals">
        <div className="grid cols-2">
          {numField("weeklyGoalKm", "Weekly distance goal (km)", 1, 500)}
          {numField("dailyStepGoal", "Daily step goal", 1000, 50000)}
        </div>
      </Section>
      <div className="row"><span className="spacer" />{ok && <span className="small" style={{ color: "var(--good)" }}>Saved ✓</span>}<button className="btn primary" onClick={async () => { await appData.saveProfile(p); setOk(true); }}>Save</button></div>
    </div>
  );
}

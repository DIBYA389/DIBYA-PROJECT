import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { Link } from "react-router-dom";
import { ConfirmButton, Section } from "../components/ui";
import { hrZones } from "../lib/metrics";
import { JOURNAL_BEHAVIOURS, SPORTS, type Gear, type Profile as P, type Sport } from "../lib/types";
import { appData } from "../state/app";

export function Profile() {
  const saved = appData.use((s) => s.profile);
  const [p, setP] = useState<P>(saved);
  const [ok, setOk] = useState(false);
  useEffect(() => setP(saved), [saved]);
  const zones = hrZones(p.maxHr, p.restingHr);
  const set = <K extends keyof P>(k: K, v: P[K]) => { setP({ ...p, [k]: v }); setOk(false); };
  const numField = (k: keyof P, label: string, min: number, max: number, step = 1) => (
    <label className="field"><span>{label}</span><input id={`p-${k}`} type="number" min={min} max={max} step={step} value={p[k] as number} onChange={(e) => set(k, Number(e.target.value) as never)} /></label>
  );
  const age = new Date().getFullYear() - p.birthYear;
  const toggleBehaviour = (id: string) => set("journalBehaviours", p.journalBehaviours.includes(id) ? p.journalBehaviours.filter((x) => x !== id) : [...p.journalBehaviours, id]);

  return (
    <div className="stack" style={{ maxWidth: 860, margin: "0 auto" }}>
      <div className="row"><h1>You</h1><span className="spacer" /><Link className="btn" to="/devices"><Icon name="watch" size={16} /> Devices & data</Link></div>
      <Section title="Athlete">
        <div className="grid cols-3">
          <label className="field"><span>Name</span><input id="p-name" value={p.name} onChange={(e) => set("name", e.target.value)} /></label>
          {numField("birthYear", "Birth year", 1920, new Date().getFullYear())}
          <label className="field"><span>Sex (for calorie, TRIMP and fitness-age equations)</span>
            <select id="p-sex" value={p.sex} onChange={(e) => set("sex", e.target.value as P["sex"])}><option value="female">Female</option><option value="male">Male</option><option value="other">Other / prefer not to say</option></select>
          </label>
          {numField("weightKg", "Weight (kg)", 25, 300)}
          <label className="field"><span>Units</span>
            <select id="p-units" value={p.units} onChange={(e) => set("units", e.target.value as P["units"])}><option value="metric">Metric (km)</option><option value="imperial">Imperial (mi)</option></select>
          </label>
        </div>
      </Section>
      <Section title="Heart rate" right={<button className="btn" onClick={() => set("maxHr", Math.round(208 - 0.7 * age))}>Estimate max ({Math.round(208 - 0.7 * age)})</button>}>
        <div className="grid cols-2">
          {numField("maxHr", "Max heart rate", 120, 230)}
          {numField("restingHr", "Resting heart rate", 30, 110)}
        </div>
        <table style={{ marginTop: 12 }}>
          <tbody>{zones.map((z) => <tr key={z.index}><td><span className="dot" style={{ background: z.color }} /> Z{z.index} {z.name}</td><td className="num">{z.min}–{z.max} bpm</td></tr>)}</tbody>
        </table>
        <p className="tiny muted">Zones use heart-rate reserve (Karvonen). Max HR estimate: Tanaka, 208 − 0.7 × age.</p>
      </Section>
      <Section title="Sleep">
        <div className="grid cols-2">
          {numField("sleepBaselineH", "Baseline sleep need (hours)", 5, 11, 0.25)}
          <label className="field"><span>Usual wake-up time</span><input id="p-wake" type="time" value={p.wakeTime} onChange={(e) => set("wakeTime", e.target.value)} /></label>
        </div>
        <p className="tiny muted" style={{ marginBottom: 0 }}>Each night's need starts from this baseline, then adds time for the previous day's strain and part of any sleep debt.</p>
      </Section>
      <Section title="Goals">
        <div className="grid cols-2">
          {numField("weeklyGoalKm", "Weekly distance goal (km)", 1, 500)}
          {numField("dailyStepGoal", "Daily step goal", 1000, 50000, 500)}
        </div>
      </Section>
      <Section title="Journal questions">
        <p className="small muted" style={{ marginTop: 0 }}>Choose what to log each day. Fewer questions make the journal quicker to fill in.</p>
        <div className="row wrap">
          {JOURNAL_BEHAVIOURS.map((b) => (
            <button key={b.id} className="chip-toggle" aria-pressed={p.journalBehaviours.includes(b.id)} onClick={() => toggleBehaviour(b.id)}>{b.label}</button>
          ))}
        </div>
      </Section>
      <div className="row" style={{ position: "sticky", bottom: 72, zIndex: 5 }}>
        <span className="spacer" />{ok && <span className="small" style={{ color: "var(--good)" }}>Saved</span>}
        <button className="btn primary" onClick={async () => { await appData.saveProfile(p); setOk(true); }}>Save profile</button>
      </div>
      <GearSection />
    </div>
  );
}

function GearSection() {
  const { gear, activities, profile } = appData.use();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Gear>({ id: "", name: "", kind: "shoes", defaultFor: ["run"], retireKm: 700, retired: false, startKm: 0 });
  const km = (g: Gear) => g.startKm + activities.filter((a) => a.gearId === g.id).reduce((s, a) => s + a.distance, 0) / 1000;
  const fmt = (k: number) => (profile.units === "imperial" ? `${(k / 1.609344).toFixed(0)} mi` : `${k.toFixed(0)} km`);
  const save = async () => {
    if (!draft.name.trim()) return;
    const g = { ...draft, id: draft.id || crypto.randomUUID() };
    // A sport can only have one default gear.
    for (const other of gear) {
      if (other.id !== g.id && other.defaultFor.some((s) => g.defaultFor.includes(s))) {
        await appData.upsert("gear", { ...other, defaultFor: other.defaultFor.filter((s) => !g.defaultFor.includes(s)) });
      }
    }
    await appData.upsert("gear", g);
    setAdding(false);
  };
  return (
    <Section title="Gear" right={<button className="btn" onClick={() => { setDraft({ id: "", name: "", kind: "shoes", defaultFor: [], retireKm: 700, retired: false, startKm: 0 }); setAdding(true); }}>+ Add gear</button>}>
      {gear.length === 0 && !adding && <p className="muted small">Add shoes or bikes to track their distance and know when to replace them.</p>}
      {gear.map((g) => {
        const d = km(g);
        const pct = Math.min(100, (d / g.retireKm) * 100);
        const used = activities.filter((a) => a.gearId === g.id).length;
        return (
          <div key={g.id} className="list-row" style={{ opacity: g.retired ? 0.6 : 1 }}>
            <span className="sport-chip" style={{ color: "var(--accent)", background: "var(--accent-soft)" }}><Icon name={g.kind === "shoes" ? "shoe" : g.kind === "bike" ? "bike" : "layers"} size={18} /></span>
            <div className="grow">
              <div className="title">{g.name} {g.retired && <span className="pill">Retired</span>} {g.defaultFor.length > 0 && <span className="pill on">Default for {g.defaultFor.map((s) => SPORTS[s].label).join(", ")}</span>}</div>
              <div className="progress" style={{ margin: "6px 0 2px" }}><div style={{ width: `${pct}%`, background: pct >= 90 ? "var(--bad)" : pct >= 75 ? "var(--warn)" : undefined }} /></div>
              <div className="tiny muted">{fmt(d)} of {fmt(g.retireKm)} · {used} activities{pct >= 90 && !g.retired ? " · time to think about replacing these" : ""}</div>
            </div>
            <div className="row">
              <button className="btn" onClick={() => { setDraft(g); setAdding(true); }}>Edit</button>
              <button className="btn" onClick={() => appData.upsert("gear", { ...g, retired: !g.retired, defaultFor: g.retired ? g.defaultFor : [] })}>{g.retired ? "Unretire" : "Retire"}</button>
            </div>
          </div>
        );
      })}
      {adding && (
        <div className="grid cols-3" style={{ marginTop: 12, padding: 14, background: "var(--bg)", borderRadius: 10 }}>
          <label className="field"><span>Name</span><input id="g-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Daily trainers" /></label>
          <label className="field"><span>Type</span><select id="g-kind" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value as Gear["kind"] })}><option value="shoes">Shoes</option><option value="bike">Bike</option><option value="other">Other</option></select></label>
          <label className="field"><span>Replace at (km)</span><input id="g-retire" type="number" value={draft.retireKm} onChange={(e) => setDraft({ ...draft, retireKm: Number(e.target.value) })} /></label>
          <label className="field"><span>Distance before PulseTrail (km)</span><input id="g-start" type="number" value={draft.startKm} onChange={(e) => setDraft({ ...draft, startKm: Number(e.target.value) })} /></label>
          <div style={{ gridColumn: "span 2" }}>
            <div className="tiny muted" style={{ fontWeight: 600, marginBottom: 4 }}>Default for</div>
            <div className="row wrap">
              {(Object.keys(SPORTS) as Sport[]).map((s) => (
                <button key={s} className="chip-toggle" aria-pressed={draft.defaultFor.includes(s)} onClick={() => setDraft({ ...draft, defaultFor: draft.defaultFor.includes(s) ? draft.defaultFor.filter((x) => x !== s) : [...draft.defaultFor, s] })}>{SPORTS[s].label}</button>
              ))}
            </div>
          </div>
          <div className="row" style={{ gridColumn: "1 / -1" }}>
            {draft.id && <ConfirmButton label="Delete gear" confirmLabel="Tap again to delete" onConfirm={async () => { await appData.remove("gear", draft.id); setAdding(false); }} />}
            <span className="spacer" /><button className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn primary" onClick={save} disabled={!draft.name.trim()}>Save gear</button>
          </div>
        </div>
      )}
    </Section>
  );
}

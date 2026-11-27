import { useMemo, useState } from "react";
import { Icon, SportIcon } from "../components/Icon";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Delta, Dial, Section, Stat, Tabs, useLiveHr, useNarrow, useZones } from "../components/ui";
import {
  ZONE_COLOR, activityLoad, journalInsights, loadForStrain, sleepNeed, sleepPlan, strainFromLoad, stressLabel, stressLevel, summarizePeriod, type BodyDay,
} from "../lib/body";
import * as f from "../lib/format";
import { dayKey, timeInZones, zoneOf } from "../lib/metrics";
import { JOURNAL_BEHAVIOURS, type JournalEntry } from "../lib/types";
import { appData } from "../state/app";
import { useDerived } from "../state/derived";
import { bodySignals } from "../lib/insights";
import { TodaysWorkout } from "./Coach";

export const STRAIN_COLOR = "#4f8cff";
export const SLEEP_COLOR = "#9b8cff";
const shortDate = (k: string) => new Date(`${k}T12:00`).toLocaleDateString([], { month: "short", day: "numeric" });
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const mean = (xs: (number | undefined)[]) => {
  const v = xs.filter((x): x is number => typeof x === "number");
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
};

export function Today() {
  const { tab = "overview" } = useParams();
  return (
    <div className="stack">
      <div className="row wrap">
        <h1>Today</h1>
        <span className="muted">{new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</span>
      </div>
      <Tabs items={[
        { to: "/today", label: "Overview", end: true },
        { to: "/today/sleep", label: "Sleep" },
        { to: "/today/recovery", label: "Recovery" },
        { to: "/today/strain", label: "Strain" },
        { to: "/today/journal", label: "Journal" },
        { to: "/today/trends", label: "Trends" },
      ]} />
      {tab === "overview" && <Overview />}
      {tab === "sleep" && <SleepTab />}
      {tab === "recovery" && <RecoveryTab />}
      {tab === "strain" && <StrainTab />}
      {tab === "journal" && <JournalTab />}
      {tab === "trends" && <TrendsTab />}
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function BodyDials({ day, size: wanted = 150, compact }: { day?: BodyDay; size?: number; compact?: boolean }) {
  const rec = day?.recovery;
  // Keep all three dials on one row on phones.
  const narrow = useNarrow(560);
  const size = narrow && !compact ? Math.min(wanted, 96) : wanted;
  return (
    <div className="dials">
      <Dial size={size} label="Sleep" value={day?.sleepPerformance} max={100} display={day?.sleepPerformance !== undefined ? `${day.sleepPerformance}%` : undefined}
        color={SLEEP_COLOR} sub={compact ? undefined : day?.health?.sleep ? `${f.durationWords(day.health.sleep.minutesAsleep * 60)} asleep` : "no sleep data"} />
      <Dial size={size} label="Recovery" value={rec?.score} max={100} display={rec ? `${rec.score}%` : undefined}
        color={rec ? ZONE_COLOR[rec.zone] : "var(--ink-3)"} sub={compact ? undefined : rec ? (rec.calibrating ? "calibrating baseline" : `${rec.zone} zone`) : "no data yet"} />
      <Dial size={size} label="Strain" value={day?.strain.strain} max={21} display={day ? day.strain.strain.toFixed(1) : undefined}
        color={STRAIN_COLOR} sub={compact || !day ? undefined : `target ${day.strainTarget[0]}–${day.strainTarget[1]}`} />
    </div>
  );
}

function StrainCoach({ day }: { day: BodyDay }) {
  const profile = appData.use((s) => s.profile);
  const [lo, hi] = day.strainTarget;
  const cur = day.strain.strain;
  // Minutes in zone 3 (~75 % HRR) needed to reach the bottom of the target band.
  const k = profile.sex === "male" ? 1.92 : profile.sex === "female" ? 1.67 : 1.795;
  const perMin = 0.75 * 0.64 * Math.exp(k * 0.75);
  const minsToTarget = Math.max(0, (loadForStrain(lo) - day.strain.load) / perMin);
  const status = cur < lo ? "below" : cur <= hi ? "in" : "above";
  return (
    <Section title="Strain coach" right={<span className="pill">{status === "in" ? "On target" : status === "below" ? "Room to train" : "Over target"}</span>}>
      <div className="meter" style={{ margin: "10px 0 6px" }} aria-label={`Strain ${cur.toFixed(1)} of target ${lo} to ${hi}`}>
        <div className="fill" style={{ width: `${(cur / 21) * 100}%`, background: STRAIN_COLOR }} />
        <div className="band" style={{ left: `${(lo / 21) * 100}%`, width: `${((hi - lo) / 21) * 100}%` }} />
      </div>
      <div className="row tiny muted"><span>0</span><span className="spacer" /><span>21</span></div>
      <p className="small" style={{ marginBottom: 0 }}>
        {day.recovery ? <>With <b style={{ color: `color-mix(in srgb, ${ZONE_COLOR[day.recovery.zone]} 75%, var(--ink))` }}>{day.recovery.score}% recovery</b>, aim for a day strain of <b>{lo}–{hi}</b>. </> : <>Aim for a day strain of <b>{lo}–{hi}</b>. </>}
        {status === "below" && <>You're at <b>{cur.toFixed(1)}</b>. About <b>{Math.round(minsToTarget)} min</b> in zone 3 would get you there.</>}
        {status === "in" && <>You're at <b>{cur.toFixed(1)}</b>, which is in range. Extra hard work now mostly adds fatigue.</>}
        {status === "above" && <>You're at <b>{cur.toFixed(1)}</b>. Prioritise sleep tonight; tomorrow's sleep need is higher.</>}
      </p>
    </Section>
  );
}

function SleepPlanner({ day, body }: { day: BodyDay; body: BodyDay[] }) {
  const profile = appData.use((s) => s.profile);
  const need = sleepNeed(profile, day.strain.strain, day.sleepDebt);
  const eff = mean(body.slice(-7).map((b) => b.sleepEfficiency)) ?? 90;
  const plan = sleepPlan(need.total, profile.wakeTime, eff);
  return (
    <Section title="Tonight's sleep" right={<Link className="pill" to="/you">Wake {profile.wakeTime}</Link>}>
      <div className="row wrap" style={{ gap: 24 }}>
        <Stat size="lg" k="Sleep need" v={f.durationWords(need.total * 60)} />
        <div className="small muted" style={{ flex: 1, minWidth: 200 }}>
          Baseline {f.durationWords(need.baseline * 60)}
          {need.strain > 0 && <> + {need.strain} min for today's strain</>}
          {need.debt > 0 && <> + {need.debt} min of sleep debt</>}
        </div>
      </div>
      <table style={{ marginTop: 8 }}>
        <thead><tr><th>Goal</th><th>In bed by</th><th>Asleep</th></tr></thead>
        <tbody>
          {plan.map((p) => (
            <tr key={p.name}><td><b>{p.name}</b> <span className="tiny muted">{p.pct}% of need</span></td><td className="num"><b>{clock(p.bedtime)}</b></td><td>{f.durationWords(p.asleepMin * 60)}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="tiny muted" style={{ marginBottom: 0 }}>Bedtimes allow for your recent sleep efficiency ({Math.round(eff)}%).</p>
    </Section>
  );
}

function LiveCard() {
  const { hrNow, hrSource, history, liveHrv, fresh } = useLiveHr();
  const profile = appData.use((s) => s.profile);
  const { body } = useDerived();
  const zones = useZones();
  const z = hrNow !== undefined ? zoneOf(hrNow, zones) : 0;
  const baseHrv = mean(body.slice(-30).map((b) => b.health?.hrv));
  const stress = hrNow !== undefined && z <= 1 ? stressLevel(hrNow, profile, liveHrv, baseHrv) : undefined;
  return (
    <Section title="Live heart rate" right={fresh ? <span className="pill on"><span className="dot live" /> {hrSource === "google" ? "Google Health" : hrSource === "ble" ? "Bluetooth" : "Simulator"}</span> : <Link to="/devices" className="pill">Connect a device →</Link>}>
      <div className="row wrap" style={{ alignItems: "flex-end", gap: 24 }}>
        {hrNow !== undefined
          ? <div className="stat xl"><div className="v num" style={{ color: z ? zones[z - 1].color : "var(--ink-3)" }}>{hrNow}<span className="small muted"> bpm</span></div></div>
          : <div className="stat lg"><div className="v muted">No signal</div></div>}
        <div className="stats">
          <Stat k="Zone" v={z ? `Z${z} ${zones[z - 1].name}` : "–"} />
          <Stat k="Live HRV" v={liveHrv ? `${Math.round(liveHrv)} ms` : "–"} />
          <Stat k="Stress (0–3)" v={stress !== undefined ? <span>{stress.toFixed(1)} <span className="small muted">{stressLabel(stress)}</span></span> : "–"} />
        </div>
      </div>
      {history.length > 1 ? (
        <ResponsiveContainer width="100%" height={120}>
          <LineChart data={history} margin={{ top: 10, right: 4, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: history.at(-1)!.t - history[0].t < 20 * 60_000 ? "2-digit" : undefined })} tickCount={5} />
            <YAxis domain={["dataMin - 5", "dataMax + 5"]} width={32} />
            <Line dataKey="hr" stroke="#e03e2d" dot={false} strokeWidth={2} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      ) : <p className="small muted" style={{ marginBottom: 0 }}>Live readings appear here from a Bluetooth heart-rate device, Google Health polling, or the simulator. Stress is shown while you're not exercising.</p>}
    </Section>
  );
}

function KeyMetrics({ day, body }: { day?: BodyDay; body: BodyDay[] }) {
  const h = day?.health;
  const base = body.filter((b) => b.date !== day?.date).slice(-30).map((b) => b.health);
  const avg = (k: "hrv" | "restingHr" | "respiratoryRate" | "spo2" | "steps") => mean(base.map((x) => x?.[k]));
  const items = [
    { k: "HRV", v: h?.hrv, unit: " ms", base: avg("hrv"), better: true, digits: 0 },
    { k: "Resting HR", v: h?.restingHr, unit: " bpm", base: avg("restingHr"), better: false, digits: 0 },
    { k: "Respiratory rate", v: h?.respiratoryRate, unit: " rpm", base: avg("respiratoryRate"), better: false, digits: 1 },
    { k: "Blood oxygen", v: h?.spo2, unit: "%", base: avg("spo2"), better: true, digits: 1 },
    { k: "Skin temp", v: h?.skinTempDelta, unit: " °C", base: 0, better: false, digits: 1 },
    { k: "Steps", v: h?.steps, unit: "", base: avg("steps"), better: true, digits: 0 },
  ];
  return (
    <Section title="Health monitor" right={<span className="tiny muted">vs 30-day average</span>}>
      <div className="kv">
        {items.map((m) => (
          <div key={m.k}>
            <div className="tiny muted">{m.k}</div>
            <div style={{ fontSize: 20, fontWeight: 800 }} className="num">{m.v === undefined ? "–" : `${m.k === "Skin temp" && m.v > 0 ? "+" : ""}${m.k === "Steps" ? m.v.toLocaleString() : m.v.toFixed(m.digits)}${m.unit}`}</div>
            <Delta now={m.v} base={m.base} higherIsBetter={m.better} digits={m.digits} unit={m.unit} />
          </div>
        ))}
      </div>
    </Section>
  );
}

function headline(day?: BodyDay): string {
  const r = day?.recovery;
  if (!r) return "Sync a night of sleep to see your recovery";
  if (r.zone === "green") return "Primed. A great day to push";
  if (r.zone === "yellow") return "Steady. Train, but keep it controlled";
  return "Run down. Make today about recovery";
}

export function BodySignalsCard() {
  const { daily } = appData.use();
  const key = dayKey(Date.now());
  const today = daily.find((d) => d.date === key);
  const s = bodySignals(today, daily.filter((d) => d.date < key));
  const color = s.level === 2 ? "var(--bad)" : s.level === 1 ? "var(--warn)" : "var(--good)";
  return (
    <Section title="Body signals" right={<span className={`pill ${s.level === 2 ? "bad" : s.level === 0 ? "good" : ""}`} style={s.level === 1 ? { color: "var(--warn)" } : undefined}>{s.level === 2 ? "Elevated" : s.level === 1 ? "Watch" : "All clear"}</span>}>
      <div className="conn-card">
        <span className="conn-icon" style={{ color, borderColor: `color-mix(in srgb, ${color} 40%, transparent)` }}><Icon name={s.level ? "alert" : "check"} size={22} /></span>
        <p className="small" style={{ margin: 0 }}>{s.headline}</p>
      </div>
      {s.signals.length > 0 && (
        <table style={{ marginTop: 10 }}>
          <tbody>{s.signals.map((x) => <tr key={x.key}><td>{x.label}</td><td className="num"><b>{x.value}</b></td><td className="tiny muted">{x.baseline}</td></tr>)}</tbody>
        </table>
      )}
      <p className="tiny muted" style={{ marginBottom: 0 }}>Compares this morning's resting HR, HRV, breathing rate, skin temperature and SpO₂ with your last 30 days. Not a medical test.</p>
    </Section>
  );
}

function Overview() {
  const { body, today } = useDerived();
  const { activities, journal } = appData.use();
  const todays = activities.filter((a) => dayKey(a.startTime) === dayKey(Date.now()));
  const yesterday = dayKey(Date.now() - 864e5);
  const loggedYesterday = journal.some((j) => j.date === yesterday);
  return (
    <div className="stack">
      <section className="card hero" style={{ ["--tint" as string]: today?.recovery ? ZONE_COLOR[today.recovery.zone] : "var(--accent)" }}>
        <div style={{ textAlign: "center", marginBottom: 14 }}>
          <div className="tiny muted" style={{ fontWeight: 700, letterSpacing: ".14em", textTransform: "uppercase" }}>Daily outlook</div>
          <h2 style={{ fontSize: 30, marginTop: 4 }}>{headline(today)}</h2>
        </div>
        <BodyDials day={today} size={168} />
      </section>
      {!loggedYesterday && (
        <Link to="/today/journal" className="banner small"><Icon name="journal" size={20} /><span><b>Log yesterday's journal.</b> Takes 10 seconds and teaches PulseTrail what helps your recovery.</span></Link>
      )}
      <div className="grid cols-2">
        <TodaysWorkout />
        <BodySignalsCard />
      </div>
      <div className="grid cols-2">
        {today && <StrainCoach day={today} />}
        {today && <SleepPlanner day={today} body={body} />}
      </div>
      <div className="grid cols-2">
        <LiveCard />
        <Section title="Today's activities">
          {todays.length ? todays.map((a) => (
            <Link key={a.id} to={`/activity/${encodeURIComponent(a.id)}`} className="list-row">
              <SportIcon sport={a.sport} chip />
              <div className="grow"><div className="title">{a.name}</div><div className="tiny muted">{f.durationWords(a.movingTime)} · {clock(a.startTime)}</div></div>
              <div style={{ textAlign: "right" }}><div style={{ fontWeight: 800, color: STRAIN_COLOR }}>{strainFromLoad(activityLoad(a)).toFixed(1)}</div><div className="tiny muted">strain</div></div>
            </Link>
          )) : <p className="small muted" style={{ margin: 0 }}>No workouts yet today. Daily movement still adds strain{today ? ` (${strainFromLoad(today.strain.backgroundLoad).toFixed(1)} so far from ${today.health?.steps?.toLocaleString() ?? 0} steps)` : ""}.</p>}
          <Link to="/record" className="btn primary" style={{ marginTop: 12 }}>● Start an activity</Link>
        </Section>
      </div>
      <KeyMetrics day={today} body={body} />
    </div>
  );
}

/* ------------------------------------------------------------------ */

function SleepTab() {
  const { body } = useDerived();
  const nights = body.filter((b) => b.health?.sleep);
  const last = nights.at(-1);
  if (!last) return <div className="card empty"><h2>No sleep data yet</h2><p className="muted">Sync from Google Health or load demo data.</p></div>;
  const s = last.health!.sleep!;
  const need = last.sleepNeed!;
  const st = s.stages;
  const tot = st.deep + st.light + st.rem + st.awake || 1;
  const chart = nights.slice(-14).map((b) => ({ date: shortDate(b.date), hours: +(b.health!.sleep!.minutesAsleep / 60).toFixed(2), need: +(b.sleepNeed!.total / 60).toFixed(2), perf: b.sleepPerformance ?? 0 }));
  return (
    <div className="stack">
      <div className="grid cols-2">
        <Section title="Last night" right={<span className="pill">{clock(s.start)} – {clock(s.end)}</span>}>
          <div className="row wrap" style={{ gap: 20 }}>
            <Dial size={130} label="Performance" value={last.sleepPerformance} max={100} display={`${last.sleepPerformance}%`} color={SLEEP_COLOR} />
            <div className="stats" style={{ flex: 1 }}>
              <Stat k="Hours vs need" v={`${f.durationWords(s.minutesAsleep * 60)} / ${f.durationWords(need.total * 60)}`} />
              <Stat k="Efficiency" v={last.sleepEfficiency !== undefined ? `${last.sleepEfficiency}%` : "–"} />
              <Stat k="Consistency" v={last.consistency !== undefined ? `${last.consistency}%` : "–"} />
              <Stat k="Restorative" v={last.restorative !== undefined ? `${last.restorative}%` : "–"} />
              <Stat k="Sleep debt" v={`${Math.round(last.sleepDebt)} min`} />
              <Stat k="Respiratory rate" v={last.health?.respiratoryRate ? `${last.health.respiratoryRate} rpm` : "–"} />
            </div>
          </div>
          <div className="zonebar" style={{ height: 14, marginTop: 14 }}>
            {(["deep", "light", "rem", "awake"] as const).map((k) => <div key={k} style={{ width: `${(st[k] / tot) * 100}%`, background: `var(--${k})` }} title={`${k}: ${st[k]} min`} />)}
          </div>
          <div className="stats" style={{ marginTop: 10 }}>
            {(["deep", "rem", "light", "awake"] as const).map((k) => (
              <Stat key={k} k={<><span className="dot" style={{ background: `var(--${k})` }} /> {k === "rem" ? "REM" : k[0].toUpperCase() + k.slice(1)}</>} v={`${f.durationWords(st[k] * 60)} · ${Math.round((st[k] / tot) * 100)}%`} />
            ))}
          </div>
        </Section>
        <Section title="What set last night's need">
          <table>
            <tbody>
              <tr><td>Baseline need</td><td className="num">{f.durationWords(need.baseline * 60)}</td><td className="tiny muted">your setting</td></tr>
              <tr><td>Strain adjustment</td><td className="num">+{need.strain} min</td><td className="tiny muted">+4 min per strain point above 10</td></tr>
              <tr><td>Sleep debt</td><td className="num">+{need.debt} min</td><td className="tiny muted">half of carried debt, max 45 min</td></tr>
              <tr><td><b>Total need</b></td><td className="num"><b>{f.durationWords(need.total * 60)}</b></td><td /></tr>
            </tbody>
          </table>
          <p className="small muted">Performance = hours asleep ÷ need. Efficiency = asleep ÷ time in bed. Consistency compares your bed and wake times over the last 4 nights. Restorative = deep + REM share of sleep.</p>
        </Section>
      </div>
      <Section title="Hours vs need · 14 nights">
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={chart}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" />
            <YAxis width={34} domain={[0, (max: number) => Math.ceil(max + 0.5)]} allowDecimals={false} tickFormatter={(v) => `${Math.round(v)}h`} />
            <Tooltip formatter={(v: number, n) => [n === "perf" ? `${v}%` : `${v.toFixed(1)} h`, n === "hours" ? "Asleep" : n === "need" ? "Need" : "Performance"]} />
            <Bar dataKey="hours" radius={[3, 3, 0, 0]}>
              {chart.map((c) => <Cell key={c.date} fill={c.perf >= 85 ? SLEEP_COLOR : c.perf >= 70 ? "#a89ff5" : "#d1cdf9"} />)}
            </Bar>
            <Line dataKey="need" stroke="var(--ink)" strokeDasharray="4 3" dot={false} strokeWidth={2} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
        <p className="tiny muted" style={{ marginBottom: 0 }}>Bars are darker when you met more of your need. The dashed line is each night's need.</p>
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function RecoveryTab() {
  const { body, today } = useDerived();
  const days = body.filter((b) => b.recovery).slice(-30);
  const rec = today?.recovery;
  return (
    <div className="stack">
      <div className="grid cols-2">
        <Section title="Today's recovery">
          {rec ? (
            <div className="row wrap" style={{ gap: 20, alignItems: "flex-start" }}>
              <Dial size={150} label={rec.zone} value={rec.score} max={100} display={`${rec.score}%`} color={ZONE_COLOR[rec.zone]} />
              <table style={{ flex: 1, minWidth: 220 }}>
                <tbody>
                  {rec.contributions.map((c) => (
                    <tr key={c.name}>
                      <td><b>{c.name}</b><div className="tiny muted">{c.value}</div></td>
                      <td style={{ textAlign: "right", fontWeight: 700, color: c.effect > 0 ? "var(--good)" : c.effect < 0 ? "var(--bad)" : "var(--ink-3)" }}>{c.effect > 0 ? "+" : ""}{c.effect}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="muted">No recovery yet today. It's calculated from last night's HRV, resting heart rate, sleep and other vitals.</p>}
          <p className="tiny muted" style={{ marginBottom: 0 }}>Numbers on the right are each input's effect in points vs. a typical day for you. Green 67–100 · Yellow 34–66 · Red 0–33.</p>
        </Section>
        <Section title="What recovery means today">
          {rec?.zone === "green" && <p>Your body is primed. It's a good day for intervals, a long effort, or racing. Target strain <b>14–18</b>.</p>}
          {rec?.zone === "yellow" && <p>You're maintaining. Moderate training is fine; keep hard intervals short. Target strain <b>10–14</b>.</p>}
          {rec?.zone === "red" && <p>Your body is under-recovered. Prefer easy movement, mobility and an early night. Target strain <b>6–10</b>.</p>}
          {!rec && <p className="muted">Sync a night of sleep to see guidance.</p>}
          <div className="stats">
            <Stat k="Green days (30d)" v={days.filter((d) => d.recovery!.zone === "green").length} />
            <Stat k="Avg recovery (30d)" v={`${Math.round(mean(days.map((d) => d.recovery!.score)) ?? 0)}%`} />
          </div>
        </Section>
      </div>
      <Section title="Recovery · 30 days">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={days.map((d) => ({ date: shortDate(d.date), v: d.recovery!.score, zone: d.recovery!.zone }))}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" minTickGap={20} />
            <YAxis width={30} domain={[0, 100]} ticks={[0, 33, 67, 100]} />
            <Tooltip formatter={(v) => [`${v}%`, "Recovery"]} />
            <Bar dataKey="v" radius={[3, 3, 0, 0]}>{days.map((d) => <Cell key={d.date} fill={ZONE_COLOR[d.recovery!.zone]} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>
      </Section>
      <div className="grid cols-2">
        <TrendLine title="Heart-rate variability" data={body.slice(-30)} pick={(b) => b.health?.hrv} unit="ms" color="#7c3aed" />
        <TrendLine title="Resting heart rate" data={body.slice(-30)} pick={(b) => b.health?.restingHr} unit="bpm" color="#e03e2d" />
      </div>
    </div>
  );
}

function TrendLine({ title, data, pick, unit, color }: { title: string; data: BodyDay[]; pick: (b: BodyDay) => number | undefined; unit: string; color: string }) {
  const rows = data.map((b) => ({ date: shortDate(b.date), v: pick(b) }));
  const avg = mean(rows.map((r) => r.v));
  return (
    <Section title={`${title} · 30 days`} right={avg !== undefined && <span className="pill">avg {avg.toFixed(0)} {unit}</span>}>
      <ResponsiveContainer width="100%" height={170}>
        <LineChart data={rows}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="date" minTickGap={24} />
          <YAxis domain={["dataMin - 3", "dataMax + 3"]} width={32} />
          <Tooltip formatter={(v) => [`${v} ${unit}`, title]} />
          {avg !== undefined && <ReferenceLine y={avg} stroke="var(--ink-3)" strokeDasharray="4 4" />}
          <Line dataKey="v" stroke={color} strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function StrainTab() {
  const { body, today } = useDerived();
  const activities = appData.use((s) => s.activities);
  const zones = useZones();
  const todays = activities.filter((a) => dayKey(a.startTime) === dayKey(Date.now()));
  const zoneSec = todays.reduce((acc, a) => timeInZones(a.points, zones).map((v, i) => v + (acc[i] ?? 0)), [] as number[]);
  const days = body.slice(-30);
  const chart = days.map((d) => ({ date: shortDate(d.date), strain: +d.strain.strain.toFixed(1), recovery: d.recovery?.score, lo: d.strainTarget[0], hi: d.strainTarget[1] }));
  return (
    <div className="stack">
      <div className="grid cols-2">
        <Section title="Today's strain">
          {today && (
            <div className="row wrap" style={{ gap: 20 }}>
              <Dial size={140} label="Day strain" value={today.strain.strain} max={21} display={today.strain.strain.toFixed(1)} color={STRAIN_COLOR} sub={`target ${today.strainTarget[0]}–${today.strainTarget[1]}`} />
              <table style={{ flex: 1, minWidth: 220 }}>
                <tbody>
                  {todays.map((a) => <tr key={a.id}><td><span className="row"><SportIcon sport={a.sport} size={15} /> {a.name}</span></td><td className="num" style={{ textAlign: "right" }}><b>{strainFromLoad(activityLoad(a)).toFixed(1)}</b></td></tr>)}
                  <tr><td>Daily movement ({today.health?.steps?.toLocaleString() ?? 0} steps)</td><td className="num" style={{ textAlign: "right" }}>{strainFromLoad(today.strain.backgroundLoad).toFixed(1)}</td></tr>
                </tbody>
              </table>
            </div>
          )}
          <p className="tiny muted" style={{ marginBottom: 0 }}>Strain runs from 0 to 21 and grows more slowly as the day gets harder, so going from 18 to 19 takes far more work than going from 8 to 9. It's built from heart-rate load (TRIMP), or from perceived effort for workouts without heart rate, plus daily steps.</p>
        </Section>
        <Section title="Heart-rate zones today">
          {zoneSec.some((v) => v > 0) ? (
            <table><tbody>
              {[...zones].reverse().map((z) => <tr key={z.index}><td><span className="dot" style={{ background: z.color }} /> Z{z.index} {z.name}</td><td className="muted small">{z.min}–{z.max}</td><td className="num">{f.durationWords(zoneSec[z.index] ?? 0)}</td></tr>)}
            </tbody></table>
          ) : <p className="small muted" style={{ margin: 0 }}>Record a workout with heart rate to see time in zones.</p>}
        </Section>
      </div>
      <Section title="Strain vs recovery · 30 days">
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={chart}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" minTickGap={20} />
            <YAxis yAxisId="s" width={30} domain={[0, 21]} ticks={[0, 7, 14, 21]} />
            <YAxis yAxisId="r" orientation="right" width={34} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
            <Tooltip />
            <ReferenceArea yAxisId="s" y1={14} y2={18} fill={STRAIN_COLOR} fillOpacity={0.05} />
            <Bar yAxisId="s" dataKey="strain" name="Strain" fill={STRAIN_COLOR} radius={[3, 3, 0, 0]} />
            <Line yAxisId="r" dataKey="recovery" name="Recovery %" stroke="#16a34a" strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
        <p className="tiny muted" style={{ marginBottom: 0 }}>Watch for several high-strain days in a row with recovery trending down. That pattern usually calls for an easy day.</p>
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function JournalTab() {
  const { journal, profile } = appData.use();
  const { body } = useDerived();
  const [offset, setOffset] = useState(1);
  const date = dayKey(Date.now() - offset * 864e5);
  const entry: JournalEntry = journal.find((j) => j.date === date) ?? { date, answers: {} };
  const behaviours = JOURNAL_BEHAVIOURS.filter((b) => profile.journalBehaviours.includes(b.id));
  const insights = useMemo(() => journalInsights(journal, body), [journal, body]);
  const label = (id: string) => JOURNAL_BEHAVIOURS.find((b) => b.id === id)?.label ?? id;
  const set = (id: string, v: boolean) => appData.upsert("journal", { date, answers: { ...entry.answers, [id]: v } });

  return (
    <div className="grid cols-2">
      <Section title="Journal" right={
        <div className="seg-btns">
          {[0, 1, 2, 3].map((o) => <button key={o} className={offset === o ? "on" : ""} onClick={() => setOffset(o)}>{o === 0 ? "Today" : o === 1 ? "Yesterday" : shortDate(dayKey(Date.now() - o * 864e5))}</button>)}
        </div>
      }>
        <p className="small muted" style={{ marginTop: 0 }}>Answer for <b>{new Date(`${date}T12:00`).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" })}</b>. Effects show up in the next morning's recovery.</p>
        {behaviours.map((b) => (
          <div className="toggle" key={b.id}>
            <span>{b.question}</span>
            <span className="row">
              <button className="chip-toggle" aria-pressed={entry.answers[b.id] === true} onClick={() => set(b.id, true)}>Yes</button>
              <button className="chip-toggle" aria-pressed={entry.answers[b.id] === false} onClick={() => set(b.id, false)}>No</button>
            </span>
          </div>
        ))}
        <Link to="/you" className="tiny" style={{ color: "var(--accent)" }}>Choose which questions to ask →</Link>
      </Section>
      <Section title="Insights">
        {insights.length ? (
          <>
            <p className="small muted" style={{ marginTop: 0 }}>Average next-day recovery when you answered yes, compared with no.</p>
            {insights.map((i) => {
              const w = Math.min(100, Math.abs(i.delta) * 3);
              return (
                <div key={i.id} className="list-row">
                  <div className="grow">
                    <div className="title">{label(i.id)}</div>
                    <div className="tiny muted">{Math.round(i.yes)}% vs {Math.round(i.no)}% · {i.nYes} yes / {i.nNo} no days</div>
                  </div>
                  <div className="ibar" aria-hidden>
                    <i style={i.delta >= 0 ? { left: "50%", width: `${w / 2}%`, background: "var(--good)" } : { right: "50%", width: `${w / 2}%`, background: "var(--bad)" }} />
                  </div>
                  <b style={{ width: 60, textAlign: "right", color: i.delta >= 0 ? "var(--good)" : "var(--bad)" }}>{i.delta >= 0 ? "+" : ""}{i.delta.toFixed(0)} pts</b>
                </div>
              );
            })}
            <p className="tiny muted" style={{ marginBottom: 0 }}>These are associations in your own data, not proof of cause. A behaviour appears once it has at least 3 yes and 3 no days.</p>
          </>
        ) : <p className="muted small">Log your journal for a couple of weeks and insights will appear here.</p>}
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function TrendsTab() {
  const { body } = useDerived();
  const [n, setN] = useState(7);
  const cur = summarizePeriod(body.slice(-n));
  const prev = summarizePeriod(body.slice(-2 * n, -n));
  const rows: { k: string; a?: number; b?: number; fmt: (v: number) => string; better: boolean }[] = [
    { k: "Recovery", a: cur.recovery, b: prev.recovery, fmt: (v) => `${v.toFixed(0)}%`, better: true },
    { k: "Day strain", a: cur.strain, b: prev.strain, fmt: (v) => v.toFixed(1), better: true },
    { k: "Sleep performance", a: cur.sleepPerformance, b: prev.sleepPerformance, fmt: (v) => `${v.toFixed(0)}%`, better: true },
    { k: "Hours asleep", a: cur.hoursAsleep, b: prev.hoursAsleep, fmt: (v) => `${v.toFixed(1)} h`, better: true },
    { k: "HRV", a: cur.hrv, b: prev.hrv, fmt: (v) => `${v.toFixed(0)} ms`, better: true },
    { k: "Resting HR", a: cur.restingHr, b: prev.restingHr, fmt: (v) => `${v.toFixed(0)} bpm`, better: false },
  ];
  // Weekly averages for the chart.
  const weeks: { label: string; recovery?: number; strain?: number; sleep?: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const slice = body.slice(body.length - (i + 1) * 7, body.length - i * 7);
    if (!slice.length) break;
    const s = summarizePeriod(slice);
    weeks.unshift({ label: shortDate(slice[0].date), recovery: s.recovery && +s.recovery.toFixed(0), strain: s.strain && +s.strain.toFixed(1), sleep: s.sleepPerformance && +s.sleepPerformance.toFixed(0) });
  }
  return (
    <div className="stack">
      <Section title="Compare periods" right={<div className="seg-btns">{[7, 30, 90].map((d) => <button key={d} className={n === d ? "on" : ""} onClick={() => setN(d)}>{d === 7 ? "Week" : d === 30 ? "Month" : "Quarter"}</button>)}</div>}>
        <table>
          <thead><tr><th>Metric</th><th>Last {n} days</th><th>Previous {n}</th><th>Change</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k}><td>{r.k}</td><td className="num"><b>{r.a !== undefined ? r.fmt(r.a) : "–"}</b></td><td className="num muted">{r.b !== undefined ? r.fmt(r.b) : "–"}</td>
                <td><Delta now={r.a} base={r.b} higherIsBetter={r.better} digits={r.k === "Day strain" || r.k === "Hours asleep" ? 1 : 0} /></td></tr>
            ))}
            <tr><td>Green recovery days</td><td className="num"><b>{cur.greenDays}</b> / {cur.days}</td><td className="num muted">{prev.greenDays} / {prev.days}</td><td><Delta now={cur.greenDays} base={prev.greenDays} /></td></tr>
          </tbody>
        </table>
      </Section>
      <Section title="Weekly averages · 12 weeks">
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={weeks}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" minTickGap={10} />
            <YAxis yAxisId="p" width={34} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
            <YAxis yAxisId="s" orientation="right" width={30} domain={[0, 21]} />
            <Tooltip />
            <Bar yAxisId="s" dataKey="strain" name="Avg strain" fill={STRAIN_COLOR} opacity={0.75} radius={[3, 3, 0, 0]} />
            <Line yAxisId="p" dataKey="recovery" name="Avg recovery %" stroke="#16a34a" strokeWidth={2} isAnimationActive={false} />
            <Line yAxisId="p" dataKey="sleep" name="Avg sleep perf. %" stroke={SLEEP_COLOR} strokeWidth={2} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </Section>
    </div>
  );
}

/** Small summary used on the Home feed. */
export function TodayMini() {
  const { today } = useDerived();
  return (
    <Link to="/today" className="card" style={{ display: "block" }}>
      <div className="card-head"><h3>Today</h3><span className="tiny muted">Details →</span></div>
      <BodyDials day={today} size={78} compact />
    </Link>
  );
}

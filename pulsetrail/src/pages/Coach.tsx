import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Icon } from "../components/Icon";
import { Section, Stat } from "../components/ui";
import { activityLoad, estimateVo2max } from "../lib/body";
import * as f from "../lib/format";
import { dayKey } from "../lib/metrics";
import {
  ACWR_COLOR, ACWR_LABEL, RACES, acwrZone, currentVdot, efficiencyFactor, loadSeries, monotony, paceZones, predictTime, riegel, type RaceKey,
} from "../lib/performance";
import { adaptWorkout, fmtTime, generatePlan, recentWeeklyKm, workoutStatus, type Workout, type WorkoutStatus } from "../lib/plan";
import type { Activity } from "../lib/types";
import { appData } from "../state/app";
import { useDerived } from "../state/derived";
import { coachInsights } from "../lib/insights";

const paceStr = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const TYPE_COLOR: Record<Workout["type"], string> = { easy: "#34d399", long: "#4f8cff", tempo: "#fbbf24", intervals: "#fb7185", marathon: "#c084fc", recovery: "#7fb2e5", race: "#ff5a1f", rest: "#6c7484" };
const STATUS_LABEL: Record<WorkoutStatus, string> = { done: "Done", partial: "Partly done", missed: "Missed", today: "Today", upcoming: "" };

export function dailyLoadMap(activities: Activity[]) {
  const m = new Map<string, number>();
  for (const a of activities) m.set(dayKey(a.startTime), (m.get(dayKey(a.startTime)) ?? 0) + activityLoad(a));
  return m;
}

export function useFitness() {
  const { activities, profile } = appData.use();
  const { bestById } = useDerived();
  return useMemo(() => currentVdot(activities, bestById, estimateVo2max(activities, profile).value), [activities, bestById, profile]);
}

/* ------------------------------------------------------------------ */
/* Today's workout (shared with Today & Home)                         */
/* ------------------------------------------------------------------ */

export function TodaysWorkout({ compact }: { compact?: boolean }) {
  const { plan, activities } = appData.use();
  const { today } = useDerived();
  if (!plan) {
    return compact ? null : (
      <Section title="Training plan">
        <p className="small muted" style={{ marginTop: 0 }}>Get a periodised plan for a 5K, 10K, half or marathon that adapts every day to your recovery.</p>
        <Link className="btn primary" to="/progress/plan"><Icon name="calendar" size={16} /> Create a plan</Link>
      </Section>
    );
  }
  const key = dayKey(Date.now());
  const w = plan.workouts.find((x) => x.date === key);
  const easy = paceZones(plan.goal.vdot)[0].range;
  const adapted = w ? adaptWorkout(w, today?.recovery?.zone, easy) : undefined;
  const st = w ? workoutStatus(w, activities, key) : undefined;
  const next = plan.workouts.find((x) => x.date > key);
  return (
    <Link to="/progress/plan" className="card" style={{ display: "block" }}>
      <div className="card-head"><h3>Today's workout</h3><span className="pill">{RACES.find((r) => r.key === plan.goal.race)!.label.replace(" marathon", "")} · wk {w?.week ?? next?.week ?? "–"}</span></div>
      {adapted ? (
        <>
          <div className="row" style={{ gap: 10 }}>
            <span className="sport-chip" style={{ color: TYPE_COLOR[adapted.workout.type], background: `color-mix(in srgb, ${TYPE_COLOR[adapted.workout.type]} 16%, transparent)` }}><Icon name={adapted.workout.type === "race" ? "trophy" : "run"} size={18} /></span>
            <div style={{ minWidth: 0 }}>
              <div style={{ font: "700 22px/1.1 var(--font-display)" }}>{adapted.workout.title}</div>
              <div className="tiny muted">{adapted.workout.distanceKm} km{adapted.workout.pace ? ` · ${paceStr(adapted.workout.pace[1])}–${paceStr(adapted.workout.pace[0])} /km` : ""}</div>
            </div>
            <span className="spacer" />
            {st?.status === "done" && <span className="pill good"><Icon name="check" size={12} /> Done</span>}
          </div>
          {!compact && <p className="small muted" style={{ marginBottom: 0 }}>{adapted.workout.detail}</p>}
          {adapted.note && <div className="banner small" style={{ marginTop: 10 }}><Icon name="sparkle" size={16} /><span>{adapted.note}</span></div>}
        </>
      ) : (
        <p className="small muted" style={{ margin: 0 }}>Rest day. {next ? <>Next: <b style={{ color: "var(--ink)" }}>{next.title}</b> on {new Date(`${next.date}T12:00`).toLocaleDateString([], { weekday: "long" })}.</> : ""}</p>
      )}
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* Plan tab                                                           */
/* ------------------------------------------------------------------ */

export function PlanTab() {
  const { plan, activities } = appData.use();
  const fit = useFitness();
  const [editing, setEditing] = useState(!plan);
  const defaultDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 84);
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7)); // a Saturday
    return dayKey(d.getTime());
  };
  const [race, setRace] = useState<RaceKey>(plan?.goal.race ?? "half");
  const [raceDate, setRaceDate] = useState(plan?.goal.raceDate ?? defaultDate());
  const [days, setDays] = useState<3 | 4 | 5 | 6>(plan?.goal.daysPerWeek ?? 4);
  const weekly = recentWeeklyKm(activities);
  const vdot = fit?.vdot ?? 40;
  const create = async () => {
    await appData.savePlan(generatePlan({ race, raceDate, daysPerWeek: days, currentWeeklyKm: weekly, vdot, createdAt: Date.now() }));
    setEditing(false);
  };

  if (editing || !plan) {
    const weeksOut = Math.round((new Date(`${raceDate}T12:00`).getTime() - Date.now()) / (7 * 864e5));
    return (
      <div className="grid cols-2">
        <Section title="Build your plan">
          <div className="stack">
            <div>
              <div className="tiny muted" style={{ fontWeight: 600, marginBottom: 6 }}>Goal race</div>
              <div className="seg-btns">{RACES.map((r) => <button key={r.key} className={race === r.key ? "on" : ""} onClick={() => setRace(r.key)}>{r.label}</button>)}</div>
            </div>
            <div className="grid cols-2">
              <label className="field"><span>Race date</span><input id="plan-date" type="date" value={raceDate} min={dayKey(Date.now() + 28 * 864e5)} onChange={(e) => setRaceDate(e.target.value)} /></label>
              <label className="field"><span>Runs per week</span>
                <select id="plan-days" value={days} onChange={(e) => setDays(Number(e.target.value) as 3 | 4 | 5 | 6)}>{[3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} runs</option>)}</select>
              </label>
            </div>
            <div className="kv">
              <div><div className="tiny muted">Weeks to race</div><div className="metric-v">{Math.max(0, weeksOut)}</div></div>
              <div><div className="tiny muted">Current volume</div><div className="metric-v">{weekly} km/wk</div></div>
              <div><div className="tiny muted">Fitness (VDOT)</div><div className="metric-v">{vdot.toFixed(1)}</div></div>
              <div><div className="tiny muted">Predicted now</div><div className="metric-v">{fmtTime(predictTime(vdot, RACES.find((r) => r.key === race)!.m))}</div></div>
            </div>
            {weeksOut < 4 && <p className="small" style={{ color: "var(--warn)", margin: 0 }}>Pick a race at least 4 weeks away for a full build.</p>}
            <div className="row"><span className="spacer" />{plan && <button className="btn" onClick={() => setEditing(false)}>Cancel</button>}<button className="btn primary" disabled={weeksOut < 4} onClick={create}><Icon name="sparkle" size={16} /> Generate plan</button></div>
          </div>
        </Section>
        <Section title="How the plan works">
          <ol className="ol">
            <li><span><b>Periodised</b>: base, then build, peak and taper phases, with a cut-back week every fourth week.</span></li>
            <li><span><b>Safe ramp</b>: weekly volume rises by at most 10 % from your recent {weekly} km/week.</span></li>
            <li><span><b>Your paces</b>: every session uses training zones from your current fitness (VDOT {vdot.toFixed(1)}, {fit?.source ?? "default"}).</span></li>
            <li><span><b>Adapts daily</b>: on a red recovery day a hard session becomes an easy run; on yellow the main set is trimmed.</span></li>
            <li><span><b>Tracks itself</b>: runs you record or sync are matched to the plan automatically.</span></li>
          </ol>
        </Section>
      </div>
    );
  }

  const today = dayKey(Date.now());
  const statuses = plan.workouts.map((w) => ({ w, ...workoutStatus(w, activities, today) }));
  const past = statuses.filter((s) => s.w.date <= today && s.w.type !== "race");
  const done = past.filter((s) => s.status === "done").length;
  const goalRace = RACES.find((r) => r.key === plan.goal.race)!;
  const daysLeft = Math.max(0, Math.round((new Date(`${plan.goal.raceDate}T12:00`).getTime() - Date.now()) / 864e5));
  const currentWeek = plan.weeks.find((w) => w.start <= today && dayKey(new Date(`${w.start}T12:00`).getTime() + 6 * 864e5) >= today)?.week ?? 1;

  return (
    <div className="stack">
      <section className="card hero" style={{ ["--tint" as string]: "var(--accent)" }}>
        <div className="row wrap" style={{ gap: 24 }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div className="tiny muted" style={{ fontWeight: 700, letterSpacing: ".14em", textTransform: "uppercase" }}>Goal</div>
            <h2 style={{ fontSize: 34 }}>{goalRace.label} · {new Date(`${plan.goal.raceDate}T12:00`).toLocaleDateString([], { month: "long", day: "numeric" })}</h2>
            <div className="small muted">{plan.goal.daysPerWeek} runs/week · built from VDOT {plan.goal.vdot.toFixed(1)}</div>
          </div>
          <div className="stats">
            <Stat size="lg" k="Days to go" v={daysLeft} />
            <Stat size="lg" k="Predicted" v={fmtTime(plan.predicted)} />
            <Stat size="lg" k="Plan completed" v={past.length ? `${done}/${past.length}` : "Starts now"} />
          </div>
          <button className="btn" onClick={() => setEditing(true)}><Icon name="edit" size={15} /> Edit goal</button>
        </div>
      </section>

      <TodaysWorkout />

      <Section title="Weekly volume">
        <ResponsiveContainer width="100%" height={180}>
          <ComposedChart data={plan.weeks.map((w) => {
            const actual = activities.filter((a) => a.sport === "run" && dayKey(a.startTime) >= w.start && dayKey(a.startTime) <= dayKey(new Date(`${w.start}T12:00`).getTime() + 6 * 864e5)).reduce((s, a) => s + a.distance / 1000, 0);
            return { label: `W${w.week}`, plan: w.km, actual: w.start <= today ? Math.round(actual * 10) / 10 : undefined, phase: w.phase };
          })}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" />
            <YAxis width={30} />
            <Tooltip formatter={(v: number, n) => [`${v} km`, n === "plan" ? "Planned" : "Actual"]} labelFormatter={(l, p) => `${l} · ${p?.[0]?.payload?.phase ?? ""}`} />
            <ReferenceLine x={`W${currentWeek}`} stroke="var(--accent)" strokeDasharray="3 3" />
            <Bar dataKey="plan" name="Planned" fill="#4f8cff" fillOpacity={0.35} radius={[4, 4, 0, 0]} />
            <Line dataKey="actual" stroke="#ff5a1f" strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      </Section>

      {plan.weeks.filter((w) => w.week >= currentWeek - 1).slice(0, 4).map((wk) => (
        <Section key={wk.week} title={`Week ${wk.week} · ${wk.phase}`} right={<span className="pill">{wk.km} km{wk.week === currentWeek ? " · this week" : ""}</span>}>
          {statuses.filter((s) => s.w.week === wk.week).map(({ w, status, activity }) => (
            <div key={w.date} className="list-row" style={{ opacity: status === "missed" ? 0.55 : 1 }}>
              <div style={{ width: 54, textAlign: "center", flex: "none" }}>
                <div className="tiny muted" style={{ fontWeight: 700, textTransform: "uppercase" }}>{new Date(`${w.date}T12:00`).toLocaleDateString([], { weekday: "short" })}</div>
                <div style={{ font: "700 22px/1 var(--font-display)" }}>{new Date(`${w.date}T12:00`).getDate()}</div>
              </div>
              <span style={{ width: 4, alignSelf: "stretch", borderRadius: 4, background: TYPE_COLOR[w.type], flex: "none" }} />
              <div className="grow">
                <div className="title">{w.title} {w.key && <span className="pill on" style={{ fontSize: 10.5, padding: "1px 7px" }}>Key</span>}</div>
                <div className="tiny muted">{w.detail}</div>
              </div>
              <div style={{ textAlign: "right", flex: "none" }}>
                <div className="num" style={{ fontWeight: 700 }}>{w.distanceKm} km</div>
                {status !== "upcoming" && (
                  activity ? <Link to={`/activity/${encodeURIComponent(activity.id)}`} className={`pill ${status === "done" ? "good" : ""}`}>{STATUS_LABEL[status]}</Link>
                    : <span className={`pill ${status === "missed" ? "bad" : status === "today" ? "on" : ""}`}>{STATUS_LABEL[status]}</span>
                )}
              </div>
            </div>
          ))}
        </Section>
      ))}
      <div className="row"><span className="spacer" /><button className="btn ghost danger" onClick={() => appData.savePlan(undefined)}>Delete plan</button></div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Performance tab                                                    */
/* ------------------------------------------------------------------ */

export function PerformanceTab() {
  const { activities, profile } = appData.use();
  const fit = useFitness();
  const [range, setRange] = useState(90);
  const load = useMemo(() => loadSeries(dailyLoadMap(activities), range), [activities, range]);
  const last = load.at(-1);
  const zone = last?.acwr !== undefined ? acwrZone(last.acwr) : undefined;
  const weeks = useMemo(() => {
    const out: { label: string; monotony: number; strain: number; total: number }[] = [];
    const m = dailyLoadMap(activities);
    for (let w = 11; w >= 0; w--) {
      const days = Array.from({ length: 7 }, (_, i) => m.get(dayKey(Date.now() - (w * 7 + 6 - i) * 864e5)) ?? 0);
      const r = monotony(days);
      out.push({ label: new Date(Date.now() - (w * 7 + 6) * 864e5).toLocaleDateString([], { month: "short", day: "numeric" }), monotony: +r.monotony.toFixed(2), strain: Math.round(r.strain), total: Math.round(r.total) });
    }
    return out;
  }, [activities]);
  const ef = useMemo(() => {
    const pts = activities.filter((a) => a.sport === "run").map((a) => ({ t: a.startTime, ef: efficiencyFactor(a) })).filter((x): x is { t: number; ef: number } => x.ef !== undefined).sort((a, b) => a.t - b.t);
    return pts.map((p, i) => {
      const win = pts.slice(Math.max(0, i - 4), i + 1);
      return { t: p.t, ef: +p.ef.toFixed(3), trend: +(win.reduce((s, x) => s + x.ef, 0) / win.length).toFixed(3) };
    });
  }, [activities]);
  // Ignore the first 4 weeks of history, where the 28-day baseline is still filling up.
  const firstDay = activities.length ? dayKey(Math.min(...activities.map((a) => a.startTime)) + 28 * 864e5) : "";
  const loadShown = load.filter((d) => d.date >= firstDay);
  const u = profile.units;

  return (
    <div className="stack">
      <div className="grid cols-2">
        <Section title="Race predictor" right={fit && <span className="pill">VDOT {fit.vdot.toFixed(1)}</span>}>
          {fit ? (
            <>
              <table>
                <thead><tr><th>Race</th><th>Predicted</th><th>Pace</th><th>Riegel check</th></tr></thead>
                <tbody>
                  {RACES.map((r) => {
                    const t = predictTime(fit.vdot, r.m);
                    const rg = fit.basis ? riegel(fit.basis.time, fit.basis.distM, r.m) : undefined;
                    return (
                      <tr key={r.key}>
                        <td><b>{r.label}</b></td>
                        <td className="num" style={{ font: "700 20px var(--font-display)" }}>{fmtTime(t)}</td>
                        <td className="num muted">{f.pace(r.m, t, u)}</td>
                        <td className="num muted">{rg ? fmtTime(rg) : "–"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="tiny muted" style={{ marginBottom: 0 }}>
                {fit.basis ? <>Based on your best {f.distance(fit.basis.distM, u, 1)} in the last 90 days ({fmtTime(fit.basis.time)}, <Link to={`/activity/${encodeURIComponent(fit.basis.activityId)}`} style={{ color: "var(--accent)" }}>{new Date(fit.basis.date).toLocaleDateString()}</Link>). </> : <>Based on your VO₂max estimate. </>}
                Uses Daniels' VDOT model. Predictions assume training suited to the distance; long-race predictions from short efforts tend to be optimistic.
              </p>
            </>
          ) : <p className="muted small">Record a run of at least a mile to get predictions.</p>}
        </Section>
        <Section title="Training paces">
          {fit && (
            <table>
              <tbody>
                {paceZones(fit.vdot).map((z) => (
                  <tr key={z.key}>
                    <td style={{ width: 34 }}><span className="sport-chip" style={{ width: 26, height: 26, borderRadius: 8, color: "#fff", background: { E: "#34d399", M: "#c084fc", T: "#fbbf24", I: "#fb7185", R: "#ff5a1f" }[z.key], font: "800 13px var(--font-display)" }}>{z.key}</span></td>
                    <td><b>{z.name}</b><div className="tiny muted">{z.purpose}</div></td>
                    <td className="num" style={{ textAlign: "right", font: "600 18px var(--font-display)", whiteSpace: "nowrap" }}>{paceStr(z.range[1])}–{paceStr(z.range[0])} <span className="tiny muted" style={{ fontFamily: "var(--font)" }}>/km</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>
      </div>

      <Section title="Injury risk · acute:chronic load" right={<div className="seg-btns">{[30, 90, 180].map((d) => <button key={d} className={range === d ? "on" : ""} onClick={() => setRange(d)}>{d}d</button>)}</div>}>
        {last?.acwr !== undefined && zone && (
          <div className="row wrap" style={{ gap: 18, marginBottom: 10 }}>
            <div style={{ font: "700 46px/1 var(--font-display)", color: ACWR_COLOR[zone] }}>{last.acwr.toFixed(2)}</div>
            <div className="small" style={{ flex: 1, minWidth: 220 }}><b style={{ color: ACWR_COLOR[zone] }}>{ACWR_LABEL[zone].split(":")[0]}</b><span className="muted">: {ACWR_LABEL[zone].split(":")[1]}</span><div className="tiny muted">7-day load {last.acute.toFixed(0)}/day vs 28-day {last.chronic.toFixed(0)}/day</div></div>
          </div>
        )}
        <ResponsiveContainer width="100%" height={220}>
          <ComposedChart data={loadShown.map((d) => ({ ...d, label: new Date(`${d.date}T12:00`).toLocaleDateString([], { month: "short", day: "numeric" }), acwr: d.acwr !== undefined ? +d.acwr.toFixed(2) : undefined, load: Math.round(d.load) }))}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" minTickGap={28} />
            <YAxis yAxisId="r" width={32} domain={[0, 2]} ticks={[0, 0.8, 1.3, 1.5, 2]} />
            <YAxis yAxisId="l" orientation="right" width={34} />
            <Tooltip />
            <ReferenceArea yAxisId="r" y1={0.8} y2={1.3} fill="#22d37c" fillOpacity={0.08} />
            <ReferenceArea yAxisId="r" y1={1.5} y2={2} fill="#ff4d5e" fillOpacity={0.07} />
            <Bar yAxisId="l" dataKey="load" name="Daily load" fill="var(--ink-3)" opacity={0.35} />
            <Line yAxisId="r" dataKey="acwr" name="Load ratio" stroke="#ff9b3d" strokeWidth={2.5} dot={false} isAnimationActive={false} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
        <p className="tiny muted" style={{ marginBottom: 0 }}>Green band 0.8–1.3 is the sweet spot; above 1.5 (red) injury risk rises sharply in published sports-science data (Gabbett 2016). Load = heart-rate TRIMP, or perceived effort × duration.</p>
      </Section>

      <div className="grid cols-2">
        <Section title="Training monotony · 12 weeks">
          <ResponsiveContainer width="100%" height={200}>
            <ComposedChart data={weeks}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" minTickGap={16} />
              <YAxis yAxisId="m" width={28} domain={[0, 3]} />
              <YAxis yAxisId="s" orientation="right" width={40} />
              <Tooltip />
              <ReferenceLine yAxisId="m" y={2} stroke="#ff4d5e" strokeDasharray="4 4" />
              <Area yAxisId="s" dataKey="strain" name="Weekly strain" stroke="#4f8cff" fill="#4f8cff" fillOpacity={0.15} isAnimationActive={false} />
              <Line yAxisId="m" dataKey="monotony" name="Monotony" stroke="#fbbf24" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
          <p className="tiny muted" style={{ marginBottom: 0 }}>Monotony = average daily load ÷ its variation (Foster). Above 2 (dashed), the same load every day raises illness and overtraining risk. Mix hard and easy days.</p>
        </Section>
        <Section title="Aerobic efficiency">
          <ResponsiveContainer width="100%" height={200}>
            <ComposedChart data={ef}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t) => new Date(t).toLocaleDateString([], { month: "short", day: "numeric" })} />
              <YAxis width={40} domain={["dataMin - 0.03", "dataMax + 0.03"]} tickFormatter={(v) => v.toFixed(2)} />
              <Tooltip labelFormatter={(t) => new Date(t as number).toLocaleDateString()} formatter={(v: number, n) => [v.toFixed(3), n === "ef" ? "Run" : "5-run average"]} />
              <Line dataKey="ef" stroke="none" dot={{ r: 3.5, fill: "#34d399", strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive={false} />
              <Line dataKey="trend" stroke="#34d399" strokeWidth={2.5} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
          <p className="tiny muted" style={{ marginBottom: 0 }}>Efficiency factor = speed (m/min) ÷ average heart rate. An upward drift over weeks means you cover more ground per heartbeat, a sign of improving aerobic fitness.</p>
        </Section>
      </div>
    </div>
  );
}


/* ------------------------------------------------------------------ */
/* Coach insights (Home)                                              */
/* ------------------------------------------------------------------ */

export function CoachInsights({ limit = 4 }: { limit?: number }) {
  const { activities } = appData.use();
  const derived = useDerived();
  const insights = useMemo(() => {
    const load = loadSeries(dailyLoadMap(activities), 30);
    const weekAgo = Date.now() - 7 * 864e5;
    const prs = activities.filter((a) => a.startTime >= weekAgo).reduce((n, a) => n + derived.achievements(a).filter((x) => x.rank === 1 && x.kind !== "longest" && x.kind !== "climb").length, 0);
    return coachInsights(derived.body, activities, load, prs);
  }, [activities, derived]);
  if (!insights.length) return null;
  const tone = { good: "var(--good)", warn: "var(--warn)", info: "var(--strain)" } as const;
  return (
    <section className="card">
      <div className="card-head"><h3>Coach insights</h3><Icon name="sparkle" size={16} /></div>
      <div className="stack">
        {insights.slice(0, limit).map((i) => (
          <div key={i.title} className="row" style={{ alignItems: "flex-start", gap: 12 }}>
            <span className="sport-chip" style={{ color: tone[i.tone], background: `color-mix(in srgb, ${tone[i.tone]} 15%, transparent)` }}><Icon name={i.icon} size={16} /></span>
            <div style={{ minWidth: 0 }}><div style={{ fontWeight: 700, fontSize: 14 }}>{i.title}</div><div className="tiny muted">{i.detail}</div></div>
          </div>
        ))}
      </div>
    </section>
  );
}

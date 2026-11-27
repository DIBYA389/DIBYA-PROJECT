import { useMemo, useState } from "react";
import { Icon, Medal, SPORT_COLOR, SportIcon } from "../components/Icon";
import { Link, useParams } from "react-router-dom";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Dial, Section, Stat, Tabs } from "../components/ui";
import { PerformanceTab, PlanTab } from "./Coach";
import { estimateVo2max, fitnessAge } from "../lib/body";
import { challengeProgress, monthKey, monthLabel, trophyCase, weekStreak } from "../lib/challenges";
import * as f from "../lib/format";
import { BEST_EFFORT_DISTANCES, bestEfforts, dayKey, fitnessSeries } from "../lib/metrics";
import { SPORTS, type Sport } from "../lib/types";
import { appData } from "../state/app";
import { startOfWeek } from "./Feed";


export function Training() {
  const { tab = "overview" } = useParams();
  return (
    <div className="stack">
      <div className="row wrap"><h1>Progress</h1></div>
      <Tabs items={[{ to: "/progress", label: "Overview", end: true }, { to: "/progress/plan", label: "Training plan" }, { to: "/progress/performance", label: "Performance" }]} />
      {tab === "plan" ? <PlanTab /> : tab === "performance" ? <PerformanceTab /> : <ProgressOverview />}
    </div>
  );
}

function ProgressOverview() {
  const { activities, profile } = appData.use();
  const u = profile.units;
  const [range, setRange] = useState(90);

  const fitness = useMemo(() => fitnessSeries(activities, range), [activities, range]);
  const now = fitness.at(-1);

  const weeks = useMemo(() => {
    const out: Record<string, number | string>[] = [];
    const ws = startOfWeek();
    for (let i = 11; i >= 0; i--) {
      const start = ws - i * 7 * 864e5;
      const end = start + 7 * 864e5;
      const row: Record<string, number | string> = { week: new Date(start).toLocaleDateString([], { month: "short", day: "numeric" }) };
      for (const s of Object.keys(SPORTS) as Sport[]) row[s] = 0;
      for (const a of activities) if (a.startTime >= start && a.startTime < end) row[a.sport] = Number(((row[a.sport] as number) + a.distance / f.splitLength(u)).toFixed(1));
      out.push(row);
    }
    return out;
  }, [activities, u]);

  const prs = useMemo(() => {
    const best = new Map<number, { t: number; id: string; date: number }>();
    for (const a of activities) {
      if (a.sport !== "run" || !a.points.length) continue;
      for (const [d, t] of bestEfforts(a.points)) {
        const cur = best.get(d);
        if (!cur || t < cur.t) best.set(d, { t, id: a.id, date: a.startTime });
      }
    }
    return best;
  }, [activities]);

  const heat = useMemo(() => {
    const load = new Map<string, number>();
    for (const a of activities) load.set(dayKey(a.startTime), (load.get(dayKey(a.startTime)) ?? 0) + (a.load ?? a.movingTime / 60));
    const start = startOfWeek() - 19 * 7 * 864e5;
    const cells: { k: string; v: number; future: boolean }[] = [];
    for (let i = 0; i < 20 * 7; i++) {
      const t = start + i * 864e5 + 12 * 3600e3;
      cells.push({ k: dayKey(t), v: load.get(dayKey(t)) ?? 0, future: t > Date.now() });
    }
    return cells;
  }, [activities]);

  const totals = useMemo(() => {
    const y0 = new Date(new Date().getFullYear(), 0, 1).getTime();
    const by = new Map<Sport, { n: number; d: number; t: number; e: number }>();
    for (const a of activities) {
      if (a.startTime < y0) continue;
      const cur = by.get(a.sport) ?? { n: 0, d: 0, t: 0, e: 0 };
      by.set(a.sport, { n: cur.n + 1, d: cur.d + a.distance, t: cur.t + a.movingTime, e: cur.e + a.elevationGain });
    }
    return by;
  }, [activities]);

  const formLabel = !now ? "" : now.form > 5 ? "Fresh" : now.form > -10 ? "Neutral" : now.form > -30 ? "Productive" : "Overreaching";

  if (!activities.length) {
    return <div className="card empty"><div className="empty-icon"><Icon name="chart" size={30} /></div><h2>No training yet</h2><p className="muted">Record or sync activities to see fitness, fatigue and form.</p><Link className="btn primary" to="/record">Record</Link></div>;
  }

  return (
    <div className="stack">
      <ProgressHeader />
      <Challenges />
      <Section
        title="Fitness & freshness"
        right={<div className="row">{[30, 90, 180].map((r) => <button key={r} className={`btn ${range === r ? "primary" : ""}`} onClick={() => setRange(r)}>{r}d</button>)}</div>}
      >
        <div className="stats" style={{ marginBottom: 8 }}>
          <Stat size="lg" k="Fitness (CTL)" v={now?.fitness.toFixed(0)} />
          <Stat size="lg" k="Fatigue (ATL)" v={now?.fatigue.toFixed(0)} />
          <Stat size="lg" k="Form (TSB)" v={<span style={{ color: (now?.form ?? 0) >= 0 ? "var(--good)" : "var(--warn)" }}>{now && (now.form >= 0 ? "+" : "")}{now?.form.toFixed(0)} <span className="small">{formLabel}</span></span>} />
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={fitness.map((d) => ({ ...d, label: new Date(`${d.date}T12:00`).toLocaleDateString([], { month: "short", day: "numeric" }), fitness: +d.fitness.toFixed(1), fatigue: +d.fatigue.toFixed(1), form: +d.form.toFixed(1) }))}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" minTickGap={30} />
            <YAxis yAxisId="l" width={34} />
            <YAxis yAxisId="r" orientation="right" width={34} />
            <Tooltip />
            <Legend />
            <Bar yAxisId="r" dataKey="load" name="Daily effort" fill="var(--ink-3)" opacity={0.45} />
            <Area yAxisId="l" dataKey="fitness" name="Fitness" stroke="#2563eb" fill="#2563eb" fillOpacity={0.12} strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line yAxisId="l" dataKey="fatigue" name="Fatigue" stroke="#7c3aed" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            <Line yAxisId="l" dataKey="form" name="Form" stroke="#fc5200" strokeWidth={1.5} dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
        <p className="tiny muted" style={{ marginBottom: 0 }}>Effort = Banister TRIMP from heart rate. Fitness and fatigue are 42- and 7-day exponentially weighted loads; form is yesterday's fitness minus fatigue.</p>
      </Section>

      <div className="grid cols-2">
        <Section title={`Weekly distance (${f.distUnit(u)})`}>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={weeks}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="week" minTickGap={10} />
              <YAxis width={32} />
              <Tooltip />
              {(Object.keys(SPORTS) as Sport[]).filter((s) => s !== "workout").map((s, i, arr) => (
                <Bar key={s} dataKey={s} name={SPORTS[s].label} stackId="w" fill={SPORT_COLOR[s]} radius={i === arr.length - 1 ? [3, 3, 0, 0] : undefined} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </Section>

        <Section title="Training log · 20 weeks">
          <div className="heat" role="img" aria-label="Daily training load heatmap">
            {heat.map((c) => {
              const lvl = c.v === 0 ? 0 : c.v < 40 ? 0.3 : c.v < 80 ? 0.55 : c.v < 140 ? 0.8 : 1;
              return <i key={c.k} title={`${c.k}: ${Math.round(c.v)} effort`} style={c.future ? { opacity: 0.2 } : lvl ? { background: `rgba(252,82,0,${lvl})`, borderColor: "transparent" } : undefined} />;
            })}
          </div>
          <div className="row tiny muted" style={{ marginTop: 6 }}>Less <i className="dot" style={{ background: "rgba(252,82,0,.3)" }} /><i className="dot" style={{ background: "rgba(252,82,0,.55)" }} /><i className="dot" style={{ background: "rgba(252,82,0,.8)" }} /><i className="dot" style={{ background: "#fc5200" }} /> More</div>
          <h3 style={{ marginTop: 16 }}>Year to date</h3>
          <table>
            <thead><tr><th>Sport</th><th>Count</th><th>Distance</th><th>Time</th><th>Elev</th></tr></thead>
            <tbody>
              {[...totals].map(([s, t]) => (
                <tr key={s}><td><span className="row"><SportIcon sport={s} chip size={15} /> {SPORTS[s].label}</span></td><td>{t.n}</td><td>{f.distance(t.d, u, 0)}</td><td>{f.durationWords(t.t)}</td><td>{f.elevation(t.e, u)}</td></tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <Section title="Running personal records">
        {prs.size ? (
          <table>
            <thead><tr><th>Distance</th><th>Time</th><th>Pace</th><th>Date</th></tr></thead>
            <tbody>
              {BEST_EFFORT_DISTANCES.filter((d) => prs.has(d.m)).map((d) => {
                const pr = prs.get(d.m)!;
                return (
                  <tr key={d.m}>
                    <td><span className="row"><Medal rank={1} /> {d.label}</span></td>
                    <td><b>{f.duration(pr.t)}</b></td>
                    <td className="muted">{f.pace(d.m, pr.t, u)}</td>
                    <td><Link to={`/activity/${encodeURIComponent(pr.id)}`} style={{ color: "var(--accent)" }}>{new Date(pr.date).toLocaleDateString()}</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="muted small">Record a GPS run to set your first records.</p>}
      </Section>
      <TrophyCase />
    </div>
  );
}

function ProgressHeader() {
  const { activities, profile } = appData.use();
  const vo2 = useMemo(() => estimateVo2max(activities, profile), [activities, profile]);
  const age = new Date().getFullYear() - profile.birthYear;
  const fAge = fitnessAge(vo2.value, profile.sex);
  const streak = weekStreak(activities);
  return (
    <div className="grid cols-3">
      <div className="card row" style={{ gap: 16 }}>
        <Dial size={110} label="VO₂max" value={vo2.value} max={70} display={vo2.value.toFixed(0)} color="#0ea5e9" />
        <div className="small"><b>Estimated VO₂max</b><div className="muted tiny">ml/kg/min, {vo2.method}</div></div>
      </div>
      <div className="card row" style={{ gap: 16 }}>
        <div style={{ fontSize: 44, fontWeight: 800, color: fAge <= age ? "var(--good)" : "var(--warn)", minWidth: 70, textAlign: "center" }}>{fAge}</div>
        <div className="small"><b>Fitness age</b>: {fAge <= age ? `${age - fAge} years younger` : `${fAge - age} years older`} than your age ({age})<div className="muted tiny">compared with population VO₂max norms</div></div>
      </div>
      <div className="card row" style={{ gap: 16 }}>
        <div style={{ fontSize: 44, fontWeight: 800, color: "var(--accent)", minWidth: 70, textAlign: "center" }}>{streak}</div>
        <div className="small"><b>Week streak</b><div className="muted tiny">consecutive weeks with at least one activity</div></div>
      </div>
    </div>
  );
}

function Challenges() {
  const { activities, daily } = appData.use();
  const month = monthKey(Date.now());
  const list = challengeProgress(month, activities, daily);
  const daysLeft = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() - new Date().getDate();
  return (
    <Section title={`${monthLabel(month)} challenges`} right={<span className="pill">{daysLeft} days left</span>}>
      <div className="grid cols-4">
        {list.map((c) => (
          <div key={c.def.id} className="trophy" style={{ alignItems: "stretch", textAlign: "left", opacity: c.done ? 1 : 0.95 }}>
            <div className="row"><span className={`badge-disc ${c.done ? "" : "off"}`} style={{ width: 36, height: 36, borderRadius: 12 }}><Icon name={c.def.badge} size={18} /></span><b className="small">{c.def.name}</b></div>
            <div className="tiny muted">{c.def.description}</div>
            <div className="progress"><div style={{ width: `${c.pct}%`, background: c.done ? "var(--good)" : undefined }} /></div>
            <div className="tiny"><b>{c.def.unit === "run" ? (c.done ? "Done" : "Not yet") : `${c.value.toFixed(c.def.unit === "h" ? 1 : 0)} / ${c.def.target} ${c.def.unit}`}</b>{c.done && " ✓"}</div>
          </div>
        ))}
      </div>
    </Section>
  );
}

function TrophyCase() {
  const { activities, daily } = appData.use();
  const trophies = useMemo(() => trophyCase(activities, daily), [activities, daily]);
  return (
    <Section title="Trophy case" right={<span className="pill">{trophies.length} earned</span>}>
      {trophies.length ? (
        <div className="trophies">
          {trophies.map((t) => (
            <div key={`${t.month}-${t.def.id}`} className="trophy" title={t.def.description}>
              <span className="badge-disc"><Icon name={t.def.badge} size={22} /></span>
              <b className="tiny">{t.def.name}</b>
              <span className="tiny muted">{monthLabel(t.month)}</span>
            </div>
          ))}
        </div>
      ) : <p className="muted small">Complete a monthly challenge to earn your first trophy.</p>}
    </Section>
  );
}

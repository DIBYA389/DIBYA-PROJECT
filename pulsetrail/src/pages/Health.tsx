import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Ring, Section, Stat, useLiveHr, useZones } from "../components/ui";
import * as f from "../lib/format";
import { dayKey, fitnessSeries, readiness, zoneOf } from "../lib/metrics";
import { appData } from "../state/app";

const shortDate = (k: string) => new Date(`${k}T12:00`).toLocaleDateString([], { month: "short", day: "numeric" });

export function Health() {
  const { daily, activities, profile } = appData.use();
  const { hrNow, hrSource, history, liveHrv, fresh } = useLiveHr();
  const zones = useZones();
  const todayKey = dayKey(Date.now());
  const today = daily.find((d) => d.date === todayKey);
  const latestSleep = [...daily].reverse().find((d) => d.sleep);
  const form = useMemo(() => fitnessSeries(activities, 1).at(-1)?.form ?? 0, [activities]);
  const ready = readiness(today, daily.filter((d) => d.date !== todayKey), form);
  const last14 = daily.slice(-14);
  const last30 = daily.slice(-30);
  const hrSeries = history.map((h) => ({ t: h.t, hr: h.hr }));
  const z = hrNow !== undefined ? zoneOf(hrNow, zones) : 0;
  const avg = (xs: (number | undefined)[]) => {
    const v = xs.filter((x): x is number => x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
  };
  const rhrAvg = avg(last30.map((d) => d.restingHr));
  const hrvAvg = avg(last30.map((d) => d.hrv));

  return (
    <div className="stack">
      <div className="grid cols-2">
        <Section
          title="Live heart rate"
          right={fresh ? <span className="pill on"><span className="dot live" /> {hrSource === "google" ? "Google Health (near-live)" : hrSource === "ble" ? "Bluetooth" : "Simulator"}</span> : <Link to="/devices" className="pill">Connect a device →</Link>}
        >
          <div className="row" style={{ alignItems: "flex-end", gap: 24 }}>
            <div className="stat xl">
              <div className="v num" style={{ color: z ? zones[z - 1].color : "var(--ink-3)" }}>{hrNow ?? "–"}<span className="small muted"> bpm</span></div>
            </div>
            <div className="stats">
              <Stat k="Zone" v={z ? `Z${z} ${zones[z - 1].name}` : "–"} />
              <Stat k="Live HRV (RMSSD)" v={liveHrv ? `${Math.round(liveHrv)} ms` : "–"} />
            </div>
          </div>
          <ResponsiveContainer width="100%" height={140}>
            <LineChart data={hrSeries} margin={{ top: 10, right: 4, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} tickCount={5} />
              <YAxis domain={["dataMin - 5", "dataMax + 5"]} width={32} />
              {hrSeries.length > 1 && zones.slice(1).map((zn) => <ReferenceLine key={zn.index} y={zn.min} stroke={zn.color} strokeDasharray="3 3" ifOverflow="hidden" />)}
              <Line dataKey="hr" stroke="#e03e2d" dot={false} strokeWidth={2} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
          {!hrSeries.length && <p className="small muted">Live readings appear here once a Bluetooth HR source, Google Health polling, or the simulator is running.</p>}
        </Section>

        <Section title="Readiness" right={<span className="pill">{ready.label}</span>}>
          <div className="row" style={{ gap: 20, alignItems: "flex-start" }}>
            <Ring value={ready.score} max={100} size={130} stroke={13} color={ready.score >= 70 ? "var(--good)" : ready.score >= 50 ? "var(--warn)" : "var(--bad)"}>
              <div><div style={{ fontSize: 36, fontWeight: 800 }}>{ready.score}</div><div className="tiny muted">/ 100</div></div>
            </Ring>
            <table>
              <tbody>
                {ready.factors.map((x) => (
                  <tr key={x.name}>
                    <td><b>{x.name}</b><div className="tiny muted">{x.detail}</div></td>
                    <td style={{ textAlign: "right", color: x.impact >= 0 ? "var(--good)" : "var(--bad)", fontWeight: 700 }}>{x.impact >= 0 ? "+" : ""}{x.impact.toFixed(0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tiny muted" style={{ marginBottom: 0 }}>Baseline = your trailing 30 days. Score blends HRV, resting HR, sleep and training form (TSB). Not medical advice.</p>
        </Section>
      </div>

      <div className="grid cols-4">
        <div className="card"><Stat k="Steps today" v={(today?.steps ?? 0).toLocaleString()} /><div className="progress" style={{ marginTop: 8 }}><div style={{ width: `${Math.min(100, ((today?.steps ?? 0) / profile.dailyStepGoal) * 100)}%`, background: "var(--good)" }} /></div></div>
        <div className="card"><Stat k="SpO₂" v={today?.spo2 ? `${today.spo2}%` : "–"} /><div className="tiny muted">overnight average</div></div>
        <div className="card"><Stat k="Breathing rate" v={today?.respiratoryRate ? `${today.respiratoryRate} br/min` : "–"} /><div className="tiny muted">during sleep</div></div>
        <div className="card"><Stat k="Skin temp" v={today?.skinTempDelta !== undefined ? `${today.skinTempDelta > 0 ? "+" : ""}${today.skinTempDelta.toFixed(1)} °C` : "–"} /><div className="tiny muted">vs personal baseline</div></div>
      </div>

      <div className="grid cols-2">
        <Section title="Sleep" right={latestSleep?.sleep && <span className="pill">{f.durationWords(latestSleep.sleep.minutesAsleep * 60)} last night</span>}>
          {latestSleep?.sleep ? (
            <>
              <div className="zonebar" style={{ height: 14 }}>
                {(["deep", "light", "rem", "awake"] as const).map((k) => {
                  const st = latestSleep.sleep!.stages;
                  const tot = st.deep + st.light + st.rem + st.awake || 1;
                  return <div key={k} style={{ width: `${(st[k] / tot) * 100}%`, background: `var(--${k})` }} title={`${k}: ${st[k]} min`} />;
                })}
              </div>
              <div className="stats" style={{ margin: "10px 0" }}>
                {(["deep", "light", "rem", "awake"] as const).map((k) => (
                  <Stat key={k} k={<><span className="dot" style={{ background: `var(--${k})` }} /> {k.toUpperCase()}</>} v={f.durationWords(latestSleep.sleep!.stages[k] * 60)} />
                ))}
              </div>
              <ResponsiveContainer width="100%" height={170}>
                <BarChart data={last14.filter((d) => d.sleep).map((d) => ({ date: shortDate(d.date), ...d.sleep!.stages }))}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="date" />
                  <YAxis width={32} tickFormatter={(m) => `${Math.round(m / 60)}h`} />
                  <Tooltip formatter={(v: number, n) => [f.durationWords(v * 60), String(n)]} />
                  <Bar dataKey="deep" stackId="s" fill="#3b4cca" />
                  <Bar dataKey="light" stackId="s" fill="#7f9cf5" />
                  <Bar dataKey="rem" stackId="s" fill="#b794f4" />
                  <Bar dataKey="awake" stackId="s" fill="#f6ad55" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </>
          ) : <p className="muted small">No sleep data yet. Sync from Google Health to see sleep stages.</p>}
        </Section>

        <Section title="Steps · 14 days">
          <ResponsiveContainer width="100%" height={250}>
            <BarChart data={last14.map((d) => ({ date: shortDate(d.date), steps: d.steps ?? 0 }))}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" />
              <YAxis width={40} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
              <Tooltip formatter={(v: number) => [v.toLocaleString(), "Steps"]} />
              {last14.length > 0 && <ReferenceLine y={profile.dailyStepGoal} stroke="#1f9d55" strokeDasharray="4 4" />}
              <Bar dataKey="steps" fill="#1f9d55" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Section>

        <Section title="Resting heart rate · 30 days" right={rhrAvg && <span className="pill">avg {rhrAvg.toFixed(0)} bpm</span>}>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={last30.map((d) => ({ date: shortDate(d.date), v: d.restingHr }))}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" minTickGap={24} />
              <YAxis domain={["dataMin - 3", "dataMax + 3"]} width={32} />
              <Tooltip formatter={(v) => [`${v} bpm`, "Resting HR"]} />
              <Line dataKey="v" stroke="#e03e2d" strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </Section>

        <Section title="Heart-rate variability · 30 days" right={hrvAvg && <span className="pill">avg {hrvAvg.toFixed(0)} ms</span>}>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={last30.map((d) => ({ date: shortDate(d.date), v: d.hrv }))}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" minTickGap={24} />
              <YAxis domain={["dataMin - 5", "dataMax + 5"]} width={32} />
              <Tooltip formatter={(v) => [`${v} ms`, "HRV (RMSSD)"]} />
              {hrvAvg && <ReferenceLine y={hrvAvg} stroke="var(--ink-3)" strokeDasharray="4 4" />}
              <Line dataKey="v" stroke="#7c3aed" strokeWidth={2} dot={{ r: 2 }} connectNulls isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </Section>
      </div>
    </div>
  );
}

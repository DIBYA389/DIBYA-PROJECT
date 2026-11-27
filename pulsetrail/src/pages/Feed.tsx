import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ActivityCard, Ring, Stat, useLiveHr, useZones } from "../components/ui";
import { store } from "../lib/db";
import { generateDemo } from "../lib/demo";
import * as f from "../lib/format";
import { dayKey, fitnessSeries, readiness, zoneOf } from "../lib/metrics";
import { appData } from "../state/app";

export function startOfWeek(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return d.getTime();
}

export async function loadDemo() {
  const { activities, daily } = generateDemo(appData.get().profile);
  try {
    await store.putActivities(activities);
    await store.mergeDaily(daily);
    await appData.reload();
  } catch {
    appData.set({ activities: [...activities].reverse(), daily, loaded: true });
  }
}

export function Feed() {
  const { activities, daily, profile, loaded } = appData.use();
  const u = profile.units;
  const weekStart = startOfWeek();
  const week = activities.filter((a) => a.startTime >= weekStart);
  const weekDist = week.reduce((s, a) => s + a.distance, 0);
  const goalM = profile.weeklyGoalKm * 1000;
  const today = daily.find((d) => d.date === dayKey(Date.now()));
  const form = useMemo(() => fitnessSeries(activities, 1).at(-1)?.form ?? 0, [activities]);
  const ready = readiness(today, daily.filter((d) => d.date !== today?.date), form);
  const { hrNow, hrSource } = useLiveHr();
  const zones = useZones();

  if (!loaded) return null;

  return (
    <div className="layout-feed">
      <aside className="left">
        <div className="card" style={{ textAlign: "center" }}>
          <div className="avatar" style={{ width: 64, height: 64, fontSize: 22, margin: "0 auto 8px" }}>
            {profile.name.split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase()}
          </div>
          <h2>{profile.name}</h2>
          <div className="row" style={{ justifyContent: "space-around", marginTop: 12 }}>
            <Stat k="Activities" v={activities.length} />
            <Stat k="This week" v={week.length} />
          </div>
        </div>
        <div className="card">
          <h3>This week</h3>
          <div className="stat lg" style={{ marginTop: 8 }}><div className="v">{f.distance(weekDist, u, 1)}</div></div>
          <div className="progress" style={{ margin: "8px 0 4px" }}><div style={{ width: `${Math.min(100, (weekDist / goalM) * 100)}%` }} /></div>
          <div className="tiny muted">Goal {f.distance(goalM, u, 0)} · {f.durationWords(week.reduce((s, a) => s + a.movingTime, 0))} moving</div>
        </div>
      </aside>

      <div className="stack">
        {activities.length === 0 ? (
          <div className="card empty">
            <div className="big">🏁</div>
            <h2>Your feed is empty</h2>
            <p className="muted">Record an activity, connect your Fitbit through Google Health, or explore with demo data.</p>
            <div className="row wrap" style={{ justifyContent: "center" }}>
              <Link to="/record" className="btn primary">Record an activity</Link>
              <Link to="/devices" className="btn">Connect devices</Link>
              <button className="btn" onClick={loadDemo}>Load demo data</button>
            </div>
          </div>
        ) : (
          activities.slice(0, 30).map((a) => <ActivityCard key={a.id} a={a} />)
        )}
      </div>

      {(activities.length > 0 || daily.length > 0 || hrNow !== undefined) && (
      <aside className="right stack">
        <Link to="/health" className="card" style={{ display: "block" }}>
          <div className="card-head"><h3>Readiness</h3><span className="pill">{ready.label}</span></div>
          <div className="row" style={{ gap: 16 }}>
            <Ring value={ready.score} max={100} size={96} stroke={10}>
              <div><div style={{ fontSize: 26, fontWeight: 800 }}>{ready.score}</div></div>
            </Ring>
            <div className="small">
              {ready.factors.slice(0, 3).map((x) => (
                <div key={x.name}><b style={{ color: x.impact >= 0 ? "var(--good)" : "var(--bad)" }}>{x.impact >= 0 ? "▲" : "▼"}</b> {x.name}</div>
              ))}
            </div>
          </div>
        </Link>
        <Link to="/health" className="card" style={{ display: "block" }}>
          <div className="card-head">
            <h3>Heart rate</h3>
            {hrNow !== undefined ? <span className="pill on"><span className="dot live" /> Live · {hrSource}</span> : <span className="pill">Not connected</span>}
          </div>
          {hrNow !== undefined ? (
            <div className="stat xl"><div className="v" style={{ color: zones[zoneOf(hrNow, zones) - 1]?.color }}>{hrNow}<span className="small muted"> bpm</span></div></div>
          ) : (
            <div className="small muted">Pair a Bluetooth HR device or start the simulator on the <u>Devices</u> page.</div>
          )}
        </Link>
        <div className="card">
          <div className="card-head"><h3>Today</h3></div>
          <div className="row" style={{ gap: 16 }}>
            <Ring value={today?.steps ?? 0} max={profile.dailyStepGoal} size={88} stroke={9} color="var(--good)">
              <div className="tiny"><b style={{ fontSize: 15 }}>{(today?.steps ?? 0).toLocaleString()}</b><br />steps</div>
            </Ring>
            <div className="grid cols-2 keep" style={{ flex: 1 }}>
              <Stat k="Active min" v={today?.activeMinutes ?? "–"} />
              <Stat k="Resting HR" v={today?.restingHr ?? "–"} />
              <Stat k="HRV" v={today?.hrv ? `${today.hrv} ms` : "–"} />
              <Stat k="Sleep" v={today?.sleep ? f.durationWords(today.sleep.minutesAsleep * 60) : "–"} />
            </div>
          </div>
        </div>
      </aside>
      )}
    </div>
  );
}

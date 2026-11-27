import { useState } from "react";
import { Icon, SportIcon } from "../components/Icon";
import { Link } from "react-router-dom";
import { MedalBadge, Stat, TrackThumb, primaryStats, useLiveHr, useZones } from "../components/ui";
import { activityLoad, strainFromLoad } from "../lib/body";
import { challengeProgress, monthKey, weekStreak } from "../lib/challenges";
import { store } from "../lib/db";
import { generateDemo } from "../lib/demo";
import * as f from "../lib/format";
import { zoneOf } from "../lib/metrics";
import { SPORTS, type Activity } from "../lib/types";
import { appData } from "../state/app";
import { useDerived } from "../state/derived";
import { STRAIN_COLOR, TodayMini } from "./Today";
import { CoachInsights, TodaysWorkout } from "./Coach";

export function startOfWeek(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return d.getTime();
}

export async function loadDemo() {
  const demo = generateDemo(appData.get().profile);
  try {
    await store.putActivities(demo.activities);
    await store.mergeDaily(demo.daily);
    await store.putMany("journal", demo.journal);
    await store.putMany("gear", demo.gear);
    await store.putMany("routes", demo.routes);
    await store.putMany("segments", demo.segments);
    await appData.reload();
  } catch {
    // Storage unavailable: hold the demo in memory for this session.
    appData.set({ activities: [...demo.activities].reverse(), daily: demo.daily, journal: demo.journal, gear: demo.gear, routes: demo.routes, segments: demo.segments, loaded: true });
  }
}

export function ActivityCard({ a }: { a: Activity }) {
  const { profile, gear } = appData.use();
  const derived = useDerived();
  const [kudos, setKudos] = useState(a.kudos ?? 0);
  const [gave, setGave] = useState(false);
  const initials = profile.name.split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
  const ach = derived.achievements(a);
  const g = gear.find((x) => x.id === a.gearId);
  const link = `/activity/${encodeURIComponent(a.id)}`;
  return (
    <article className="card act-card">
      <div className="body">
        <div className="who">
          <div className="avatar">{initials || "A"}</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700 }}>{profile.name}</div>
            <div className="tiny muted">
              {SPORTS[a.sport].label} · {f.relativeDay(a.startTime)}
              {a.source === "google-health" && " · via Fitbit"}
              {g && ` · ${g.name}`}
              {a.source === "demo" && " · demo"}
            </div>
          </div>
        </div>
        <div className="row" style={{ gap: 10, alignItems: "center" }}>
          <SportIcon sport={a.sport} chip />
          <Link to={link} className="title" style={{ display: "block", margin: "6px 0" }}>{a.name}</Link>
        </div>
        {a.notes && <p className="small" style={{ margin: "-4px 0 10px" }}>{a.notes}</p>}
        <div className="stats">
          {primaryStats(a, profile.units).map(([k, v]) => <Stat key={k} k={k} v={v} />)}
          <Stat k="Strain" v={<span style={{ color: STRAIN_COLOR }}>{strainFromLoad(activityLoad(a)).toFixed(1)}</span>} />
        </div>
        {ach.length > 0 && (
          <div className="row wrap small" style={{ marginTop: 10 }}>
            {ach.slice(0, 3).map((x, i) => <span key={i} className="ach"><MedalBadge rank={x.rank} /> {x.label}</span>)}
            {ach.length > 3 && <Link to={link} className="tiny muted">+{ach.length - 3} more</Link>}
          </div>
        )}
      </div>
      <Link to={link}><TrackThumb a={a} /></Link>
      <div className="foot">
        <button className={`btn ghost small kudos ${gave ? "on" : ""}`} onClick={() => { if (!gave) { setGave(true); setKudos(kudos + 1); } }} aria-pressed={gave}><Icon name="thumb" size={16} /> {kudos} kudos</button>
        <span className="spacer" />
        <Link className="btn ghost small" to={link}>Analysis →</Link>
      </div>
    </article>
  );
}

export function Feed() {
  const { activities, daily, profile, loaded } = appData.use();
  const u = profile.units;
  const weekStart = startOfWeek();
  const week = activities.filter((a) => a.startTime >= weekStart);
  const weekDist = week.reduce((s, a) => s + a.distance, 0);
  const goalM = profile.weeklyGoalKm * 1000;
  const { hrNow, hrSource } = useLiveHr();
  const zones = useZones();
  const challenges = challengeProgress(monthKey(Date.now()), activities, daily).filter((c) => !c.done).sort((a, b) => b.pct - a.pct).slice(0, 3);
  const [shown, setShown] = useState(15);

  if (!loaded) return null;

  // Last 7 days, one bar per day, for the weekly snapshot.
  const days = Array.from({ length: 7 }, (_, i) => {
    const start = weekStart + i * 864e5;
    return { label: "MTWTFSS"[i], m: activities.filter((a) => a.startTime >= start && a.startTime < start + 864e5).reduce((s, a) => s + a.distance, 0) };
  });
  const maxDay = Math.max(1, ...days.map((d) => d.m));

  return (
    <div className="layout-feed">
      <aside className="left stack">
        <div className="card" style={{ textAlign: "center" }}>
          <Link to="/you" className="avatar" style={{ width: 64, height: 64, fontSize: 22, margin: "0 auto 8px" }}>
            {profile.name.split(/\s+/).map((x) => x[0]).join("").slice(0, 2).toUpperCase()}
          </Link>
          <h2>{profile.name}</h2>
          <div className="row" style={{ justifyContent: "space-around", marginTop: 12 }}>
            <Stat k="Activities" v={activities.length} />
            <Stat k="Week streak" v={weekStreak(activities)} />
          </div>
        </div>
        <div className="card">
          <h3>This week</h3>
          <div className="stat lg" style={{ marginTop: 8 }}><div className="v">{f.distance(weekDist, u, 1)}</div></div>
          <div className="row" style={{ alignItems: "flex-end", gap: 6, height: 54, margin: "10px 0 4px" }} aria-label="Distance per day this week">
            {days.map((d, i) => (
              <div key={i} style={{ flex: 1, textAlign: "center" }}>
                <div style={{ height: Math.max(3, (d.m / maxDay) * 40), background: d.m ? "var(--accent)" : "var(--line)", borderRadius: 3 }} />
                <div className="tiny muted">{d.label}</div>
              </div>
            ))}
          </div>
          <div className="progress" style={{ margin: "8px 0 4px" }}><div style={{ width: `${Math.min(100, (weekDist / goalM) * 100)}%` }} /></div>
          <div className="tiny muted">Goal {f.distance(goalM, u, 0)} · {f.durationWords(week.reduce((s, a) => s + a.movingTime, 0))} moving</div>
        </div>
      </aside>

      <div className="stack">
        {activities.length === 0 ? (
          <div className="card empty">
            <div className="empty-icon"><Icon name="flag" size={30} /></div>
            <h2>Your feed is empty</h2>
            <p className="muted">Record an activity, connect your Fitbit through Google Health, or explore with demo data.</p>
            <div className="row wrap" style={{ justifyContent: "center" }}>
              <Link to="/record" className="btn primary">Record an activity</Link>
              <Link to="/devices" className="btn">Connect devices</Link>
              <button className="btn" onClick={loadDemo}>Load demo data</button>
            </div>
          </div>
        ) : (
          <>
            {activities.slice(0, shown).map((a) => <ActivityCard key={a.id} a={a} />)}
            {shown < activities.length && <button className="btn" onClick={() => setShown(shown + 15)}>Show more</button>}
          </>
        )}
      </div>

      {(activities.length > 0 || daily.length > 0 || hrNow !== undefined) && (
        <aside className="right stack">
          <TodayMini />
          <TodaysWorkout compact />
          <CoachInsights />
          {hrNow !== undefined && (
            <Link to="/today" className="card" style={{ display: "block" }}>
              <div className="card-head"><h3>Heart rate</h3><span className="pill on"><span className="dot live" /> {hrSource}</span></div>
              <div className="stat xl"><div className="v" style={{ color: zones[zoneOf(hrNow, zones) - 1]?.color }}>{hrNow}<span className="small muted"> bpm</span></div></div>
            </Link>
          )}
          {challenges.length > 0 && (
            <Link to="/progress" className="card" style={{ display: "block" }}>
              <div className="card-head"><h3>Challenges</h3><span className="tiny muted">All →</span></div>
              <div className="stack">
                {challenges.map((c) => (
                  <div key={c.def.id}>
                    <div className="row small"><Icon name={c.def.badge} size={16} /><b>{c.def.name}</b><span className="spacer" /><span className="tiny muted">{Math.round(c.pct)}%</span></div>
                    <div className="progress" style={{ marginTop: 4 }}><div style={{ width: `${c.pct}%` }} /></div>
                  </div>
                ))}
              </div>
            </Link>
          )}
        </aside>
      )}
    </div>
  );
}

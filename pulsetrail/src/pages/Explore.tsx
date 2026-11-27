import { useMemo, useState } from "react";
import { Icon, SportIcon } from "../components/Icon";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RouteMap } from "../components/RouteMap";
import { ConfirmButton, MedalBadge, Section, Stat, Tabs } from "../components/ui";
import * as f from "../lib/format";
import { hasFix } from "../lib/geo";
import { download } from "../lib/gpx";
import { polylineLength } from "../lib/segments";
import { SPORTS, type LatLon, type Route, type Sport } from "../lib/types";
import { appData } from "../state/app";
import { useDerived } from "../state/derived";

export function Explore() {
  const { tab = "segments" } = useParams();
  return (
    <div className="stack">
      <h1>Explore</h1>
      <Tabs items={[{ to: "/explore", label: "Segments", end: true }, { to: "/explore/routes", label: "Routes" }, { to: "/explore/heatmap", label: "Heatmap" }]} />
      {tab === "segments" && <SegmentList />}
      {tab === "routes" && <RouteList />}
      {tab === "heatmap" && <Heatmap />}
    </div>
  );
}

/* ------------------------------ Segments ------------------------------ */

function SegmentList() {
  const { segments, profile } = appData.use();
  const { effortsBySegment } = useDerived();
  const u = profile.units;
  if (!segments.length) {
    return (
      <div className="card empty">
        <div className="empty-icon"><Icon name="flag" size={30} /></div>
        <h2>No segments yet</h2>
        <p className="muted">Open any activity with a GPS track and choose <b>Create segment</b>. PulseTrail then finds every time you've covered that stretch, past and future.</p>
      </div>
    );
  }
  return (
    <div className="card">
      {segments.map((s) => {
        const efforts = effortsBySegment.get(s.id) ?? [];
        const pr = efforts[0];
        const last = [...efforts].sort((a, b) => b.startTime - a.startTime)[0];
        return (
          <Link key={s.id} to={`/segment/${s.id}`} className="list-row">
            <SportIcon sport={s.sport} chip />
            <div className="grow">
              <div className="title">{s.name}</div>
              <div className="tiny muted">{f.distance(s.distance, u)} · {s.avgGrade.toFixed(1)}% avg grade · {f.elevation(s.elevationGain, u)} gain</div>
            </div>
            <div style={{ textAlign: "right" }}>
              <div style={{ fontWeight: 800 }}>{pr ? <><MedalBadge rank={1} /> {f.duration(pr.time)}</> : "–"}</div>
              <div className="tiny muted">{efforts.length} efforts{last ? ` · last ${new Date(last.startTime).toLocaleDateString([], { month: "short", day: "numeric" })}` : ""}</div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

export function SegmentDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { segments, activities, profile } = appData.use();
  const { effortsBySegment } = useDerived();
  const seg = segments.find((s) => s.id === id);
  const u = profile.units;
  if (!seg) return <div className="card empty"><h2>Segment not found</h2><Link className="btn" to="/explore">All segments</Link></div>;
  const efforts = effortsBySegment.get(seg.id) ?? [];
  const usesPace = SPORTS[seg.sport].usesPace;
  const byDate = [...efforts].sort((a, b) => a.startTime - b.startTime);
  const recent90 = efforts.filter((e) => e.startTime > Date.now() - 90 * 864e5).length;
  const name = (aid: string) => activities.find((a) => a.id === aid)?.name ?? "Activity";

  return (
    <div className="stack">
      <div className="card">
        <div className="row wrap">
          <div>
            <div className="small muted row" style={{ gap: 6 }}><SportIcon sport={seg.sport} size={15} /> {SPORTS[seg.sport].label} segment</div>
            <h1>{seg.name}</h1>
          </div>
          <span className="spacer" />
          <ConfirmButton label="Delete segment" confirmLabel="Tap again to delete" onConfirm={async () => { await appData.remove("segments", seg.id); nav("/explore"); }} />
        </div>
        <div className="stats" style={{ marginTop: 12 }}>
          <Stat size="lg" k="Distance" v={f.distance(seg.distance, u)} />
          <Stat size="lg" k="Avg grade" v={`${seg.avgGrade.toFixed(1)}%`} />
          <Stat size="lg" k="Elevation gain" v={f.elevation(seg.elevationGain, u)} />
          <Stat size="lg" k="Your PR" v={efforts[0] ? f.duration(efforts[0].time) : "–"} />
          <Stat size="lg" k="Efforts (90 days)" v={recent90} />
        </div>
      </div>
      <div className="card"><RouteMap overlay={seg.points} overlayColor="#fc5200" /></div>
      <div className="grid cols-2">
        <Section title="Your leaderboard">
          {efforts.length ? (
            <table>
              <thead><tr><th>#</th><th>Date</th><th>Time</th><th>{usesPace ? "Pace" : "Speed"}</th><th>HR</th></tr></thead>
              <tbody>
                {efforts.slice(0, 20).map((e, i) => (
                  <tr key={`${e.activityId}-${e.startIndex}`}>
                    <td>{i < 3 ? <MedalBadge rank={(i + 1) as 1 | 2 | 3} /> : i + 1}</td>
                    <td><Link to={`/activity/${encodeURIComponent(e.activityId)}`} style={{ color: "var(--accent)" }}>{new Date(e.startTime).toLocaleDateString([], { month: "short", day: "numeric", year: "2-digit" })}</Link><div className="tiny muted">{name(e.activityId)}</div></td>
                    <td className="num"><b>{f.duration(e.time)}</b></td>
                    <td className="num">{usesPace ? f.pace(seg.distance, e.time, u).replace(/ .*/, "") : f.speed(seg.distance, e.time, u)}</td>
                    <td className="num">{e.avgHr ? Math.round(e.avgHr) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted small">No efforts yet. Cover this stretch in the same direction during an activity.</p>}
        </Section>
        <Section title="Effort history">
          {byDate.length > 1 ? (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={byDate.map((e) => ({ date: new Date(e.startTime).toLocaleDateString([], { month: "short", day: "numeric" }), t: Math.round(e.time) }))}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="date" minTickGap={20} />
                <YAxis reversed width={44} domain={["dataMin - 10", "dataMax + 10"]} tickFormatter={(v) => f.duration(v)} />
                <Tooltip formatter={(v: number) => [f.duration(v), "Time"]} />
                <Line dataKey="t" stroke="#fc5200" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          ) : <p className="muted small">Two or more efforts will show your progress here (higher is faster).</p>}
        </Section>
      </div>
    </div>
  );
}

/* ------------------------------ Routes ------------------------------ */

/** Average moving speed for a sport over the last 30 activities (m/s), with sensible defaults. */
export function typicalSpeed(sport: Sport, activities: { sport: Sport; distance: number; movingTime: number }[]) {
  const recent = activities.filter((a) => a.sport === sport && a.distance > 0).slice(0, 30);
  const d = recent.reduce((s, a) => s + a.distance, 0), t = recent.reduce((s, a) => s + a.movingTime, 0);
  return t > 0 ? d / t : { run: 2.9, ride: 7, walk: 1.4, hike: 1.1, workout: 1 }[sport];
}

function RouteList() {
  const { routes, activities, profile } = appData.use();
  return (
    <div className="stack">
      <div className="row"><p className="muted small" style={{ margin: 0 }}>Plan routes on the map, then follow them while recording.</p><span className="spacer" /><Link className="btn primary" to="/routes/new">+ Create route</Link></div>
      {routes.length ? (
        <div className="grid cols-3">
          {routes.map((r) => (
            <Link key={r.id} to={`/route/${r.id}`} className="card act-card" style={{ display: "block" }}>
              <RouteThumb points={r.points} />
              <div className="body">
                <div className="title" style={{ fontSize: 16, margin: 0 }}>{r.name}</div>
                <div className="tiny muted">{SPORTS[r.sport].label} · {f.distance(r.distance, profile.units)} · est. {f.durationWords(r.distance / typicalSpeed(r.sport, activities))} · used {activities.filter((a) => a.routeId === r.id).length}×</div>
              </div>
            </Link>
          ))}
        </div>
      ) : <div className="card empty"><div className="empty-icon"><Icon name="route" size={30} /></div><h2>No routes yet</h2><Link className="btn primary" to="/routes/new">Create your first route</Link></div>}
    </div>
  );
}

function RouteThumb({ points }: { points: LatLon[] }) {
  const w = 300, h = 140, pad = 12;
  if (points.length < 2) return <div className="thumb" style={{ height: h }} />;
  let s = 90, n = -90, west = 180, e = -180;
  for (const p of points) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); west = Math.min(west, p.lon); e = Math.max(e, p.lon); }
  const k = Math.cos(((s + n) / 2) * Math.PI / 180);
  const sx = Math.max(1e-9, (e - west) * k), sy = Math.max(1e-9, n - s);
  const sc = Math.min((w - 2 * pad) / sx, (h - 2 * pad) / sy);
  const ox = (w - sx * sc) / 2, oy = (h - sy * sc) / 2;
  const d = points.map((p, i) => `${i ? "L" : "M"}${(ox + (p.lon - west) * k * sc).toFixed(1)},${(oy + (n - p.lat) * sc).toFixed(1)}`).join("");
  return (
    <svg className="thumb" viewBox={`0 0 ${w} ${h}`} style={{ height: h }} aria-hidden>
      <path d={d} fill="none" stroke="#fff" strokeWidth={6} opacity={0.8} strokeLinejoin="round" />
      <path d={d} fill="none" stroke="#2563eb" strokeWidth={3} strokeLinejoin="round" />
    </svg>
  );
}

export function RouteBuilder() {
  const nav = useNavigate();
  const { activities, profile } = appData.use();
  const [pts, setPts] = useState<LatLon[]>([]);
  const [name, setName] = useState("");
  const [sport, setSport] = useState<Sport>("run");
  const dist = polylineLength(pts);
  const add = (p: LatLon) => setPts((x) => [...x, p]);
  const save = async () => {
    const r: Route = { id: crypto.randomUUID(), name: name || `${SPORTS[sport].label} route · ${f.distance(dist, profile.units, 1)}`, sport, points: pts, distance: dist, createdAt: Date.now() };
    await appData.upsert("routes", r);
    nav(`/route/${r.id}`);
  };
  return (
    <div className="rec-screen">
      <div className="stack">
        <RouteMap className="map tall" overlay={pts} waypoints={pts} onMapClick={add} />
        <p className="tiny muted" style={{ margin: 0 }}>Click the map to add points. Lines are straight between points, so add more points along curves and roads.</p>
      </div>
      <div className="stack">
        <div className="card">
          <h2>New route</h2>
          <div className="stats" style={{ margin: "12px 0" }}>
            <Stat size="lg" k="Distance" v={f.distance(dist, profile.units)} />
            <Stat size="lg" k="Est. time" v={dist ? f.durationWords(dist / typicalSpeed(sport, activities)) : "–"} />
            <Stat size="lg" k="Points" v={pts.length} />
          </div>
          <div className="stack">
            <label className="field"><span>Name</span><input id="route-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Morning loop" /></label>
            <label className="field"><span>Sport</span>
              <select id="route-sport" value={sport} onChange={(e) => setSport(e.target.value as Sport)}>{(Object.keys(SPORTS) as Sport[]).filter((s) => s !== "workout").map((s) => <option key={s} value={s}>{SPORTS[s].label}</option>)}</select>
            </label>
            <div className="row wrap">
              <button className="btn" onClick={() => setPts((x) => x.slice(0, -1))} disabled={!pts.length}>Undo</button>
              <button className="btn" onClick={() => pts.length > 2 && setPts((x) => [...x, x[0]])} disabled={pts.length < 3}>Close loop</button>
              <button className="btn" onClick={() => setPts((x) => [...x, ...x.slice(0, -1).reverse()])} disabled={pts.length < 2}>Out & back</button>
              <button className="btn danger" onClick={() => setPts([])} disabled={!pts.length}>Clear</button>
            </div>
            <button className="btn primary" onClick={save} disabled={pts.length < 2}>Save route</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RouteDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { routes, activities, profile } = appData.use();
  const r = routes.find((x) => x.id === id);
  if (!r) return <div className="card empty"><h2>Route not found</h2><Link className="btn" to="/explore/routes">All routes</Link></div>;
  const uses = activities.filter((a) => a.routeId === r.id);
  const gpx = () => `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="PulseTrail" xmlns="http://www.topografix.com/GPX/1/1"><rte><name>${r.name.replace(/[<&>]/g, "")}</name>
${r.points.map((p) => `<rtept lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}"/>`).join("\n")}
</rte></gpx>`;
  return (
    <div className="stack">
      <div className="card">
        <div className="row wrap">
          <div><div className="small muted row" style={{ gap: 6 }}><SportIcon sport={r.sport} size={15} /> {SPORTS[r.sport].label} route</div><h1>{r.name}</h1></div>
          <span className="spacer" />
          <Link className="btn primary" to={`/record?route=${r.id}`}>● Record this route</Link>
          <button className="btn" onClick={() => download(`${r.name.replace(/\W+/g, "_")}.gpx`, gpx())}>Export GPX</button>
          <ConfirmButton label="Delete" confirmLabel="Tap again to delete" onConfirm={async () => { await appData.remove("routes", r.id); nav("/explore/routes"); }} />
        </div>
        <div className="stats" style={{ marginTop: 12 }}>
          <Stat size="lg" k="Distance" v={f.distance(r.distance, profile.units)} />
          <Stat size="lg" k="Est. time" v={f.durationWords(r.distance / typicalSpeed(r.sport, activities))} />
          <Stat size="lg" k="Completed" v={`${uses.length}×`} />
          {uses.length > 0 && <Stat size="lg" k="Fastest" v={f.duration(Math.min(...uses.map((a) => a.movingTime)))} />}
        </div>
      </div>
      <div className="card"><RouteMap overlay={r.points} /></div>
      {uses.length > 0 && (
        <Section title="Times you've done this route">
          {uses.slice(0, 15).map((a) => (
            <Link key={a.id} className="list-row" to={`/activity/${encodeURIComponent(a.id)}`}>
              <div className="grow"><div className="title">{a.name}</div><div className="tiny muted">{f.relativeDay(a.startTime)}</div></div>
              <b className="num">{f.duration(a.movingTime)}</b><span className="muted small">{f.distance(a.distance, profile.units)}</span>
            </Link>
          ))}
        </Section>
      )}
    </div>
  );
}

/* ------------------------------ Heatmap ------------------------------ */

function Heatmap() {
  const activities = appData.use((s) => s.activities);
  const [sport, setSport] = useState<Sport | "all">("all");
  const tracks = useMemo(
    () => activities
      .filter((a) => sport === "all" || a.sport === sport)
      .map((a) => a.points.filter((p, i) => hasFix(p) && i % 4 === 0).map((p) => ({ lat: p.lat!, lon: p.lon! })))
      .filter((t) => t.length > 1),
    [activities, sport],
  );
  const sports = [...new Set(activities.map((a) => a.sport))];
  return (
    <div className="stack">
      <div className="row wrap">
        <div className="seg-btns">
          <button className={sport === "all" ? "on" : ""} onClick={() => setSport("all")}>All</button>
          {sports.map((s) => <button key={s} className={sport === s ? "on" : ""} onClick={() => setSport(s)}>{SPORTS[s].label}</button>)}
        </div>
        <span className="small muted">{tracks.length} activities. Brighter lines are places you go more often.</span>
      </div>
      <div className="card"><RouteMap key={sport} className="map tall" tracks={tracks} /></div>
    </div>
  );
}

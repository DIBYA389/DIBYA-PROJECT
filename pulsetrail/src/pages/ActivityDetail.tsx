import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RouteMap } from "../components/RouteMap";
import { Section, Stat, ZoneBar, useZones } from "../components/ui";
import * as f from "../lib/format";
import { download, toGpx } from "../lib/gpx";
import { BEST_EFFORT_DISTANCES, activeClock, bestEfforts, splits, timeInZones } from "../lib/metrics";
import { SPORTS } from "../lib/types";
import { appData } from "../state/app";

export function ActivityDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { activities, profile } = appData.use();
  const a = activities.find((x) => x.id === id);
  const zones = useZones();
  const [hover, setHover] = useState<number>();
  const [zoneColours, setZoneColours] = useState(false);
  const u = profile.units;

  const analysis = useMemo(() => {
    if (!a) return undefined;
    const pts = a.points;
    const clock = activeClock(pts);
    const usesPace = SPORTS[a.sport].usesPace;
    // Downsample to ≤600 chart points; compute smoothed pace/speed over a 30 s window.
    const stride = Math.max(1, Math.ceil(pts.length / 600));
    const series = [];
    for (let i = 0; i < pts.length; i += stride) {
      let j = i;
      while (j > 0 && clock[i] - clock[j] < 30) j--;
      const dd = (pts[i].dist ?? 0) - (pts[j].dist ?? 0);
      const dt = clock[i] - clock[j];
      const mps = dt > 0 ? dd / dt : 0;
      const perUnit = mps > 0.3 ? f.splitLength(u) / mps / 60 : undefined; // minutes per km/mi
      series.push({
        i,
        x: Number(((pts[i].dist ?? 0) / f.splitLength(u)).toFixed(2)),
        hr: pts[i].hr,
        ele: pts[i].ele !== undefined ? Math.round(pts[i].ele!) : undefined,
        pace: usesPace ? (perUnit && perUnit < 20 ? Number(perUnit.toFixed(2)) : undefined) : undefined,
        speed: !usesPace ? Number((mps * (u === "imperial" ? 2.23694 : 3.6)).toFixed(1)) : undefined,
      });
    }
    const z = timeInZones(pts, zones);
    const sp = splits(pts, f.splitLength(u));
    const be = a.sport === "run" ? bestEfforts(pts) : new Map<number, number>();
    return { series, z, sp, be, usesPace };
  }, [a, zones, u]);

  if (!a || !analysis) {
    return <div className="card empty"><h2>Activity not found</h2><Link className="btn" to="/">Back to feed</Link></div>;
  }
  const { series, z, sp, be, usesPace } = analysis;
  const fastest = Math.min(...sp.map((s) => s.time / s.distance));
  const hasHr = a.points.some((p) => p.hr !== undefined);
  const hasEle = a.points.some((p) => p.ele !== undefined);
  const hasTrack = a.points.some((p) => p.lat !== undefined);
  const paceFmt = (v: number) => `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, "0")}`;

  return (
    <div className="stack">
      <div className="card">
        <div className="row wrap">
          <div>
            <div className="small muted">{SPORTS[a.sport].icon} {SPORTS[a.sport].label} · {f.relativeDay(a.startTime)}{a.source === "google-health" ? " · synced from Fitbit via Google Health" : ""}</div>
            <h1 style={{ marginTop: 4 }}>{a.name}</h1>
            {a.notes && <p className="muted" style={{ margin: "6px 0 0" }}>{a.notes}</p>}
          </div>
          <span className="spacer" />
          {hasTrack && <button className="btn" onClick={() => download(`${a.name.replace(/\W+/g, "_")}.gpx`, toGpx(a))}>Export GPX</button>}
          <button className="btn danger" onClick={async () => { if (confirm("Delete this activity?")) { await appData.deleteActivity(a.id); nav("/"); } }}>Delete</button>
        </div>
        <div className="stats" style={{ marginTop: 16 }}>
          {a.distance > 0 && <Stat size="lg" k="Distance" v={f.distance(a.distance, u)} />}
          <Stat size="lg" k="Moving time" v={f.duration(a.movingTime)} />
          {a.distance > 0 && <Stat size="lg" k={usesPace ? "Pace" : "Speed"} v={usesPace ? f.pace(a.distance, a.movingTime, u) : f.speed(a.distance, a.movingTime, u)} />}
          {a.elevationGain > 0 && <Stat size="lg" k="Elevation" v={f.elevation(a.elevationGain, u)} />}
          {a.load !== undefined && <Stat size="lg" k="Relative effort" v={<span style={{ color: "var(--accent)" }}>{a.load}</span>} />}
        </div>
        <div className="stats" style={{ marginTop: 8 }}>
          {a.avgHr && <Stat k="Avg HR" v={`${Math.round(a.avgHr)} bpm`} />}
          {a.maxHr && <Stat k="Max HR" v={`${Math.round(a.maxHr)} bpm`} />}
          {a.calories !== undefined && <Stat k="Calories" v={a.calories.toLocaleString()} />}
          <Stat k="Elapsed" v={f.duration(a.elapsedTime)} />
        </div>
      </div>

      {hasTrack && (
        <div className="card">
          <div className="card-head">
            <h3>Route</h3>
            {hasHr && <label className="row small"><input type="checkbox" style={{ width: "auto" }} checked={zoneColours} onChange={(e) => setZoneColours(e.target.checked)} /> Colour by HR zone</label>}
          </div>
          <RouteMap points={a.points} zones={zoneColours ? zones : undefined} highlight={hover} />
        </div>
      )}

      {series.length > 1 && (
        <Section title="Analysis">
          {hasHr && (
            <>
              <div className="small muted">Heart rate (bpm)</div>
              <ResponsiveContainer width="100%" height={160}>
                <AreaChart data={series} syncId="act" onMouseMove={(e) => e.activePayload && setHover(e.activePayload[0].payload.i)} onMouseLeave={() => setHover(undefined)}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="x" type="number" domain={["dataMin", "dataMax"]} unit={` ${f.distUnit(u)}`} tickCount={8} />
                  <YAxis domain={["dataMin - 5", "dataMax + 5"]} width={36} />
                  <Tooltip formatter={(v) => [`${v} bpm`, "HR"]} labelFormatter={(l) => `${l} ${f.distUnit(u)}`} />
                  <Area dataKey="hr" stroke="#e03e2d" fill="#e03e2d" fillOpacity={0.15} strokeWidth={1.5} dot={false} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </>
          )}
          {a.distance > 0 && (
            <>
              <div className="small muted">{usesPace ? `Pace (min/${f.distUnit(u)}, lower is faster)` : `Speed (${u === "imperial" ? "mph" : "km/h"})`}</div>
              <ResponsiveContainer width="100%" height={150}>
                <LineChart data={series} syncId="act" onMouseMove={(e) => e.activePayload && setHover(e.activePayload[0].payload.i)} onMouseLeave={() => setHover(undefined)}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="x" type="number" domain={["dataMin", "dataMax"]} unit={` ${f.distUnit(u)}`} tickCount={8} />
                  <YAxis reversed={usesPace} domain={["auto", "auto"]} width={36} tickFormatter={usesPace ? paceFmt : undefined} />
                  <Tooltip formatter={(v: number) => [usesPace ? paceFmt(v) : v, usesPace ? "Pace" : "Speed"]} labelFormatter={(l) => `${l} ${f.distUnit(u)}`} />
                  <Line dataKey={usesPace ? "pace" : "speed"} stroke="#2563eb" dot={false} strokeWidth={1.5} isAnimationActive={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </>
          )}
          {hasEle && (
            <>
              <div className="small muted">Elevation (m)</div>
              <ResponsiveContainer width="100%" height={110}>
                <AreaChart data={series} syncId="act">
                  <XAxis dataKey="x" type="number" domain={["dataMin", "dataMax"]} hide />
                  <YAxis domain={["dataMin - 5", "dataMax + 5"]} width={36} />
                  <Tooltip formatter={(v) => [`${v} m`, "Elevation"]} />
                  <Area dataKey="ele" stroke="#8a8a8a" fill="#8a8a8a" fillOpacity={0.25} dot={false} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </>
          )}
        </Section>
      )}

      <div className="grid cols-2">
        {hasHr && (
          <Section title="Heart-rate zones">
            <ZoneBar seconds={z} zones={zones} />
            <table style={{ marginTop: 10 }}>
              <tbody>
                {[...zones].reverse().map((zn) => {
                  const total = z.reduce((x, y) => x + y, 0) || 1;
                  return (
                    <tr key={zn.index}>
                      <td><span className="dot" style={{ background: zn.color }} /> Z{zn.index} {zn.name}</td>
                      <td className="muted small">{zn.min}–{zn.max}</td>
                      <td className="bar"><div><i style={{ width: `${(z[zn.index] / total) * 100}%`, background: zn.color }} /></div></td>
                      <td>{f.durationWords(z[zn.index])}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Section>
        )}
        {sp.length > 0 && (
          <Section title="Splits">
            <table>
              <thead><tr><th>{f.distUnit(u)}</th><th>{usesPace ? "Pace" : "Speed"}</th><th /><th>Elev</th>{hasHr && <th>HR</th>}</tr></thead>
              <tbody>
                {sp.map((s) => (
                  <tr key={s.index}>
                    <td>{s.distance < f.splitLength(u) * 0.98 ? (s.distance / f.splitLength(u)).toFixed(2) : s.index}</td>
                    <td>{usesPace ? f.pace(s.distance, s.time, u).replace(/ .*/, "") : f.speed(s.distance, s.time, u)}</td>
                    <td className="bar"><div><i style={{ width: `${Math.min(100, (fastest / (s.time / s.distance)) * 100)}%` }} /></div></td>
                    <td>{f.elevation(s.elevation, u)}</td>
                    {hasHr && <td>{s.avgHr ? Math.round(s.avgHr) : "–"}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}
        {be.size > 0 && (
          <Section title="Best efforts">
            <table>
              <tbody>
                {BEST_EFFORT_DISTANCES.filter((d) => be.has(d.m)).map((d) => (
                  <tr key={d.m}><td>{d.label}</td><td className="num"><b>{f.duration(be.get(d.m)!)}</b></td><td className="muted">{f.pace(d.m, be.get(d.m)!, u)}</td></tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}
      </div>
    </div>
  );
}

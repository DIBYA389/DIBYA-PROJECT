import { useMemo, useState } from "react";
import { Icon, SportIcon } from "../components/Icon";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { RouteMap } from "../components/RouteMap";
import { ConfirmButton, MedalBadge, Section, Stat, ZoneBar, useZones } from "../components/ui";
import { activityLoad, strainFromLoad } from "../lib/body";
import * as f from "../lib/format";
import { download, toGpx } from "../lib/gpx";
import { BEST_EFFORT_DISTANCES, activeClock, gradeAdjustedDistance, splits, summarize, timeInZones } from "../lib/metrics";
import { segmentFromActivity } from "../lib/segments";
import { aerobicDecoupling, detectIntervals, efficiencyFactor, matchedActivities } from "../lib/performance";
import { SPORTS, type Activity, type Sport } from "../lib/types";
import { appData } from "../state/app";
import { useDerived } from "../state/derived";
import { STRAIN_COLOR } from "./Today";

const RPE_LABEL = ["", "Very easy", "Easy", "Easy", "Moderate", "Moderate", "Hard", "Hard", "Very hard", "Very hard", "Max effort"];

export function ActivityDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { activities, profile, segments, gear } = appData.use();
  const derived = useDerived();
  const a = activities.find((x) => x.id === id);
  const zones = useZones();
  const [hover, setHover] = useState<number>();
  const [zoneColours, setZoneColours] = useState(false);
  const [editing, setEditing] = useState(false);
  const [segRange, setSegRange] = useState<[number, number] | null>(null);
  const [segName, setSegName] = useState("");
  const [showEffort, setShowEffort] = useState<[number, number]>();
  const u = profile.units;

  const analysis = useMemo(() => {
    if (!a) return undefined;
    const pts = a.points;
    const clock = activeClock(pts);
    const usesPace = SPORTS[a.sport].usesPace;
    const stride = Math.max(1, Math.ceil(pts.length / 600));
    const series = [];
    for (let i = 0; i < pts.length; i += stride) {
      let j = i;
      while (j > 0 && clock[i] - clock[j] < 30) j--;
      const dd = (pts[i].dist ?? 0) - (pts[j].dist ?? 0);
      const dt = clock[i] - clock[j];
      const mps = dt > 0 ? dd / dt : 0;
      const perUnit = mps > 0.3 ? f.splitLength(u) / mps / 60 : undefined;
      series.push({
        i,
        m: pts[i].dist ?? 0,
        x: Number(((pts[i].dist ?? 0) / f.splitLength(u)).toFixed(2)),
        hr: pts[i].hr,
        ele: pts[i].ele !== undefined ? Math.round(pts[i].ele!) : undefined,
        pace: usesPace && perUnit && perUnit < 20 ? Number(perUnit.toFixed(2)) : undefined,
        speed: !usesPace ? Number((mps * (u === "imperial" ? 2.23694 : 3.6)).toFixed(1)) : undefined,
      });
    }
    const gapDist = a.sport === "run" || a.sport === "hike" || a.sport === "walk" ? gradeAdjustedDistance(pts) : undefined;
    // Rides split every 5 km / 5 mi so long rides stay readable.
    const splitLen = f.splitLength(u) * (a.sport === "ride" ? 5 : 1);
    const reps = a.sport === "run" || a.sport === "ride" ? detectIntervals(pts) : [];
    const decoupling = pts.some((p) => p.hr !== undefined) && a.distance > 0 ? aerobicDecoupling(pts) : undefined;
    return { series, z: timeInZones(pts, zones), sp: splits(pts, splitLen), splitLen, usesPace, gapDist, reps, decoupling };
  }, [a, zones, u]);

  if (!a || !analysis) return <div className="card empty"><h2>Activity not found</h2><Link className="btn" to="/">Back to feed</Link></div>;

  const { series, z, sp, splitLen, usesPace, gapDist, reps, decoupling } = analysis;
  const ef = efficiencyFactor(a);
  const matched = matchedActivities(a, activities);
  const fastest = Math.min(...sp.map((s) => s.time / s.distance));
  const hasHr = a.points.some((p) => p.hr !== undefined);
  const hasEle = a.points.some((p) => p.ele !== undefined);
  const hasTrack = a.points.some((p) => p.lat !== undefined);
  const paceFmt = (v: number) => `${Math.floor(v)}:${String(Math.round((v % 1) * 60)).padStart(2, "0")}`;
  const achievements = derived.achievements(a);
  const efforts = derived.effortsByActivity.get(a.id) ?? [];
  const best = derived.bestById.get(a.id);
  const strain = strainFromLoad(activityLoad(a));
  const g = gear.find((x) => x.id === a.gearId);
  const scrub = (e: { activePayload?: { payload: { i: number } }[] }) => e.activePayload && setHover(e.activePayload[0].payload.i);

  // Segment creation: indices into points from a distance range in metres.
  const idxAt = (m: number) => Math.max(0, a.points.findIndex((p) => (p.dist ?? 0) >= m));
  const segIdx: [number, number] | undefined = segRange ? [idxAt(segRange[0]), idxAt(segRange[1])] : undefined;
  const createSegment = async () => {
    if (!segRange) return;
    const seg = segmentFromActivity(a, segRange[0], segRange[1], segName || `${a.name} segment`);
    await appData.upsert("segments", seg);
    setSegRange(null);
    setSegName("");
    nav(`/segment/${seg.id}`);
  };

  return (
    <div className="stack">
      <div className="card">
        <div className="row wrap">
          <div style={{ minWidth: 0 }}>
            <div className="small muted row" style={{ gap: 6 }}><SportIcon sport={a.sport} size={15} /> {SPORTS[a.sport].label} · {f.relativeDay(a.startTime)}{a.source === "google-health" ? " · synced from Fitbit" : ""}{g ? ` · ${g.name}` : ""}</div>
            <h1 style={{ marginTop: 4 }}>{a.name}</h1>
            {a.notes && <p className="muted" style={{ margin: "6px 0 0" }}>{a.notes}</p>}
          </div>
          <span className="spacer" />
          <button className="btn" onClick={() => setEditing(!editing)}>{editing ? "Close" : "Edit"}</button>
          {hasTrack && <button className="btn" onClick={() => setSegRange(segRange ? null : [0, Math.min(a.distance, 1000)])}>{segRange ? "Cancel segment" : "Create segment"}</button>}
          {hasTrack && <button className="btn" onClick={() => download(`${a.name.replace(/\W+/g, "_")}.gpx`, toGpx(a))}>Export GPX</button>}
          <ConfirmButton label="Delete" confirmLabel="Tap again to delete" onConfirm={async () => { await appData.deleteActivity(a.id); nav("/"); }} />
        </div>
        {editing && <EditActivity a={a} onDone={() => setEditing(false)} />}
        <div className="stats" style={{ marginTop: 16 }}>
          {a.distance > 0 && <Stat size="lg" k="Distance" v={f.distance(a.distance, u)} />}
          <Stat size="lg" k="Moving time" v={f.duration(a.movingTime)} />
          {a.distance > 0 && <Stat size="lg" k={usesPace ? "Pace" : "Speed"} v={usesPace ? f.pace(a.distance, a.movingTime, u) : f.speed(a.distance, a.movingTime, u)} />}
          {gapDist !== undefined && a.elevationGain > 10 && <Stat size="lg" k="Grade-adjusted pace" v={f.pace(gapDist, a.movingTime, u)} />}
          {a.elevationGain > 0 && <Stat size="lg" k="Elevation" v={f.elevation(a.elevationGain, u)} />}
          <Stat size="lg" k="Strain" v={<span style={{ color: STRAIN_COLOR }}>{strain.toFixed(1)}</span>} />
        </div>
        <div className="stats" style={{ marginTop: 8 }}>
          {a.avgHr && <Stat k="Avg HR" v={`${Math.round(a.avgHr)} bpm`} />}
          {a.maxHr && <Stat k="Max HR" v={`${Math.round(a.maxHr)} bpm`} />}
          {a.load !== undefined && <Stat k="Relative effort" v={a.load} />}
          {a.calories !== undefined && <Stat k="Calories" v={a.calories.toLocaleString()} />}
          {a.rpe && <Stat k="Perceived exertion" v={`${a.rpe}/10 · ${RPE_LABEL[a.rpe]}`} />}
          {ef !== undefined && <Stat k="Efficiency factor" v={ef.toFixed(2)} />}
          {decoupling !== undefined && <Stat k="HR drift (decoupling)" v={<span style={{ color: decoupling < 5 ? "var(--good)" : decoupling < 10 ? "var(--warn)" : "var(--bad)" }}>{decoupling >= 0 ? "+" : ""}{decoupling.toFixed(1)}%</span>} />}
          <Stat k="Elapsed" v={f.duration(a.elapsedTime)} />
        </div>
        {achievements.length > 0 && (
          <div className="row wrap" style={{ marginTop: 12 }}>
            <b className="small row" style={{ gap: 6 }}><Icon name="trophy" size={16} /> {achievements.length} achievement{achievements.length > 1 ? "s" : ""}</b>
            {achievements.map((x, i) => (
              <span key={i} className="ach"><MedalBadge rank={x.rank} /> {x.kind === "segment" ? `${x.label} · ${x.rank === 1 ? "PR" : x.rank === 2 ? "2nd best" : "3rd best"}` : x.kind === "best-effort" ? `${x.label} · ${x.rank === 1 ? "PR" : x.rank === 2 ? "2nd fastest" : "3rd fastest"}` : x.label}{x.time ? ` ${f.duration(x.time)}` : ""}</span>
            ))}
          </div>
        )}
      </div>

      {segRange && (
        <Section title="Create a segment">
          <p className="small muted" style={{ marginTop: 0 }}>Drag to choose the start and end. The highlighted stretch on the map becomes the segment, and PulseTrail finds every effort on it in all your activities.</p>
          <div className="grid cols-2">
            <label className="field"><span>Start · {f.distance(segRange[0], u)}</span><input type="range" min={0} max={Math.floor(a.distance)} step={10} value={segRange[0]} onChange={(e) => setSegRange([Math.min(Number(e.target.value), segRange[1] - 100), segRange[1]])} /></label>
            <label className="field"><span>End · {f.distance(segRange[1], u)}</span><input type="range" min={0} max={Math.floor(a.distance)} step={10} value={segRange[1]} onChange={(e) => setSegRange([segRange[0], Math.max(Number(e.target.value), segRange[0] + 100)])} /></label>
          </div>
          <div className="row wrap" style={{ marginTop: 10 }}>
            <input id="segment-name" style={{ maxWidth: 320 }} value={segName} onChange={(e) => setSegName(e.target.value)} placeholder="Segment name, e.g. Hill by the lake" />
            <span className="small muted">{f.distance(segRange[1] - segRange[0], u)}</span>
            <button className="btn primary" onClick={createSegment}>Save segment</button>
          </div>
        </Section>
      )}

      {hasTrack && (
        <div className="card">
          <div className="card-head">
            <h3>Route</h3>
            {hasHr && <label className="row small"><input type="checkbox" style={{ width: "auto" }} checked={zoneColours} onChange={(e) => setZoneColours(e.target.checked)} /> Colour by HR zone</label>}
          </div>
          <RouteMap points={a.points} zones={zoneColours ? zones : undefined} highlight={hover} highlightRange={segIdx ?? showEffort} />
        </div>
      )}

      {series.length > 1 && (
        <Section title="Analysis">
          {hasHr && (
            <>
              <div className="small muted">Heart rate (bpm)</div>
              <ResponsiveContainer width="100%" height={160}>
                <AreaChart data={series} syncId="act" onMouseMove={scrub} onMouseLeave={() => setHover(undefined)}>
                  <CartesianGrid vertical={false} />
                  <XAxis dataKey="x" type="number" domain={["dataMin", "dataMax"]} unit={` ${f.distUnit(u)}`} tickCount={8} />
                  <YAxis domain={["dataMin - 5", "dataMax + 5"]} width={36} />
                  <Tooltip formatter={(v) => [`${v} bpm`, "HR"]} labelFormatter={(l) => `${l} ${f.distUnit(u)}`} />
                  {segRange && <ReferenceArea x1={segRange[0] / f.splitLength(u)} x2={segRange[1] / f.splitLength(u)} fill="#facc15" fillOpacity={0.25} />}
                  <Area dataKey="hr" stroke="#e03e2d" fill="#e03e2d" fillOpacity={0.15} strokeWidth={1.5} dot={false} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </>
          )}
          {a.distance > 0 && (
            <>
              <div className="small muted">{usesPace ? `Pace (min/${f.distUnit(u)}, lower is faster)` : `Speed (${u === "imperial" ? "mph" : "km/h"})`}</div>
              <ResponsiveContainer width="100%" height={150}>
                <LineChart data={series} syncId="act" onMouseMove={scrub} onMouseLeave={() => setHover(undefined)}>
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

      {reps.length > 0 && (
        <Section title={`Intervals · ${reps.filter((r) => r.kind === "work").length} reps detected`}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Rep</th><th>Distance</th><th>Time</th><th>{usesPace ? "Pace" : "Speed"}</th><th>Avg HR</th></tr></thead>
              <tbody>
                {reps.map((r) => (
                  <tr key={`${r.kind}-${r.index}`} style={{ cursor: "pointer", opacity: r.kind === "recovery" ? 0.55 : 1 }} onMouseEnter={() => setShowEffort([r.startIndex, r.endIndex])} onMouseLeave={() => setShowEffort(undefined)} onClick={() => setShowEffort([r.startIndex, r.endIndex])}>
                    <td>{r.kind === "work" ? <b>Rep {r.index}</b> : <span className="tiny">{r.label ?? "Recovery"}</span>}</td>
                    <td className="num">{f.distance(r.distance, u)}</td>
                    <td className="num">{f.duration(r.time)}</td>
                    <td className="num">{usesPace ? f.pace(r.distance, r.time, u) : f.speed(r.distance, r.time, u)}</td>
                    <td className="num">{r.avgHr ? Math.round(r.avgHr) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tiny muted" style={{ marginBottom: 0 }}>Found automatically from changes in your pace. Hover or tap a rep to see it on the map.</p>
        </Section>
      )}

      {matched.length > 0 && (() => {
        const all = [...matched, a].sort((x, y) => x.startTime - y.startTime);
        const rank = [...all].sort((x, y) => x.movingTime / x.distance - y.movingTime / y.distance).findIndex((x) => x.id === a.id) + 1;
        return (
          <Section title={`Matched activities · ${all.length} on this route`} right={<span className={`pill ${rank === 1 ? "on" : ""}`}>{rank === 1 ? "Fastest yet" : `${rank}${rank === 2 ? "nd" : rank === 3 ? "rd" : "th"} fastest`}</span>}>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={all.map((x) => ({ date: new Date(x.startTime).toLocaleDateString([], { month: "short", day: "numeric" }), pace: +(x.movingTime / (x.distance / f.splitLength(u)) / 60).toFixed(2), me: x.id === a.id }))}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="date" minTickGap={20} />
                <YAxis reversed width={40} domain={["dataMin - 0.2", "dataMax + 0.2"]} tickFormatter={paceFmt} />
                <Tooltip formatter={(v: number) => [`${paceFmt(v)} /${f.distUnit(u)}`, "Avg pace"]} />
                <Line dataKey="pace" stroke="#ff9b3d" strokeWidth={2} isAnimationActive={false}
                  dot={(p: { cx?: number; cy?: number; payload?: { me: boolean } }) => <circle key={`${p.cx}-${p.cy}`} cx={p.cx} cy={p.cy} r={p.payload?.me ? 7 : 3} fill={p.payload?.me ? "#ff5a1f" : "#ff9b3d"} stroke={p.payload?.me ? "#fff" : "none"} strokeWidth={2} />} />
              </LineChart>
            </ResponsiveContainer>
            <p className="tiny muted" style={{ marginBottom: 0 }}>Average pace on this route over time (higher is faster). The large dot is this activity.</p>
          </Section>
        );
      })()}

      {efforts.length > 0 && (
        <Section title={`Segments · ${efforts.length}`}>
          <table>
            <thead><tr><th /><th>Segment</th><th>Time</th><th>{usesPace ? "Pace" : "Speed"}</th><th>HR</th></tr></thead>
            <tbody>
              {efforts.map((e, idx) => {
                const seg = segments.find((s) => s.id === e.segmentId)!;
                // Laps can tie exactly, so the medal goes on the first fastest effort only.
                const fastestIdx = efforts.findIndex((x) => x.segmentId === e.segmentId && x.time === Math.min(...efforts.filter((y) => y.segmentId === e.segmentId).map((y) => y.time)));
                const ach = idx === fastestIdx ? achievements.find((x) => x.kind === "segment" && x.segmentId === e.segmentId) : undefined;
                return (
                  <tr key={`${e.segmentId}-${e.startIndex}`} onMouseEnter={() => setShowEffort([e.startIndex, e.endIndex])} onMouseLeave={() => setShowEffort(undefined)} onClick={() => setShowEffort([e.startIndex, e.endIndex])} style={{ cursor: "pointer" }}>
                    <td>{ach ? <MedalBadge rank={ach.rank} /> : ""}</td>
                    <td><Link to={`/segment/${seg.id}`} style={{ color: "var(--accent)", fontWeight: 600 }}>{seg.name}</Link><div className="tiny muted">{f.distance(seg.distance, u)} · {seg.avgGrade.toFixed(1)}%</div></td>
                    <td className="num"><b>{f.duration(e.time)}</b></td>
                    <td className="num">{usesPace ? f.pace(seg.distance, e.time, u).replace(/ .*/, "") : f.speed(seg.distance, e.time, u)}</td>
                    <td className="num">{e.avgHr ? Math.round(e.avgHr) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="tiny muted" style={{ marginBottom: 0 }}>Hover or tap a row to highlight it on the map.</p>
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
                    <td>{s.distance < splitLen * 0.98 ? (((s.index - 1) * splitLen + s.distance) / f.splitLength(u)).toFixed(1) : (s.index * splitLen) / f.splitLength(u)}</td>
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
        {best && best.size > 0 && (
          <Section title="Best efforts">
            <table>
              <tbody>
                {BEST_EFFORT_DISTANCES.filter((d) => best.has(d.m)).map((d) => {
                  const ach = achievements.find((x) => x.kind === "best-effort" && x.label === d.label);
                  return <tr key={d.m}><td>{ach ? <MedalBadge rank={ach.rank} /> : null} {d.label}</td><td className="num"><b>{f.duration(best.get(d.m)!)}</b></td><td className="muted">{f.pace(d.m, best.get(d.m)!, u)}</td></tr>;
                })}
              </tbody>
            </table>
          </Section>
        )}
      </div>
    </div>
  );
}

function EditActivity({ a, onDone }: { a: Activity; onDone: () => void }) {
  const { gear, profile } = appData.use();
  const [name, setName] = useState(a.name);
  const [sport, setSport] = useState<Sport>(a.sport);
  const [gearId, setGearId] = useState(a.gearId ?? "");
  const [rpe, setRpe] = useState(a.rpe ?? 5);
  const [notes, setNotes] = useState(a.notes ?? "");
  const save = async () => {
    // Changing sport changes calorie and pace maths, so recompute the summary.
    const sum = sport !== a.sport && a.points.length ? summarize(a.points, sport, profile) : {};
    await appData.saveActivity({ ...a, ...sum, name, sport, gearId: gearId || undefined, rpe, notes: notes || undefined });
    onDone();
  };
  return (
    <div className="grid cols-2" style={{ marginTop: 14, padding: 14, background: "var(--bg)", borderRadius: 10 }}>
      <label className="field"><span>Title</span><input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>Sport</span><select id="edit-sport" value={sport} onChange={(e) => setSport(e.target.value as Sport)}>{(Object.keys(SPORTS) as Sport[]).map((s) => <option key={s} value={s}>{SPORTS[s].label}</option>)}</select></label>
      <label className="field"><span>Gear</span><select id="edit-gear" value={gearId} onChange={(e) => setGearId(e.target.value)}><option value="">None</option>{gear.filter((g) => !g.retired || g.id === a.gearId).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label className="field"><span>Perceived exertion · {rpe}/10 {RPE_LABEL[rpe]}</span><input id="edit-rpe" type="range" min={1} max={10} value={rpe} onChange={(e) => setRpe(Number(e.target.value))} /></label>
      <label className="field" style={{ gridColumn: "1 / -1" }}><span>Notes</span><textarea id="edit-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      <div className="row" style={{ gridColumn: "1 / -1" }}><span className="spacer" /><button className="btn" onClick={onDone}>Cancel</button><button className="btn primary" onClick={save}>Save changes</button></div>
    </div>
  );
}

export { RPE_LABEL };

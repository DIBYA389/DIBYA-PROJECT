import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { RouteMap } from "../components/RouteMap";
import { Icon, Medal, SportIcon } from "../components/Icon";
import { ConfirmButton, Stat, useLiveHr, useNow, useZones } from "../components/ui";
import { connectHeartRate } from "../devices/bleHeartRate";
import { startSimulator } from "../devices/simulator";
import { strainFromLoad } from "../lib/body";
import * as f from "../lib/format";
import { trimp, zoneOf } from "../lib/metrics";
import { SPORTS, type Sport } from "../lib/types";
import { appData } from "../state/app";
import { useDerived } from "../state/derived";
import { discardRecording, pauseRecording, rec, resumeRecording, saveRecording, startRecording, stopRecording } from "../state/recorder";
import { RPE_LABEL } from "./ActivityDetail";
import { STRAIN_COLOR } from "./Today";

const GPS_LABEL = { off: "GPS off", searching: "Acquiring GPS…", good: "GPS strong", weak: "GPS weak", denied: "GPS unavailable", simulated: "Simulated GPS" } as const;

export function Record() {
  const r = rec.use();
  const { profile, routes, gear } = appData.use();
  const u = profile.units;
  const { today } = useDerived();
  const { hrNow, hrSource, ble, sim } = useLiveHr();
  const zones = useZones();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [sport, setSport] = useState<Sport>(r.sport);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [rpe, setRpe] = useState(5);
  const defaultGear = gear.find((g) => !g.retired && g.defaultFor.includes(r.sport))?.id ?? "";
  const [gearId, setGearId] = useState<string | null>(null);
  useNow(1000);

  // ?route=<id> from a route page preselects that route and its sport.
  useEffect(() => {
    const id = params.get("route");
    const route = routes.find((x) => x.id === id);
    if (route && r.status === "idle") {
      rec.set({ routeId: route.id });
      setSport(route.sport);
    }
  }, [params, routes, r.status]);

  const route = routes.find((x) => x.id === r.routeId);
  const z = hrNow !== undefined ? zoneOf(hrNow, zones) : 0;
  const zone = z ? zones[z - 1] : undefined;
  const usesPace = SPORTS[r.sport].usesPace;
  const recent = r.points.filter((p) => !p.paused).slice(-30);
  const rollD = recent.length > 1 ? (recent.at(-1)!.dist ?? 0) - (recent[0].dist ?? 0) : 0;
  const rollT = recent.length > 1 ? (recent.at(-1)!.t - recent[0].t) / 1000 : 0;
  // Live strain: today's load before this activity + this activity's TRIMP so far.
  const actLoad = useMemo(() => trimp(r.points, profile), [r.points, profile]);
  const liveStrain = strainFromLoad((today?.strain.load ?? 0) + actLoad);
  const [lo, hi] = today?.strainTarget ?? [10, 14];
  const active = r.status === "recording" || r.status === "paused";

  if (r.status === "finished") {
    const gid = gearId ?? defaultGear;
    return (
      <div className="card" style={{ maxWidth: 600, margin: "0 auto" }}>
        <h1>Save activity</h1>
        <div className="stats" style={{ margin: "14px 0" }}>
          <Stat k="Distance" v={f.distance(r.distance, u)} />
          <Stat k="Moving time" v={f.duration(r.movingTime)} />
          <Stat k={usesPace ? "Avg pace" : "Avg speed"} v={usesPace ? f.pace(r.distance, r.movingTime, u) : f.speed(r.distance, r.movingTime, u)} />
          <Stat k="Activity strain" v={<span style={{ color: STRAIN_COLOR }}>{strainFromLoad(actLoad).toFixed(1)}</span>} />
        </div>
        <div className="stack">
          <label className="field"><span>Title</span><input id="save-title" value={name} onChange={(e) => setName(e.target.value)} placeholder={`${f.timeOfDayName(r.startedAt ?? Date.now())} ${SPORTS[r.sport].label}`} /></label>
          <label className="field"><span>How did it go?</span><textarea id="save-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
          <label className="field"><span>Perceived exertion · {rpe}/10 {RPE_LABEL[rpe]}</span><input id="save-rpe" type="range" min={1} max={10} value={rpe} onChange={(e) => setRpe(Number(e.target.value))} /></label>
          <label className="field"><span>Gear</span>
            <select id="save-gear" value={gid} onChange={(e) => setGearId(e.target.value)}>
              <option value="">None</option>
              {gear.filter((g) => !g.retired).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <div className="row">
            <ConfirmButton label="Discard" confirmLabel="Tap again to discard" onConfirm={discardRecording} />
            <span className="spacer" />
            <button className="btn" onClick={resumeRecording}>Resume</button>
            <button className="btn primary" onClick={async () => { const a = await saveRecording(name, notes, { rpe, gearId: gid || undefined }); nav(a ? `/activity/${a.id}` : "/"); }}>Save activity</button>
          </div>
        </div>
      </div>
    );
  }

  const remaining = route ? Math.max(0, route.distance - r.distance) : undefined;

  return (
    <div className="rec-screen">
      <div className="stack">
        <RouteMap points={r.points} follow={active} overlay={route?.points} className={active ? "map tall" : "map"} />
        <div className="row wrap small">
          <span className={`pill ${r.gps === "good" || r.gps === "simulated" ? "good" : ""}`}><Icon name="compass" size={13} /> {GPS_LABEL[r.gps]}{r.accuracy && r.gps !== "simulated" ? ` ±${Math.round(r.accuracy)} m` : ""}</span>
          <span className={`pill ${hrNow ? "good" : ""}`}><Icon name="heart" size={13} /> {hrNow ? `HR via ${hrSource}` : "No HR sensor"}</span>
          {route && <span className="pill on"><Icon name="route" size={13} /> {route.name}</span>}
          {r.autoPaused && <span className="pill on">Auto-paused</span>}
        </div>
        {r.gps === "denied" && <div className="banner small">Location isn't available here, so distance won't be tracked. Allow location access, or finish and restart with “Simulate GPS route” ticked.</div>}
      </div>

      <div className="stack">
        {!active && (
          <div className="card">
            <h3 style={{ marginBottom: 10 }}>Choose sport</h3>
            <div className="sport-picker">
              {(Object.keys(SPORTS) as Sport[]).map((s) => (
                <button key={s} className={sport === s ? "on" : ""} onClick={() => setSport(s)}>
                  <SportIcon sport={s} size={24} />{SPORTS[s].label}
                </button>
              ))}
            </div>
            <label className="field" style={{ marginTop: 12 }}><span>Follow a route</span>
              <select id="rec-route" value={r.routeId ?? ""} onChange={(e) => rec.set({ routeId: e.target.value || undefined })}>
                <option value="">No route</option>
                {routes.map((x) => <option key={x.id} value={x.id}>{x.name} · {f.distance(x.distance, u, 1)}</option>)}
              </select>
            </label>
            <div style={{ marginTop: 8 }}>
              <label className="toggle"><span>Auto-pause when stopped</span><input type="checkbox" checked={r.settings.autoPause} onChange={(e) => rec.set({ settings: { ...r.settings, autoPause: e.target.checked } })} /></label>
              <label className="toggle"><span>Voice split announcements</span><input type="checkbox" checked={r.settings.voice} onChange={(e) => rec.set({ settings: { ...r.settings, voice: e.target.checked } })} /></label>
              <label className="toggle"><span>Simulate GPS route (indoor demo)</span><input type="checkbox" checked={r.settings.simulateGps} onChange={(e) => rec.set({ settings: { ...r.settings, simulateGps: e.target.checked } })} /></label>
            </div>
            {!hrNow && (
              <div className="banner small" style={{ marginTop: 12 }}>
                No live heart rate.{" "}
                {ble.status !== "unsupported" && <button className="btn" onClick={connectHeartRate}>Pair HR sensor</button>}{" "}
                {!sim && <button className="btn" onClick={startSimulator}>Use simulator</button>}
              </div>
            )}
          </div>
        )}

        <div className="rec-hr" style={{ background: zone?.color ?? "var(--ink-3)" }}>
          <div className="row">
            <div>
              <div className="small" style={{ opacity: 0.9 }}>Heart rate {zone ? `· Z${zone.index} ${zone.name}` : ""}</div>
              <div style={{ fontSize: 48, fontWeight: 800, lineHeight: 1 }} className="num">{hrNow ?? "--"} <span style={{ fontSize: 16 }}>bpm</span></div>
            </div>
            <span className="spacer" />
            <span className={hrNow ? "beat" : ""}><Icon name="heart" size={40} strokeWidth={1.6} /></span>
          </div>
        </div>

        <div className="card">
          <div className="grid cols-2 keep">
            <Stat size="lg" k="Time" v={f.duration(r.movingTime)} />
            <Stat size="lg" k={`Distance (${f.distUnit(u)})`} v={(r.distance / f.splitLength(u)).toFixed(2)} />
            <Stat size="lg" k={usesPace ? "Current pace" : "Current speed"} v={usesPace ? f.pace(rollD, rollT, u).replace(/ .*/, "") : f.speed(rollD, rollT, u)} />
            <Stat size="lg" k={usesPace ? "Avg pace" : "Avg speed"} v={usesPace ? f.pace(r.distance, r.movingTime, u).replace(/ .*/, "") : f.speed(r.distance, r.movingTime, u)} />
          </div>
          {remaining !== undefined && <div className="small row" style={{ marginTop: 10, gap: 6 }}><Icon name="route" size={15} /> <b>{f.distance(remaining, u)}</b> left on {route!.name}</div>}
          {r.splitTimes.length > 0 && <div className="small muted" style={{ marginTop: 6 }}>Last split <b>{f.duration(r.splitTimes.at(-1)!)}</b> · {r.splitTimes.length} {f.distUnit(u)} done</div>}
        </div>

        {r.liveSeg && (
          <div className="card" style={{ borderColor: r.liveSeg.delta !== undefined ? (r.liveSeg.delta <= 0 ? "var(--good)" : "var(--bad)") : "var(--accent)" }}>
            <div className="row"><Icon name="flag" size={16} /><h3 style={{ color: "var(--ink)" }}>Live segment</h3><span className="spacer" /><span className="pill on"><span className="dot live" /> {Math.round(r.liveSeg.frac * 100)}%</span></div>
            <div style={{ font: "700 24px/1.1 var(--font-display)", margin: "8px 0" }}>{r.liveSeg.name}</div>
            <div className="progress" style={{ marginBottom: 10 }}><div style={{ width: `${r.liveSeg.frac * 100}%` }} /></div>
            <div className="grid cols-2 keep">
              <Stat size="lg" k="Elapsed" v={f.duration(r.liveSeg.elapsed)} />
              {r.liveSeg.delta !== undefined
                ? <Stat size="lg" k="vs your record" v={<span style={{ color: r.liveSeg.delta <= 0 ? "var(--good)" : "var(--bad)" }}>{r.liveSeg.delta <= 0 ? "−" : "+"}{f.duration(Math.abs(r.liveSeg.delta))}</span>} />
                : <Stat size="lg" k="Your record" v="First effort" />}
            </div>
            {r.liveSeg.prTime !== undefined && <div className="tiny muted" style={{ marginTop: 6 }}>Record {f.duration(r.liveSeg.prTime)} · {f.distance(r.liveSeg.length, u)}</div>}
          </div>
        )}
        {!r.liveSeg && r.upcomingSeg && active && (
          <div className="banner small"><Icon name="flag" size={18} /><span>Segment ahead: <b>{r.upcomingSeg.name}</b> in about {r.upcomingSeg.meters} m</span></div>
        )}
        {r.segResults.length > 0 && (
          <div className="card">
            <h3 style={{ marginBottom: 6 }}>Segments this activity</h3>
            {r.segResults.map((x, i) => (
              <div key={i} className="list-row">
                {x.isPr ? <Medal rank={1} /> : <Icon name="flag" size={16} />}
                <div className="grow"><div className="title">{x.name}</div><div className="tiny muted">{x.prTime === undefined ? "First effort" : x.isPr ? `New record, ${Math.round(x.prTime - x.time)} s faster` : `${Math.round(x.time - x.prTime)} s off your record`}</div></div>
                <b className="num">{f.duration(x.time)}</b>
              </div>
            ))}
          </div>
        )}

        <div className="card">
          <div className="row"><h3>Day strain</h3><span className="spacer" /><b style={{ color: STRAIN_COLOR, fontSize: 22 }}>{liveStrain.toFixed(1)}</b></div>
          <div className="meter" style={{ margin: "10px 0 4px" }}>
            <div className="fill" style={{ width: `${(liveStrain / 21) * 100}%`, background: STRAIN_COLOR }} />
            <div className="band" style={{ left: `${(lo / 21) * 100}%`, width: `${((hi - lo) / 21) * 100}%` }} />
          </div>
          <div className="tiny muted">Target {lo}–{hi} for today's recovery{liveStrain >= lo && liveStrain <= hi ? " · you're in range" : liveStrain > hi ? " · above target" : ""}</div>
        </div>

        <div className="row" style={{ justifyContent: "center", gap: 12 }}>
          {r.status === "idle" && <button className="btn primary big" onClick={() => startRecording(sport)}><Icon name="record" size={14} /> Start {SPORTS[sport].label}</button>}
          {r.status === "recording" && <button className="btn big" onClick={pauseRecording}>Pause</button>}
          {r.status === "paused" && (
            <>
              <button className="btn primary big" onClick={resumeRecording}>Resume</button>
              <button className="btn big" onClick={stopRecording}>Finish</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

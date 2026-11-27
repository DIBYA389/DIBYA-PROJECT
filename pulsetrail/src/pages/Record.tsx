import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { RouteMap } from "../components/RouteMap";
import { ConfirmButton, Stat, useLiveHr, useNow, useZones } from "../components/ui";
import { connectHeartRate } from "../devices/bleHeartRate";
import { startSimulator } from "../devices/simulator";
import * as f from "../lib/format";
import { zoneOf } from "../lib/metrics";
import { SPORTS, type Sport } from "../lib/types";
import { appData } from "../state/app";
import { discardRecording, pauseRecording, rec, resumeRecording, saveRecording, startRecording, stopRecording } from "../state/recorder";

const GPS_LABEL = { off: "GPS off", searching: "Acquiring GPS…", good: "GPS strong", weak: "GPS weak", denied: "GPS unavailable", simulated: "Simulated GPS" } as const;

export function Record() {
  const r = rec.use();
  const u = appData.use((s) => s.profile.units);
  const { hrNow, hrSource, ble, sim } = useLiveHr();
  const zones = useZones();
  const nav = useNavigate();
  const [sport, setSport] = useState<Sport>(r.sport);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  useNow(1000);

  const z = hrNow !== undefined ? zoneOf(hrNow, zones) : 0;
  const zone = z ? zones[z - 1] : undefined;
  const usesPace = SPORTS[r.sport].usesPace;
  // Rolling pace over the last 30 s of active samples.
  const recent = r.points.filter((p) => !p.paused).slice(-30);
  const rollD = recent.length > 1 ? (recent.at(-1)!.dist ?? 0) - (recent[0].dist ?? 0) : 0;
  const rollT = recent.length > 1 ? (recent.at(-1)!.t - recent[0].t) / 1000 : 0;

  const active = r.status === "recording" || r.status === "paused";

  if (r.status === "finished") {
    return (
      <div className="card" style={{ maxWidth: 560, margin: "0 auto" }}>
        <h1>Save activity</h1>
        <div className="stats" style={{ margin: "14px 0" }}>
          <Stat k="Distance" v={f.distance(r.distance, u)} />
          <Stat k="Moving time" v={f.duration(r.movingTime)} />
          <Stat k={usesPace ? "Avg pace" : "Avg speed"} v={usesPace ? f.pace(r.distance, r.movingTime, u) : f.speed(r.distance, r.movingTime, u)} />
        </div>
        <div className="stack">
          <label className="field"><span>Title</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder={`${f.timeOfDayName(r.startedAt ?? Date.now())} ${SPORTS[r.sport].label}`} /></label>
          <label className="field"><span>How did it go?</span><textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
          <div className="row">
            <ConfirmButton label="Discard" confirmLabel="Tap again to discard" onConfirm={discardRecording} />
            <span className="spacer" />
            <button className="btn" onClick={resumeRecording}>Resume</button>
            <button className="btn primary" onClick={async () => { const a = await saveRecording(name, notes); nav(a ? `/activity/${a.id}` : "/"); }}>Save activity</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rec-screen">
      <div className="stack">
        <RouteMap points={r.points} follow={active} className="map tall" />
        <div className="row wrap small">
          <span className={`pill ${r.gps === "good" || r.gps === "simulated" ? "good" : ""}`}>📡 {GPS_LABEL[r.gps]}{r.accuracy && r.gps !== "simulated" ? ` ±${Math.round(r.accuracy)} m` : ""}</span>
          <span className={`pill ${hrNow ? "good" : ""}`}>♥ {hrNow ? `HR via ${hrSource}` : "No HR sensor"}</span>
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
                  <span className="ico">{SPORTS[s].icon}</span>{SPORTS[s].label}
                </button>
              ))}
            </div>
            <div style={{ marginTop: 12 }}>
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
              <div style={{ fontSize: 48, fontWeight: 800, lineHeight: 1 }} className="num">
                {hrNow ?? "--"} <span style={{ fontSize: 16 }}>bpm</span>
              </div>
            </div>
            <span className="spacer" />
            <span className="beat" style={{ fontSize: 36 }}>{hrNow ? "♥" : "♡"}</span>
          </div>
        </div>

        <div className="card">
          <div className="grid cols-2">
            <Stat size="lg" k="Time" v={f.duration(r.movingTime)} />
            <Stat size="lg" k={`Distance (${f.distUnit(u)})`} v={(r.distance / f.splitLength(u)).toFixed(2)} />
            <Stat size="lg" k={usesPace ? "Current pace" : "Current speed"} v={usesPace ? f.pace(rollD, rollT, u).replace(/ .*/, "") : f.speed(rollD, rollT, u)} />
            <Stat size="lg" k={usesPace ? "Avg pace" : "Avg speed"} v={usesPace ? f.pace(r.distance, r.movingTime, u).replace(/ .*/, "") : f.speed(r.distance, r.movingTime, u)} />
          </div>
          {r.splitTimes.length > 0 && (
            <div className="small muted" style={{ marginTop: 10 }}>
              Last split: <b>{f.duration(r.splitTimes.at(-1)!)}</b> · {r.splitTimes.length} {f.distUnit(u)} done
            </div>
          )}
        </div>

        <div className="row" style={{ justifyContent: "center", gap: 12 }}>
          {r.status === "idle" && <button className="btn primary big" onClick={() => startRecording(sport)}>● Start {SPORTS[sport].label}</button>}
          {r.status === "recording" && <button className="btn big" onClick={pauseRecording}>❚❚ Pause</button>}
          {r.status === "paused" && (
            <>
              <button className="btn primary big" onClick={resumeRecording}>▶ Resume</button>
              <button className="btn big" onClick={stopRecording}>■ Finish</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

import { useRef, useState } from "react";
import { Section, useLiveHr } from "../components/ui";
import { connectHeartRate, disconnectHeartRate } from "../devices/bleHeartRate";
import { connectGoogle, disconnectGoogle, googleConfigured, startLivePolling, stopLivePolling, syncHistory } from "../devices/googleHealth";
import { startSimulator, stopSimulator } from "../devices/simulator";
import { store } from "../lib/db";
import { download, parseGpx } from "../lib/gpx";
import { summarize } from "../lib/metrics";
import { appData } from "../state/app";
import { loadDemo } from "./Feed";

const STATUS: Record<string, string> = { idle: "Not connected", connecting: "Connecting…", connected: "Connected", reconnecting: "Reconnecting…", error: "Error", unsupported: "Not supported in this browser" };

export function Devices() {
  const { ble, google, sim, hrNow, hrSource } = useLiveHr();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string>();

  async function importGpx(files: FileList | null) {
    if (!files?.length) return;
    let n = 0;
    for (const file of files) {
      try {
        const g = parseGpx(await file.text());
        const sum = summarize(g.points, g.sport, appData.get().profile);
        await store.putActivity({ id: crypto.randomUUID(), name: g.name, sport: g.sport, startTime: g.points[0].t, source: "recorded", ...sum });
        n++;
      } catch (e) {
        setMsg(`${file.name}: ${e instanceof Error ? e.message : e}`);
      }
    }
    await appData.reload();
    if (n) setMsg(`Imported ${n} activit${n === 1 ? "y" : "ies"}.`);
  }

  return (
    <div className="stack" style={{ maxWidth: 820, margin: "0 auto" }}>
      <h1>Devices & connections</h1>
      {hrNow !== undefined && <div className="banner small">♥ Receiving live heart rate (<b>{hrNow} bpm</b>) from <b>{hrSource}</b>.</div>}

      <Section title="Google Fitbit · via Google Health API" right={<span className={`pill ${google.status === "connected" ? "good" : ""}`}>{STATUS[google.status]}</span>}>
        <p className="small muted" style={{ marginTop: 0 }}>
          Syncs steps, heart rate, resting HR, HRV, SpO₂, breathing rate, skin temperature, sleep stages and exercise sessions from your Fitbit
          (including Fitbit Air) through Google's Health API — the successor to the retired Fitbit Web API. Cloud data is as fresh as your
          watch's last sync with the Fitbit app.
        </p>
        {!googleConfigured() && (
          <div className="banner small" style={{ marginBottom: 10 }}>
            Developer setup needed: create an OAuth client in Google Cloud, enable the Google Health API, and put its ID in <code>VITE_GOOGLE_CLIENT_ID</code>. See README.
          </div>
        )}
        {google.error && <p className="small" style={{ color: "var(--bad)" }}>{google.error}</p>}
        <div className="row wrap">
          {google.status !== "connected" ? (
            <button className="btn primary" onClick={connectGoogle} disabled={google.status === "connecting"}>Sign in with Google</button>
          ) : (
            <>
              <button className="btn" onClick={() => syncHistory(30)}>Sync last 30 days</button>
              {google.polling ? <button className="btn" onClick={stopLivePolling}>Stop live polling</button> : <button className="btn primary" onClick={() => startLivePolling()}>Start live HR polling (60 s)</button>}
              <button className="btn danger" onClick={disconnectGoogle}>Disconnect</button>
            </>
          )}
          {google.lastSync && <span className="tiny muted">Last sync {new Date(google.lastSync).toLocaleTimeString()}</span>}
        </div>
      </Section>

      <Section title="Bluetooth heart-rate (real-time)" right={<span className={`pill ${ble.status === "connected" ? "good" : ""}`}>{STATUS[ble.status]}{ble.battery !== undefined ? ` · 🔋${ble.battery}%` : ""}</span>}>
        <p className="small muted" style={{ marginTop: 0 }}>
          Second-by-second heart rate and RR intervals (for live HRV) from any device using the standard Bluetooth Heart Rate profile:
          Fitbit/Pixel wearables with heart-rate sharing turned on, chest straps, arm bands. Turn on HR broadcasting on the device, then pair.
          Works in Chrome/Edge on Android, desktop and ChromeOS. iPhone browsers don't support Web Bluetooth.
        </p>
        {ble.error && <p className="small" style={{ color: "var(--bad)" }}>{ble.error}</p>}
        <div className="row wrap">
          {ble.status === "connected" || ble.status === "reconnecting" ? (
            <>
              <span className="small">Paired with <b>{ble.device}</b></span>
              <button className="btn danger" onClick={disconnectHeartRate}>Disconnect</button>
            </>
          ) : (
            <button className="btn primary" onClick={connectHeartRate} disabled={ble.status === "unsupported" || ble.status === "connecting"}>Pair heart-rate device</button>
          )}
        </div>
      </Section>

      <Section title="Simulator" right={<span className={`pill ${sim ? "good" : ""}`}>{sim ? "Running" : "Off"}</span>}>
        <p className="small muted" style={{ marginTop: 0 }}>Generates realistic heart rate and RR data that responds to recording effort. Useful for trying the app without a device.</p>
        {sim ? <button className="btn" onClick={stopSimulator}>Stop simulator</button> : <button className="btn" onClick={startSimulator}>Start simulator</button>}
      </Section>

      <Section title="Your data">
        <div className="row wrap">
          <button className="btn" onClick={() => fileRef.current?.click()}>Import GPX files</button>
          <input ref={fileRef} type="file" accept=".gpx,application/gpx+xml" multiple hidden onChange={(e) => importGpx(e.target.files)} />
          <button className="btn" onClick={loadDemo}>Load demo data</button>
          <button className="btn" onClick={async () => download(`pulsetrail-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ activities: await store.activities(), daily: await store.daily(), profile: await store.profile() }), "application/json")}>Export backup (JSON)</button>
          <button className="btn danger" onClick={async () => { if (confirm("Delete all activities, health data and settings stored on this device?")) { await store.clearAll(); await appData.reload(); setMsg("All local data deleted."); } }}>Delete all data</button>
        </div>
        {msg && <p className="small">{msg}</p>}
        <p className="tiny muted" style={{ marginBottom: 0 }}>Everything is stored locally in your browser (IndexedDB). Google access tokens are held in memory only and never saved.</p>
      </Section>
    </div>
  );
}

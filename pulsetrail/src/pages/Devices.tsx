import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { DeviceArt } from "../components/DeviceArt";
import { Icon } from "../components/Icon";
import { ConfirmButton, Section, useLiveHr } from "../components/ui";
import { connectHeartRate, disconnectHeartRate } from "../devices/bleHeartRate";
import { selectedDevice } from "../devices/catalog";
import { connectGoogle, disconnectGoogle, googleConfigured, startLivePolling, stopLivePolling, syncHistory, wasConnected } from "../devices/googleHealth";
import { startSimulator, stopSimulator } from "../devices/simulator";
import { store } from "../lib/db";
import { download, parseGpx } from "../lib/gpx";
import { summarize } from "../lib/metrics";
import { appData } from "../state/app";
import { loadDemo } from "./Feed";

const ago = (t?: number) => {
  if (!t) return "never";
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

export function Devices() {
  const { ble, google, sim, hrNow, hrSource } = useLiveHr();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string>();
  const device = selectedDevice();
  const gConnected = google.status === "connected";

  async function importGpx(files: FileList | null) {
    if (!files?.length) return;
    let n = 0;
    for (const file of files) {
      try {
        const g = parseGpx(await file.text());
        const sum = summarize(g.points, g.sport, appData.get().profile);
        await appData.saveActivity({ id: crypto.randomUUID(), name: g.name, sport: g.sport, startTime: g.points[0].t, source: "recorded", ...sum });
        n++;
      } catch (e) {
        setMsg(`${file.name}: ${e instanceof Error ? e.message : e}`);
      }
    }
    if (n) setMsg(`Imported ${n} activit${n === 1 ? "y" : "ies"}.`);
  }

  return (
    <div className="stack" style={{ maxWidth: 900, margin: "0 auto" }}>
      <h1>Devices</h1>

      <section className="card hero" style={{ ["--tint" as string]: "var(--accent)" }}>
        <div className="row wrap" style={{ gap: 20 }}>
          <DeviceArt kind={device?.art ?? "band"} size={96} live={gConnected || ble.status === "connected"} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="small muted" style={{ fontWeight: 600 }}>{device ? "Your device" : "Get started"}</div>
            <h2 style={{ fontSize: 30 }}>{device?.name ?? "Connect Fitbit Air & Google Health"}</h2>
            <p className="muted small" style={{ margin: "6px 0 12px" }}>
              {gConnected ? `Google Health connected · last sync ${ago(google.lastSync)}` : "Sync sleep, recovery vitals, steps and workouts from Google Health, and stream live heart rate over Bluetooth."}
            </p>
            <Link to="/connect" className="btn primary"><Icon name="link" size={16} /> {device ? "Manage connection" : "Connect a device"}</Link>
          </div>
        </div>
      </section>

      {hrNow !== undefined && <div className="banner small"><span className="beat"><Icon name="heart" size={18} /></span> Live heart rate <b>{hrNow} bpm</b> from {hrSource === "ble" ? "Bluetooth" : hrSource === "google" ? "Google Health" : "the simulator"}.</div>}

      <div className="grid cols-3">
        <section className="card">
          <div className="conn-card">
            <span className={`conn-icon ${gConnected ? "live" : ""}`}><Icon name="cloud" size={22} /></span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>Google Health</div>
              <div className="tiny muted">{gConnected ? `Synced ${ago(google.lastSync)}${google.polling ? " · live HR on" : ""}` : google.status === "error" ? "Needs attention" : googleConfigured() ? "Ready to sign in" : "Not set up"}</div>
            </div>
          </div>
          {google.error && <p className="tiny" style={{ color: "var(--bad)" }}>{google.error}</p>}
          <div className="row wrap" style={{ marginTop: 12 }}>
            {gConnected ? (
              <>
                <button className="btn" onClick={() => syncHistory()} disabled={google.syncing}><Icon name="sync" size={15} /> {google.syncing ? "Syncing…" : "Sync"}</button>
                {google.polling ? <button className="btn" onClick={stopLivePolling}>Stop live</button> : <button className="btn" onClick={() => startLivePolling()}>Live HR</button>}
                <button className="btn ghost danger" onClick={disconnectGoogle}>Disconnect</button>
              </>
            ) : googleConfigured() ? (
              <button className="btn primary" onClick={connectGoogle}>{wasConnected() ? "Reconnect" : "Sign in"}</button>
            ) : <Link className="btn" to="/connect">Set up</Link>}
          </div>
        </section>

        <section className="card">
          <div className="conn-card">
            <span className={`conn-icon ${ble.status === "connected" ? "live" : ""}`}><Icon name="bluetooth" size={22} /></span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>Bluetooth heart rate</div>
              <div className="tiny muted">
                {ble.status === "connected" ? `${ble.device}${ble.battery !== undefined ? ` · battery ${ble.battery}%` : ""}` : ble.status === "reconnecting" ? "Reconnecting…" : ble.status === "unsupported" ? "Not available in this browser" : "Not paired"}
              </div>
            </div>
          </div>
          {ble.error && <p className="tiny" style={{ color: "var(--bad)" }}>{ble.error}</p>}
          <div className="row wrap" style={{ marginTop: 12 }}>
            {ble.status === "connected" || ble.status === "reconnecting"
              ? <button className="btn ghost danger" onClick={disconnectHeartRate}>Disconnect</button>
              : <button className="btn primary" onClick={connectHeartRate} disabled={ble.status === "unsupported" || ble.status === "connecting"}>Pair device</button>}
          </div>
        </section>

        <section className="card">
          <div className="conn-card">
            <span className={`conn-icon ${sim ? "live" : ""}`}><Icon name="sparkle" size={22} /></span>
            <div>
              <div style={{ fontWeight: 700 }}>Simulator</div>
              <div className="tiny muted">{sim ? "Streaming realistic HR and HRV" : "Try live features without a device"}</div>
            </div>
          </div>
          <div className="row wrap" style={{ marginTop: 12 }}>
            {sim ? <button className="btn" onClick={stopSimulator}>Stop</button> : <button className="btn" onClick={startSimulator}>Start simulator</button>}
          </div>
        </section>
      </div>

      <Section title="Your data">
        <div className="row wrap">
          <button className="btn" onClick={() => fileRef.current?.click()}><Icon name="plus" size={15} /> Import GPX</button>
          <input ref={fileRef} type="file" accept=".gpx,application/gpx+xml" multiple hidden onChange={(e) => importGpx(e.target.files)} />
          <button className="btn" onClick={loadDemo}><Icon name="sparkle" size={15} /> Load demo data</button>
          <button className="btn" onClick={async () => download(`pulsetrail-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await store.exportAll()), "application/json")}><Icon name="download" size={15} /> Export backup</button>
          <ConfirmButton label="Delete all data" confirmLabel="Tap again to delete everything" onConfirm={async () => { await store.clearAll().catch(() => undefined); await appData.reload(); setMsg("All local data deleted."); }} />
        </div>
        {msg && <p className="small">{msg}</p>}
        <p className="tiny muted" style={{ marginBottom: 0 }}><Icon name="lock" size={12} /> Everything stays in this browser. Google access tokens are held in memory only and never saved.</p>
      </Section>
    </div>
  );
}

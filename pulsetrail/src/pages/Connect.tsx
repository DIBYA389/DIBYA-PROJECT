import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DeviceArt } from "../components/DeviceArt";
import { Icon } from "../components/Icon";
import { Section, useLiveHr } from "../components/ui";
import { connectHeartRate, disconnectHeartRate } from "../devices/bleHeartRate";
import { DEVICES, selectDevice, selectedDevice, type DeviceInfo } from "../devices/catalog";
import { connectGoogle, disconnectGoogle, startAutoSync, startLivePolling, stopLivePolling, syncHistory, testConnection, wasConnected } from "../devices/googleHealth";
import { DEFAULT_TYPES, METRIC_LABEL, ghConfig, isValidClientId, resetGhConfig, saveGhConfig, type GhMetric } from "../devices/googleHealthConfig";
import { startSimulator } from "../devices/simulator";

const STEPS = ["Device", "Google Health", "Live heart rate", "Sync"] as const;

export function Connect() {
  const [device, setDevice] = useState<DeviceInfo | undefined>(selectedDevice() ?? DEVICES[0]);
  const [step, setStep] = useState(0);
  const { google, ble } = useLiveHr();
  const nav = useNavigate();
  const done = [!!device, google.status === "connected", ble.status === "connected", !!google.lastSync];

  return (
    <div style={{ maxWidth: 920, margin: "0 auto" }} className="stack">
      <div>
        <div className="small muted" style={{ fontWeight: 600 }}>Set up</div>
        <h1>Connect your wearable</h1>
        <p className="muted" style={{ marginBottom: 0 }}>Bring in your Fitbit Air data through Google Health, and add live heart rate over Bluetooth if your device supports it.</p>
      </div>
      <nav className="steps" aria-label="Setup steps">
        {STEPS.map((s, i) => (
          <button key={s} className={`${step === i ? "on" : ""} ${done[i] ? "done" : ""}`} onClick={() => setStep(i)} aria-current={step === i ? "step" : undefined}>
            <span className="n">{done[i] ? <Icon name="check" size={13} strokeWidth={3} /> : i + 1}</span>{s}
          </button>
        ))}
      </nav>

      {step === 0 && (
        <Section title="Which device do you use?">
          <div className="device-grid">
            {DEVICES.map((d) => (
              <button key={d.id} className={`device ${device?.id === d.id ? "on" : ""}`} onClick={() => { setDevice(d); selectDevice(d.id); }} aria-pressed={device?.id === d.id}>
                <div className="art"><DeviceArt kind={d.art} live={device?.id === d.id} /></div>
                <div><div style={{ fontWeight: 700 }}>{d.name}</div><div className="tiny muted">{d.family}</div></div>
                <div className="caps">
                  <span className={`cap ${d.cloud ? "yes" : ""}`}><Icon name="cloud" size={12} />{d.cloud ? "Google Health" : "No cloud"}</span>
                  <span className={`cap ${d.ble === "yes" ? "yes" : ""}`}><Icon name="bluetooth" size={12} />{d.ble === "yes" ? "Live HR" : d.ble === "check" ? "Live HR: check" : "No live HR"}</span>
                </div>
              </button>
            ))}
          </div>
          <div className="row" style={{ marginTop: 16 }}><span className="spacer" /><button className="btn primary" disabled={!device} onClick={() => setStep(device?.cloud ? 1 : 2)}>Continue <Icon name="chevron" size={16} /></button></div>
        </Section>
      )}

      {step === 1 && device && (device.cloud ? <GoogleStep onNext={() => setStep(2)} /> : (
        <Section title="Google Health">
          <p className="muted">{device.name} doesn't sync through Google Health. Skip ahead to pair it for live heart rate.</p>
          <button className="btn primary" onClick={() => setStep(2)}>Continue</button>
        </Section>
      ))}

      {step === 2 && device && (
        <Section title="Live heart rate over Bluetooth" right={<span className={`pill ${ble.status === "connected" ? "good" : ""}`}>{ble.status === "connected" ? `Paired · ${ble.device}` : ble.status === "unsupported" ? "Not supported in this browser" : "Not paired"}</span>}>
          <div className="conn-card">
            <DeviceArt kind={device.art} size={84} live={ble.status === "connected"} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ marginTop: 0 }}>{device.bleHowTo}</p>
              {ble.status === "unsupported" && <p className="small" style={{ color: "var(--warn)" }}>This browser can't use Bluetooth. Use Chrome or Edge on Android, Windows, macOS, Linux or ChromeOS. iPhone browsers don't support it.</p>}
              {ble.error && <p className="small" style={{ color: "var(--bad)" }}>{ble.error}</p>}
              <div className="row wrap">
                {ble.status === "connected"
                  ? <button className="btn danger" onClick={disconnectHeartRate}>Disconnect</button>
                  : <button className="btn primary" onClick={connectHeartRate} disabled={ble.status === "unsupported" || ble.status === "connecting"}><Icon name="bluetooth" size={16} /> {ble.status === "connecting" ? "Looking for devices…" : "Pair heart-rate device"}</button>}
                <button className="btn" onClick={startSimulator}>Try the simulator instead</button>
              </div>
            </div>
          </div>
          <div className="row" style={{ marginTop: 16 }}><button className="btn ghost" onClick={() => setStep(device.cloud ? 1 : 0)}><Icon name="back" size={16} /> Back</button><span className="spacer" /><button className="btn primary" onClick={() => setStep(3)}>{ble.status === "connected" ? "Continue" : "Skip for now"} <Icon name="chevron" size={16} /></button></div>
        </Section>
      )}

      {step === 3 && <SyncStep onFinish={() => nav("/today")} />}

      {google.status !== "connected" && wasConnected() && step !== 1 && (
        <div className="banner small"><Icon name="alert" size={18} /> Your Google session ended. <button className="btn" onClick={connectGoogle}>Reconnect Google</button></div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function GoogleStep({ onNext }: { onNext: () => void }) {
  const { google } = useLiveHr();
  const [clientId, setClientId] = useState(ghConfig().clientId);
  const [test, setTest] = useState<Awaited<ReturnType<typeof testConnection>>>();
  const [testing, setTesting] = useState(false);
  const [copied, setCopied] = useState(false);
  const valid = isValidClientId(clientId);
  const origin = window.location.origin;
  const copy = async () => {
    try { await navigator.clipboard.writeText(origin); setCopied(true); } catch { setCopied(false); }
  };
  const connected = google.status === "connected";

  return (
    <div className="grid cols-2">
      <Section title="Sign in with Google" right={<span className={`pill ${connected ? "good" : google.status === "error" ? "bad" : ""}`}>{connected ? "Connected" : google.status === "connecting" ? "Waiting for Google…" : google.status === "error" ? "Needs attention" : "Not connected"}</span>}>
        <div className="conn-card" style={{ marginBottom: 14 }}>
          <span className={`conn-icon ${connected ? "live" : ""}`}><Icon name="cloud" size={24} /></span>
          <div className="small muted">PulseTrail reads your Fitbit data from <b style={{ color: "var(--ink)" }}>Google Health</b>: steps, heart rate, HRV, sleep, SpO₂, workouts and more. Read-only. Your data stays in this browser, and the access token is never saved.</div>
        </div>
        <label className="field">
          <span>Google OAuth client ID</span>
          <input id="gh-client-id" value={clientId} spellCheck={false} placeholder="123456789-abc123.apps.googleusercontent.com" onChange={(e) => setClientId(e.target.value)} onBlur={() => valid && saveGhConfig({ clientId: clientId.trim() })} />
        </label>
        <div className="tiny" style={{ marginTop: 6, color: clientId && !valid ? "var(--bad)" : "var(--ink-3)" }}>
          {clientId && !valid ? "That doesn't look like a web client ID. It should end in .apps.googleusercontent.com." : valid ? "Looks good. Saved on this device." : "Paste the ID from step 4 on the right."}
        </div>
        {google.error && <p className="small" style={{ color: "var(--bad)" }}>{google.error}</p>}
        <div className="row wrap" style={{ marginTop: 14 }}>
          {!connected ? (
            <button className="btn primary" disabled={!valid || google.status === "connecting"} onClick={() => { saveGhConfig({ clientId: clientId.trim() }); void connectGoogle(); }}>
              <Icon name="link" size={16} /> {google.status === "connecting" ? "Opening Google…" : "Sign in with Google"}
            </button>
          ) : (
            <>
              <button className="btn" disabled={testing} onClick={async () => { setTesting(true); setTest(await testConnection()); setTesting(false); }}><Icon name="pulse" size={16} /> {testing ? "Testing…" : "Test connection"}</button>
              <button className="btn danger" onClick={disconnectGoogle}>Disconnect</button>
              <button className="btn primary" onClick={onNext}>Continue <Icon name="chevron" size={16} /></button>
            </>
          )}
        </div>
        {test && (
          <div className={`banner small`} style={{ marginTop: 12, borderColor: test.ok ? "var(--good)" : "var(--bad)", background: "none" }}>
            <Icon name={test.ok ? "check" : "alert"} size={18} /> <span>{test.message} <span className="muted">({test.ms} ms)</span></span>
          </div>
        )}
        {test?.sample && <details style={{ marginTop: 10 }}><summary>Sample record from Google</summary><pre className="sample">{test.sample}</pre></details>}
        {!connected && <button className="btn ghost small" style={{ marginTop: 10 }} onClick={onNext}>Skip Google for now</button>}
      </Section>

      <Section title="One-time Google setup">
        <ol className="ol">
          <li><span>Open <b>Google Cloud Console</b> and create (or pick) a project.</span></li>
          <li><span>Enable the <b>Google Health API</b> for that project.</span></li>
          <li><span>Configure the <b>OAuth consent screen</b>, add the Google Health read scopes, and add yourself as a <b>test user</b>.</span></li>
          <li><span>Create an <b>OAuth client ID</b> of type <b>Web application</b>, then copy its client ID into the box on the left.</span></li>
          <li>
            <span>Under <b>Authorized JavaScript origins</b>, add this site:
              <span className="row" style={{ marginTop: 6 }}>
                <code style={{ userSelect: "all", overflowWrap: "anywhere" }}>{origin}</code>
                <button className="btn small" onClick={copy}>{copied ? "Copied" : "Copy"}</button>
              </span>
            </span>
          </li>
        </ol>
        <p className="tiny muted" style={{ marginBottom: 0 }}>Google treats health scopes as restricted. Test users work right away; a public launch needs Google's verification. Google sign-in doesn't work inside the hosted preview, so connect from PulseTrail running on your own computer or site.</p>
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function SyncStep({ onFinish }: { onFinish: () => void }) {
  const { google } = useLiveHr();
  const [cfg, setCfg] = useState(ghConfig());
  const update = (patch: Partial<typeof cfg>) => setCfg(saveGhConfig(patch));
  const connected = google.status === "connected";
  const metrics = Object.keys(DEFAULT_TYPES) as GhMetric[];

  return (
    <div className="stack">
      <div className="grid cols-2">
        <Section title="What to sync">
          <div className="grid cols-2 keep" style={{ gap: 0, columnGap: 18 }}>
            {metrics.map((m) => (
              <label key={m} className="toggle"><span className="small">{METRIC_LABEL[m]}</span>
                <input type="checkbox" checked={cfg.enabled[m]} onChange={(e) => update({ enabled: { ...cfg.enabled, [m]: e.target.checked } })} aria-label={`Sync ${METRIC_LABEL[m]}`} />
              </label>
            ))}
          </div>
        </Section>
        <Section title="When to sync">
          <div className="grid cols-2">
            <label className="field"><span>Background sync while open</span>
              <select id="gh-auto" value={cfg.autoSyncMin} onChange={(e) => { update({ autoSyncMin: Number(e.target.value) }); if (connected) startAutoSync(); }}>
                <option value={0}>Off</option><option value={5}>Every 5 minutes</option><option value={15}>Every 15 minutes</option><option value={30}>Every 30 minutes</option><option value={60}>Every hour</option>
              </select>
            </label>
            <label className="field"><span>History on first sync</span>
              <select id="gh-history" value={cfg.historyDays} onChange={(e) => update({ historyDays: Number(e.target.value) })}>
                <option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option>
              </select>
            </label>
          </div>
          <label className="toggle" style={{ marginTop: 8 }}><span><b>Near-live heart rate</b><div className="tiny muted">Checks Google for new heart-rate readings every minute.</div></span>
            <input type="checkbox" checked={google.polling} disabled={!connected} onChange={(e) => (e.target.checked ? startLivePolling() : stopLivePolling())} />
          </label>
          <div className="row wrap" style={{ marginTop: 12 }}>
            <button className="btn primary" disabled={!connected || google.syncing} onClick={() => syncHistory(cfg.historyDays)}><Icon name="sync" size={16} /> {google.syncing ? "Syncing…" : "Sync now"}</button>
            {google.lastSync && <span className="tiny muted">Last synced {new Date(google.lastSync).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>}
            {!connected && <span className="tiny muted">Connect Google in step 2 to sync.</span>}
          </div>
        </Section>
      </div>

      {google.report && (
        <Section title="Last sync, by data type">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Data</th><th>Status</th><th>Records</th><th>Details</th></tr></thead>
              <tbody>
                {Object.entries(google.report).map(([m, r]) => (
                  <tr key={m}>
                    <td>{METRIC_LABEL[m as GhMetric] ?? m}</td>
                    <td>{r.ok ? <span className="pill good"><Icon name="check" size={12} /> OK</span> : <span className="pill bad"><Icon name="alert" size={12} /> Failed</span>}</td>
                    <td className="num">{r.count}</td>
                    <td className="tiny muted" style={{ maxWidth: 360, overflowWrap: "anywhere" }}>{r.error ?? (r.count ? "" : "No data in this period")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="tiny muted" style={{ marginBottom: 0 }}>If a type fails with 404 or 400, its name or the request format may differ from Google's current API. You can correct it under Advanced below.</p>
        </Section>
      )}

      <section className="card">
        <details>
          <summary>Advanced: API settings</summary>
          <div className="grid cols-2">
            <label className="field"><span>API base URL</span><input id="gh-base" value={cfg.baseUrl} onChange={(e) => update({ baseUrl: e.target.value })} spellCheck={false} /></label>
            <label className="field"><span>Scopes (one per line)</span><textarea id="gh-scopes" rows={3} value={cfg.scopes.join("\n")} onChange={(e) => update({ scopes: e.target.value.split(/\s+/).filter(Boolean) })} spellCheck={false} /></label>
          </div>
          <div className="grid cols-3" style={{ marginTop: 12 }}>
            {metrics.map((m) => (
              <label key={m} className="field"><span>{METRIC_LABEL[m]} data type</span><input id={`gh-type-${m}`} value={cfg.types[m]} onChange={(e) => update({ types: { ...cfg.types, [m]: e.target.value } })} spellCheck={false} /></label>
            ))}
          </div>
          <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={() => { const id = cfg.clientId; resetGhConfig(); setCfg(saveGhConfig({ clientId: id })); }}>Reset to defaults</button><span className="tiny muted">Changes save as you type and apply to the next sync. Resetting keeps your client ID.</span></div>
        </details>
      </section>

      <div className="row"><span className="spacer" /><Link className="btn" to="/devices">Devices overview</Link><button className="btn primary" onClick={onFinish}>Finish <Icon name="check" size={16} /></button></div>
    </div>
  );
}

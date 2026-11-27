/**
 * Live heart rate over Web Bluetooth using the standard GATT Heart Rate Service.
 *
 * Works with any wearable that broadcasts the standard HR profile — chest straps,
 * arm bands, and Fitbit/Google wearables that offer heart-rate sharing / "HR on
 * equipment" mode. Enable broadcasting on the device first, then pair here.
 *
 * Browser support: Chrome / Edge on Android, ChromeOS, Windows, macOS, Linux.
 * Not supported on iOS Safari (use the Google Health sync path there).
 */
import { live, pushHeartRate } from "../state/live";
import { parseHeartRateMeasurement } from "./hrParser";

let device: BluetoothDevice | undefined;
let manualDisconnect = false;

function setBle(patch: Partial<ReturnType<typeof live.get>["ble"]>) {
  live.set((s) => ({ ble: { ...s.ble, ...patch } }));
}

export async function connectHeartRate(): Promise<void> {
  if (!("bluetooth" in navigator)) {
    setBle({ status: "unsupported", error: "Web Bluetooth isn't available in this browser." });
    return;
  }
  try {
    setBle({ status: "connecting", error: undefined });
    device = await navigator.bluetooth.requestDevice({
      filters: [{ services: ["heart_rate"] }],
      optionalServices: ["battery_service", "device_information"],
    });
    manualDisconnect = false;
    device.addEventListener("gattserverdisconnected", onDisconnected);
    await subscribe(device);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // User closing the chooser is not an error worth shouting about.
    setBle(msg.includes("cancel") ? { status: "idle" } : { status: "error", error: msg });
  }
}

async function subscribe(d: BluetoothDevice) {
  const server = await d.gatt!.connect();
  const svc = await server.getPrimaryService("heart_rate");
  const ch = await svc.getCharacteristic("heart_rate_measurement");
  ch.addEventListener("characteristicvaluechanged", (ev) => {
    const v = (ev.target as BluetoothRemoteGATTCharacteristic).value;
    if (!v) return;
    const m = parseHeartRateMeasurement(v);
    if (m.contact === false) return;
    pushHeartRate(m.bpm, "ble", Date.now(), m.rr, m.contact);
  });
  await ch.startNotifications();
  setBle({ status: "connected", device: d.name ?? "Heart-rate sensor" });

  try {
    const bat = await (await server.getPrimaryService("battery_service")).getCharacteristic("battery_level");
    const read = async () => setBle({ battery: (await bat.readValue()).getUint8(0) });
    await read();
    bat.addEventListener("characteristicvaluechanged", (ev) => {
      const v = (ev.target as BluetoothRemoteGATTCharacteristic).value;
      if (v) setBle({ battery: v.getUint8(0) });
    });
    await bat.startNotifications().catch(() => undefined);
  } catch {
    /* battery service is optional */
  }
}

async function onDisconnected() {
  if (manualDisconnect || !device) {
    setBle({ status: "idle", device: undefined, battery: undefined });
    return;
  }
  // Exponential back-off reconnect: watches drop BLE links when the wrist turns or the phone sleeps.
  setBle({ status: "reconnecting" });
  for (let attempt = 0; attempt < 6; attempt++) {
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    if (manualDisconnect) return;
    try {
      await subscribe(device);
      return;
    } catch {
      /* retry */
    }
  }
  setBle({ status: "error", error: "Lost connection to the sensor." });
}

export function disconnectHeartRate() {
  manualDisconnect = true;
  device?.gatt?.disconnect();
  device = undefined;
  setBle({ status: "idle", device: undefined, battery: undefined });
}

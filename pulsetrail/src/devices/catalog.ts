/** Supported wearables and how each one reaches PulseTrail. */

export type BleSupport = "yes" | "check" | "no";

export interface DeviceInfo {
  id: string;
  name: string;
  family: string;
  art: "band" | "watch" | "strap";
  /** Syncs through the Google Health API (cloud). */
  cloud: boolean;
  /** Streams live heart rate over the standard Bluetooth HR profile. */
  ble: BleSupport;
  bleHowTo: string;
}

export const DEVICES: DeviceInfo[] = [
  {
    id: "fitbit-air", name: "Fitbit Air", family: "Google Fitbit", art: "band", cloud: true, ble: "check",
    bleHowTo: "On the Air or in the Fitbit app, look for a heart-rate sharing option (sometimes called HR on equipment) and turn it on. If there isn't one, your Air doesn't broadcast live HR: Google Health sync still gives you all your data, delayed by a few minutes.",
  },
  {
    id: "pixel-watch", name: "Pixel Watch", family: "Google", art: "watch", cloud: true, ble: "check",
    bleHowTo: "Check the watch's settings for heart-rate sharing. If your model offers it, enable it and pair here. Otherwise use Google Health sync.",
  },
  {
    id: "fitbit-charge", name: "Fitbit Charge 6", family: "Google Fitbit", art: "band", cloud: true, ble: "yes",
    bleHowTo: "On the Charge, open Settings and turn on heart-rate sharing, then start pairing here while sharing is active.",
  },
  {
    id: "fitbit-other", name: "Other Fitbit", family: "Google Fitbit", art: "band", cloud: true, ble: "check",
    bleHowTo: "Some Fitbit models can share heart rate over Bluetooth. Turn it on if your model has the option; otherwise rely on Google Health sync.",
  },
  {
    id: "strap", name: "Chest strap or arm band", family: "Any brand", art: "strap", cloud: false, ble: "yes",
    bleHowTo: "Wet the electrodes, put the strap on so it wakes up, then pair. Any strap that supports the standard Bluetooth heart-rate profile works.",
  },
];

const KEY = "pulsetrail.device";

export function selectedDevice(): DeviceInfo | undefined {
  try {
    const id = localStorage.getItem(KEY);
    return DEVICES.find((d) => d.id === id);
  } catch {
    return undefined;
  }
}

export function selectDevice(id: string) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* in-memory only */
  }
}

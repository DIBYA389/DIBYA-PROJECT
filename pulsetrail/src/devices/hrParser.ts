/**
 * Parser for the Bluetooth SIG Heart Rate Measurement characteristic (0x2A37).
 * Spec: Heart Rate Service 1.0, §3.1.
 */
export interface HrMeasurement {
  bpm: number;
  /** undefined = sensor doesn't report contact */
  contact?: boolean;
  energyKJ?: number;
  /** RR intervals in milliseconds */
  rr: number[];
}

export function parseHeartRateMeasurement(view: DataView): HrMeasurement {
  const flags = view.getUint8(0);
  const is16 = (flags & 0x01) !== 0;
  const contactSupported = (flags & 0x04) !== 0;
  const contactDetected = (flags & 0x02) !== 0;
  const hasEnergy = (flags & 0x08) !== 0;
  const hasRR = (flags & 0x10) !== 0;

  let o = 1;
  const bpm = is16 ? view.getUint16(o, true) : view.getUint8(o);
  o += is16 ? 2 : 1;

  let energyKJ: number | undefined;
  if (hasEnergy) {
    energyKJ = view.getUint16(o, true);
    o += 2;
  }
  const rr: number[] = [];
  if (hasRR) {
    for (; o + 1 < view.byteLength; o += 2) rr.push((view.getUint16(o, true) / 1024) * 1000);
  }
  return { bpm, contact: contactSupported ? contactDetected : undefined, energyKJ, rr };
}

/** Root-mean-square of successive RR differences (ms), with simple ectopic-beat filtering. */
export function rmssd(rr: number[]): number | undefined {
  // Compare each beat with the last *accepted* beat so one ectopic beat doesn't also reject its neighbour.
  const clean: number[] = [];
  for (const x of rr) {
    if (x <= 300 || x >= 2000) continue;
    const prev = clean[clean.length - 1];
    if (prev === undefined || Math.abs(x - prev) / prev < 0.2) clean.push(x);
  }
  if (clean.length < 3) return undefined;
  let s = 0;
  for (let i = 1; i < clean.length; i++) s += (clean[i] - clean[i - 1]) ** 2;
  return Math.sqrt(s / (clean.length - 1));
}

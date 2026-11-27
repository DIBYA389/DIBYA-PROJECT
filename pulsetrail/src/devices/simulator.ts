/** Simulated wearable: emits realistic HR (+RR) once per second for demos and testing. */
import { appData } from "../state/app";
import { live, pushHeartRate } from "../state/live";
import { nextHr } from "../lib/demo";

let timer: number | undefined;
let hr = 70;
/** 0 = rest … 1 = max effort. The recorder bumps this while a simulated activity is running. */
export let simEffort = 0.1;
export const setSimEffort = (e: number) => (simEffort = e);

export function startSimulator() {
  stopSimulator();
  live.set({ sim: true });
  timer = window.setInterval(() => {
    const { restingHr, maxHr } = appData.get().profile;
    const target = restingHr + (maxHr - restingHr) * simEffort;
    hr = nextHr(hr, target, 1, (Math.random() - 0.5) * 2.5);
    const rrMs = 60000 / hr;
    const rr = [rrMs * (1 + (Math.random() - 0.5) * 0.06)];
    pushHeartRate(Math.round(hr), "sim", Date.now(), rr, true);
  }, 1000);
}

export function stopSimulator() {
  if (timer) window.clearInterval(timer);
  timer = undefined;
  live.set({ sim: false });
}

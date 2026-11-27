/**
 * Body signals (early-warning when several vitals drift together) and a
 * rule-based "coach insights" feed. Everything is computed from the user's own
 * baselines; wording is deliberately non-diagnostic.
 */
import type { BodyDay } from "./body";
import { acwrZone, efficiencyFactor, type LoadDay } from "./performance";
import type { Activity, DailyHealth } from "./types";

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const sd = (xs: number[]) => {
  const m = mean(xs);
  return xs.length > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)) : 0;
};
const vals = (xs: (number | undefined)[]) => xs.filter((x): x is number => typeof x === "number");

export interface Signal {
  key: "restingHr" | "hrv" | "respiratoryRate" | "skinTemp" | "spo2";
  label: string;
  value: string;
  baseline: string;
}

export interface BodySignals {
  level: 0 | 1 | 2;
  signals: Signal[];
  headline: string;
}

/**
 * Flags vitals outside the personal normal range (≥ 14 days of baseline):
 * RHR ≥ +max(3 bpm, 1.5 SD), HRV ≤ −max(15 %, 1.5 SD), breathing ≥ +1 rpm,
 * skin temp ≥ +0.5 °C, SpO₂ ≤ −2 points. Two or more at once → elevated.
 */
export function bodySignals(today: DailyHealth | undefined, history: DailyHealth[]): BodySignals {
  const base = history.slice(-30);
  const out: Signal[] = [];
  if (today && base.length >= 14) {
    const rhr = vals(base.map((d) => d.restingHr));
    if (today.restingHr !== undefined && rhr.length >= 10 && today.restingHr >= mean(rhr) + Math.max(3, 1.5 * sd(rhr)))
      out.push({ key: "restingHr", label: "Resting heart rate is up", value: `${today.restingHr} bpm`, baseline: `${mean(rhr).toFixed(0)} bpm usual` });
    const hrv = vals(base.map((d) => d.hrv));
    if (today.hrv !== undefined && hrv.length >= 10 && today.hrv <= mean(hrv) - Math.max(mean(hrv) * 0.15, 1.5 * sd(hrv)))
      out.push({ key: "hrv", label: "HRV is down", value: `${today.hrv} ms`, baseline: `${mean(hrv).toFixed(0)} ms usual` });
    const rr = vals(base.map((d) => d.respiratoryRate));
    if (today.respiratoryRate !== undefined && rr.length >= 10 && today.respiratoryRate >= mean(rr) + 1)
      out.push({ key: "respiratoryRate", label: "Breathing rate is up", value: `${today.respiratoryRate} rpm`, baseline: `${mean(rr).toFixed(1)} rpm usual` });
    if (today.skinTempDelta !== undefined && today.skinTempDelta >= 0.5)
      out.push({ key: "skinTemp", label: "Skin temperature is up", value: `+${today.skinTempDelta.toFixed(1)} °C`, baseline: "vs your baseline" });
    const ox = vals(base.map((d) => d.spo2));
    if (today.spo2 !== undefined && ox.length >= 10 && today.spo2 <= mean(ox) - 2)
      out.push({ key: "spo2", label: "Blood oxygen is lower", value: `${today.spo2}%`, baseline: `${mean(ox).toFixed(1)}% usual` });
  }
  const level = out.length >= 2 ? 2 : out.length === 1 ? 1 : 0;
  const headline = level === 2
    ? "Several vitals are outside your normal range. This pattern can show up with illness, heavy stress, alcohol or poor sleep. Consider an easy day."
    : level === 1 ? "One vital is outside your normal range. Worth keeping an eye on." : "All vitals are within your normal range.";
  return { level, signals: out, headline };
}

export interface Insight {
  icon: string;
  tone: "good" | "warn" | "info";
  title: string;
  detail: string;
}

/** Plain-language observations about recent trends, most notable first. */
export function coachInsights(body: BodyDay[], activities: Activity[], load: LoadDay[], prsThisWeek: number): Insight[] {
  const out: (Insight & { score: number })[] = [];
  const last7 = body.slice(-7), prev28 = body.slice(-35, -7);

  const hrv7 = vals(last7.map((b) => b.health?.hrv)), hrv28 = vals(prev28.map((b) => b.health?.hrv));
  if (hrv7.length >= 4 && hrv28.length >= 10) {
    const ch = (mean(hrv7) / mean(hrv28) - 1) * 100;
    if (Math.abs(ch) >= 4) out.push({ score: Math.abs(ch), icon: "pulse", tone: ch > 0 ? "good" : "warn", title: `HRV ${ch > 0 ? "up" : "down"} ${Math.abs(ch).toFixed(0)}% this week`, detail: ch > 0 ? "Your nervous system is handling training well. A good window for harder sessions." : "Your body is under more stress than usual. Prioritise sleep and keep intensity in check." });
  }
  const rhr7 = vals(last7.map((b) => b.health?.restingHr)), rhr28 = vals(prev28.map((b) => b.health?.restingHr));
  if (rhr7.length >= 4 && rhr28.length >= 10) {
    const d = mean(rhr7) - mean(rhr28);
    if (Math.abs(d) >= 1.5) out.push({ score: Math.abs(d) * 4, icon: "heart", tone: d < 0 ? "good" : "warn", title: `Resting HR ${d < 0 ? "down" : "up"} ${Math.abs(d).toFixed(1)} bpm`, detail: d < 0 ? "A falling resting heart rate usually means improving aerobic fitness." : "A rising resting heart rate can mean accumulated fatigue, stress or oncoming illness." });
  }
  const cons = vals(last7.map((b) => b.consistency));
  if (cons.length >= 4) {
    const c = mean(cons);
    out.push({ score: c < 70 ? 14 : 4, icon: "moon", tone: c >= 80 ? "good" : c < 70 ? "warn" : "info", title: `Sleep consistency ${c.toFixed(0)}%`, detail: c >= 80 ? "Regular bed and wake times are one of the strongest drivers of good recovery. Keep it up." : "Your bed and wake times vary a lot. Anchoring your wake time is the quickest way to improve sleep quality." });
  }
  const debt = body.at(-1)?.sleepDebt ?? 0;
  if (debt >= 90) out.push({ score: debt / 10, icon: "moon", tone: "warn", title: `${Math.round(debt / 60 * 10) / 10} h of sleep debt`, detail: "An earlier bedtime for the next few nights will repay it faster than one long lie-in." });

  const lastLoad = load.at(-1);
  if (lastLoad?.acwr !== undefined) {
    const z = acwrZone(lastLoad.acwr);
    if (z !== "optimal") out.push({ score: z === "high" ? 20 : 10, icon: "bolt", tone: z === "low" ? "info" : "warn", title: `Load ratio ${lastLoad.acwr.toFixed(2)}`, detail: z === "low" ? "Training is well below your recent norm. Fine for a recovery week; otherwise build back gradually." : "This week's load is spiking compared with your last month. Injury risk rises above 1.5; add an easy day." });
    else out.push({ score: 3, icon: "bolt", tone: "good", title: `Load ratio ${lastLoad.acwr.toFixed(2)}: in the sweet spot`, detail: "Your training load is rising at a sustainable rate." });
  }

  // Aerobic efficiency: easy runs, last 3 weeks vs the 6 before.
  const ef = (since: number, until: number) => vals(activities.filter((a) => a.sport === "run" && a.startTime >= since && a.startTime < until).map(efficiencyFactor));
  const now = Date.now();
  const efNow = ef(now - 21 * 864e5, now), efPrev = ef(now - 63 * 864e5, now - 21 * 864e5);
  if (efNow.length >= 3 && efPrev.length >= 3) {
    const ch = (mean(efNow) / mean(efPrev) - 1) * 100;
    if (Math.abs(ch) >= 2) out.push({ score: Math.abs(ch) * 1.5, icon: "chart", tone: ch > 0 ? "good" : "info", title: `Running efficiency ${ch > 0 ? "up" : "down"} ${Math.abs(ch).toFixed(1)}%`, detail: ch > 0 ? "You're covering more ground per heartbeat than last month. That's aerobic fitness improving." : "Less ground per heartbeat than last month, often because of heat, fatigue or harder terrain." });
  }
  if (prsThisWeek > 0) out.push({ score: 12 + prsThisWeek, icon: "trophy", tone: "good", title: `${prsThisWeek} personal record${prsThisWeek > 1 ? "s" : ""} this week`, detail: "Recent training is paying off. Check the achievements on your activities." });

  // Best day of the week for recovery.
  const byDow = new Map<number, number[]>();
  for (const b of body.slice(-56)) if (b.recovery) {
    const d = new Date(`${b.date}T12:00`).getDay();
    byDow.set(d, [...(byDow.get(d) ?? []), b.recovery.score]);
  }
  if (byDow.size === 7) {
    const ranked = [...byDow].map(([d, v]) => ({ d, m: mean(v) })).sort((a, b) => b.m - a.m);
    const name = (d: number) => new Date(2026, 0, 4 + d).toLocaleDateString([], { weekday: "long" });
    if (ranked[0].m - ranked[6].m >= 8) out.push({ score: 6, icon: "calendar", tone: "info", title: `${name(ranked[0].d)}s are your best-recovered days`, detail: `Average recovery ${ranked[0].m.toFixed(0)}% vs ${ranked[6].m.toFixed(0)}% on ${name(ranked[6].d)}s. Plan key workouts accordingly.` });
  }
  return out.sort((a, b) => b.score - a.score).map(({ score: _s, ...i }) => i);
}

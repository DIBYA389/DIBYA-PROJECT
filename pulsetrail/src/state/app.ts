import { store } from "../lib/db";
import { DEFAULT_PROFILE, type Activity, type DailyHealth, type Gear, type JournalEntry, type Profile, type Route, type Segment } from "../lib/types";
import { createStore } from "./createStore";
import type { Plan } from "../lib/plan";

interface AppState {
  loaded: boolean;
  activities: Activity[];
  daily: DailyHealth[];
  profile: Profile;
  gear: Gear[];
  segments: Segment[];
  routes: Route[];
  journal: JournalEntry[];
  plan?: Plan;
}

const s = createStore<AppState>({ loaded: false, activities: [], daily: [], profile: DEFAULT_PROFILE, gear: [], segments: [], routes: [], journal: [] });

type ListKey = "gear" | "segments" | "routes" | "journal";
const keyOf = (name: ListKey, v: Gear | Segment | Route | JournalEntry) => (name === "journal" ? (v as JournalEntry).date : (v as Gear).id);

export const appData = {
  ...s,
  async reload() {
    try {
      const [activities, daily, profile, gear, segments, routes, journal, plan] = await Promise.all([
        store.activities(), store.daily(), store.profile(), store.list("gear"), store.list("segments"), store.list("routes"), store.list("journal"), store.getKv<Plan>("plan"),
      ]);
      journal.sort((a, b) => a.date.localeCompare(b.date));
      s.set({ loaded: true, activities, daily, profile: { ...DEFAULT_PROFILE, ...profile }, gear, segments, routes, journal, plan });
    } catch (e) {
      // Storage blocked (private window, sandboxed preview): keep working in memory for this session.
      console.warn("[storage] unavailable, running in memory", e);
      s.set({ loaded: true });
    }
  },
  async savePlan(plan: Plan | undefined) {
    await (plan ? store.setKv("plan", plan) : store.delKv("plan")).catch(() => undefined);
    s.set({ plan });
  },
  async saveProfile(p: Profile) {
    await store.setProfile(p).catch(() => undefined);
    s.set({ profile: p });
  },
  async saveActivity(a: Activity) {
    await store.putActivity(a).catch(() => undefined);
    s.set((st) => ({ activities: [a, ...st.activities.filter((x) => x.id !== a.id)].sort((x, y) => y.startTime - x.startTime) }));
  },
  async deleteActivity(id: string) {
    await store.deleteActivity(id).catch(() => undefined);
    s.set((st) => ({ activities: st.activities.filter((x) => x.id !== id) }));
  },
  /** Insert or replace an item in one of the list stores (gear, segments, routes, journal). */
  async upsert<K extends ListKey>(name: K, v: AppState[K][number]) {
    await store.put(name, v as never).catch(() => undefined);
    s.set((st) => {
      const list = (st[name] as (Gear | Segment | Route | JournalEntry)[]).filter((x) => keyOf(name, x) !== keyOf(name, v));
      const next = [...list, v];
      if (name === "journal") (next as JournalEntry[]).sort((a, b) => a.date.localeCompare(b.date));
      return { [name]: next } as Partial<AppState>;
    });
  },
  async remove(name: ListKey, key: string) {
    await store.remove(name, key).catch(() => undefined);
    s.set((st) => ({ [name]: (st[name] as (Gear | Segment | Route | JournalEntry)[]).filter((x) => keyOf(name, x) !== key) }) as Partial<AppState>);
  },
};

import { store } from "../lib/db";
import { DEFAULT_PROFILE, type Activity, type DailyHealth, type Profile } from "../lib/types";
import { createStore } from "./createStore";

interface AppState {
  loaded: boolean;
  activities: Activity[];
  daily: DailyHealth[];
  profile: Profile;
}

const s = createStore<AppState>({ loaded: false, activities: [], daily: [], profile: DEFAULT_PROFILE });

export const appData = {
  ...s,
  async reload() {
    try {
      const [activities, daily, profile] = await Promise.all([store.activities(), store.daily(), store.profile()]);
      s.set({ loaded: true, activities, daily, profile: { ...DEFAULT_PROFILE, ...profile } });
    } catch (e) {
      // Storage blocked: keep whatever is in memory so the app still works for this session.
      console.warn("[storage] unavailable, running in memory", e);
      s.set({ loaded: true });
    }
  },
  async saveProfile(p: Profile) {
    await store.setProfile(p).catch(() => undefined);
    s.set({ profile: p });
  },
  async saveActivity(a: Activity) {
    try {
      await store.putActivity(a);
      await appData.reload();
    } catch {
      s.set((st) => ({ activities: [a, ...st.activities.filter((x) => x.id !== a.id)].sort((x, y) => y.startTime - x.startTime) }));
    }
  },
  async deleteActivity(id: string) {
    await store.deleteActivity(id).catch(() => undefined);
    s.set((st) => ({ activities: st.activities.filter((x) => x.id !== id) }));
  },
};

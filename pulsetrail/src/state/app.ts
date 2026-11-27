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
    const [activities, daily, profile] = await Promise.all([store.activities(), store.daily(), store.profile()]);
    s.set({ loaded: true, activities, daily, profile: { ...DEFAULT_PROFILE, ...profile } });
  },
  async saveProfile(p: Profile) {
    await store.setProfile(p);
    s.set({ profile: p });
  },
  async saveActivity(a: Activity) {
    await store.putActivity(a);
    await appData.reload();
  },
  async deleteActivity(id: string) {
    await store.deleteActivity(id);
    await appData.reload();
  },
};

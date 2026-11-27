import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Activity, DailyHealth, Gear, JournalEntry, Profile, Route, Segment } from "./types";

interface Schema extends DBSchema {
  activities: { key: string; value: Activity; indexes: { byStart: number } };
  daily: { key: string; value: DailyHealth };
  kv: { key: string; value: unknown };
  gear: { key: string; value: Gear };
  segments: { key: string; value: Segment };
  routes: { key: string; value: Route };
  journal: { key: string; value: JournalEntry };
}

type ListStore = "gear" | "segments" | "routes" | "journal";

let dbp: Promise<IDBPDatabase<Schema>> | undefined;

function db() {
  dbp ??= openDB<Schema>("pulsetrail", 2, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        const a = d.createObjectStore("activities", { keyPath: "id" });
        a.createIndex("byStart", "startTime");
        d.createObjectStore("daily", { keyPath: "date" });
        d.createObjectStore("kv");
      }
      if (oldVersion < 2) {
        d.createObjectStore("gear", { keyPath: "id" });
        d.createObjectStore("segments", { keyPath: "id" });
        d.createObjectStore("routes", { keyPath: "id" });
        d.createObjectStore("journal", { keyPath: "date" });
      }
    },
  });
  return dbp;
}

export const store = {
  async activities(): Promise<Activity[]> {
    const all = await (await db()).getAllFromIndex("activities", "byStart");
    return all.reverse();
  },
  async putActivity(a: Activity) {
    await (await db()).put("activities", a);
  },
  async putActivities(list: Activity[]) {
    const tx = (await db()).transaction("activities", "readwrite");
    await Promise.all([...list.map((a) => tx.store.put(a)), tx.done]);
  },
  async deleteActivity(id: string) {
    await (await db()).delete("activities", id);
  },
  async daily(): Promise<DailyHealth[]> {
    return (await db()).getAll("daily"); // keys are yyyy-mm-dd so this is date-sorted
  },
  /** Merge by date so partial syncs (e.g. only steps) don't erase other fields. */
  async mergeDaily(list: DailyHealth[]) {
    const tx = (await db()).transaction("daily", "readwrite");
    for (const d of list) {
      const prev = await tx.store.get(d.date);
      await tx.store.put({ ...prev, ...stripUndefined(d) } as DailyHealth);
    }
    await tx.done;
  },
  async list<S extends ListStore>(name: S): Promise<Schema[S]["value"][]> {
    return (await db()).getAll(name);
  },
  async put<S extends ListStore>(name: S, v: Schema[S]["value"]) {
    await (await db()).put(name, v as never);
  },
  async putMany<S extends ListStore>(name: S, vs: Schema[S]["value"][]) {
    const tx = (await db()).transaction(name, "readwrite");
    await Promise.all([...vs.map((v) => tx.store.put(v as never)), tx.done]);
  },
  async remove(name: ListStore, key: string) {
    await (await db()).delete(name, key);
  },
  async getKv<T>(key: string): Promise<T | undefined> {
    return (await (await db()).get("kv", key)) as T | undefined;
  },
  async setKv(key: string, v: unknown) {
    await (await db()).put("kv", v, key);
  },
  async delKv(key: string) {
    await (await db()).delete("kv", key);
  },
  async profile(): Promise<Profile | undefined> {
    return (await (await db()).get("kv", "profile")) as Profile | undefined;
  },
  async setProfile(p: Profile) {
    await (await db()).put("kv", p, "profile");
  },
  async clearAll() {
    const d = await db();
    await Promise.all((["activities", "daily", "kv", "gear", "segments", "routes", "journal"] as const).map((s) => d.clear(s)));
  },
  async exportAll() {
    const d = await db();
    const [activities, daily, gear, segments, routes, journal, profile, plan] = await Promise.all([
      store.activities(), d.getAll("daily"), d.getAll("gear"), d.getAll("segments"), d.getAll("routes"), d.getAll("journal"), store.profile(), store.getKv("plan"),
    ]);
    return { version: 2, exportedAt: new Date().toISOString(), profile, activities, daily, gear, segments, routes, journal, plan };
  },
};

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

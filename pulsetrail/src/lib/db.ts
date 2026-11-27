import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Activity, DailyHealth, Profile } from "./types";

interface Schema extends DBSchema {
  activities: { key: string; value: Activity; indexes: { byStart: number } };
  daily: { key: string; value: DailyHealth };
  kv: { key: string; value: unknown };
}

let dbp: Promise<IDBPDatabase<Schema>> | undefined;

function db() {
  dbp ??= openDB<Schema>("pulsetrail", 1, {
    upgrade(d) {
      const a = d.createObjectStore("activities", { keyPath: "id" });
      a.createIndex("byStart", "startTime");
      d.createObjectStore("daily", { keyPath: "date" });
      d.createObjectStore("kv");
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
      const merged = { ...prev, ...stripUndefined(d) } as DailyHealth;
      await tx.store.put(merged);
    }
    await tx.done;
  },
  async profile(): Promise<Profile | undefined> {
    return (await (await db()).get("kv", "profile")) as Profile | undefined;
  },
  async setProfile(p: Profile) {
    await (await db()).put("kv", p, "profile");
  },
  async get<T>(key: string): Promise<T | undefined> {
    return (await (await db()).get("kv", key)) as T | undefined;
  },
  async set(key: string, v: unknown) {
    await (await db()).put("kv", v, key);
  },
  async clearAll() {
    const d = await db();
    await Promise.all([d.clear("activities"), d.clear("daily"), d.clear("kv")]);
  },
};

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

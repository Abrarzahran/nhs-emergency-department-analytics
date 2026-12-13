import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback } from 'react';
import { db, alive, setSetting, type RecordTable } from '@/db/db';
import { SETTING_DEFAULTS, type SettingKey, type SettingsMap } from '@/domain/settings';
import type * as T from '@/db/types';

import type { Table } from 'dexie';
type RowOf<K extends RecordTable> = (typeof db)[K] extends Table<infer R, any, any> ? R : never;

/** Live, non-deleted rows of a table. `undefined` while loading, which components render as skeletons. */
export function useRows<K extends RecordTable>(table: K): RowOf<K>[] | undefined {
  return useLiveQuery(async () => alive((await (db as any)[table].toArray()) as any[]) as RowOf<K>[], [table]);
}
export function useRow<K extends RecordTable>(table: K, id: string | undefined): RowOf<K> | undefined | null {
  return useLiveQuery(async () => (id ? (((await (db as any)[table].get(id)) as RowOf<K>) ?? null) : null), [table, id]);
}

/** Merge persisted setting with defaults so newly added fields never break old data. */
export function useSetting<K extends SettingKey>(key: K): [SettingsMap[K], (v: SettingsMap[K]) => Promise<void>, boolean] {
  const row = useLiveQuery(async () => ({ v: (await db.settings.get(key))?.value }), [key]);
  const def = SETTING_DEFAULTS[key];
  let value: SettingsMap[K] = def;
  if (row && row.v !== undefined) {
    const v = row.v as any;
    value = (Array.isArray(def) || def === null || typeof def !== 'object' ? v ?? def : { ...(def as object), ...v }) as SettingsMap[K];
  }
  const set = useCallback(async (v: SettingsMap[K]) => { await setSetting(key, v); }, [key]);
  return [value, set, row !== undefined];
}

export type { T };

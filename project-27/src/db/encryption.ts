/**
 * Encryption at rest for IndexedDB, as a Dexie DBCore middleware.
 *
 * Each stored row becomes { <primary key + indexed fields in plaintext>, __enc: AES-256-GCM(JSON of the whole record) }.
 * Primary keys and indexed fields stay readable because IndexedDB needs them to query. That is a deliberate, documented metadata leak
 * (ids, dates, account ids, stages, hashes). All free text, amounts, names, notes and settings are inside the ciphertext.
 * The middleware sits below Dexie's hooks, so hooks and application code always see plaintext.
 */
import Dexie, { type DBCore, type DBCoreTable, type DBCoreCursor, type Middleware } from 'dexie';
import { openSync, sealSync, utf8, decodeUtf8 } from '@/security/crypto';

const ENC = '__enc';
let dataKey: Uint8Array | null = null;
let strict = false;

export class VaultLockedError extends Error { constructor() { super('The vault is locked'); this.name = 'VaultLockedError'; } }

export function setDataKey(k: Uint8Array | null) { dataKey = k; }
export const hasDataKey = () => dataKey !== null;
/** In strict mode a stored row without ciphertext is rejected. Off only while migrating a legacy plaintext database. */
export function setStrict(v: boolean) { strict = v; }

const getPath = (o: any, path: string) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
const setPath = (o: any, path: string, v: unknown) => { const ks = path.split('.'); let c = o; ks.slice(0, -1).forEach((k) => (c = c[k] ??= {})); c[ks[ks.length - 1]] = v; };

function plainPaths(table: DBCoreTable): string[] {
  const s = table.schema; const out = new Set<string>();
  const add = (kp: string | string[] | null | undefined) => { if (typeof kp === 'string' && kp) out.add(kp); else if (Array.isArray(kp)) kp.forEach((k) => out.add(k)); };
  add(s.primaryKey.keyPath); s.indexes.forEach((i) => add(i.keyPath));
  return [...out];
}
const aadFor = (table: DBCoreTable, row: any): string => {
  const kp = table.schema.primaryKey.keyPath; const auto = table.schema.primaryKey.autoIncrement;
  return auto || typeof kp !== 'string' ? table.name : `${table.name}:${String(getPath(row, kp))}`;
};

function encryptRow(table: DBCoreTable, paths: string[], row: any): any {
  if (!dataKey) throw new VaultLockedError();
  if (row == null || typeof row !== 'object') return row;
  const out: any = {};
  for (const p of paths) { const v = getPath(row, p); if (v !== undefined) setPath(out, p, v); }
  out[ENC] = sealSync(dataKey, utf8(JSON.stringify(row)), aadFor(table, row));
  return out;
}
function decryptRow(table: DBCoreTable, row: any): any {
  if (row == null || typeof row !== 'object') return row;
  if (!(ENC in row)) { if (strict) throw new Error(`Unencrypted record found in ${table.name}`); return row; }
  if (!dataKey) throw new VaultLockedError();
  const { [ENC]: blob, ...plain } = row;
  const body = JSON.parse(decodeUtf8(openSync(dataKey, blob as Uint8Array, aadFor(table, plain))));
  return { ...body, ...plain };
}
function findDescriptor(o: object, prop: string): PropertyDescriptor | undefined {
  for (let p: any = o; p; p = Object.getPrototypeOf(p)) { const d = Object.getOwnPropertyDescriptor(p, prop); if (d) return d; }
}

export const encryptionMiddleware: Middleware<DBCore> = {
  stack: 'dbcore', name: 'p27-encryption', level: -3,
  create(down) {
    return {
      ...down,
      table(name) {
        const t = down.table(name); const paths = plainPaths(t);
        return {
          ...t,
          get: (req) => t.get(req).then((r) => decryptRow(t, r)),
          getMany: (req) => t.getMany(req).then((rs) => rs.map((r) => decryptRow(t, r))),
          query: (req) => t.query(req).then((res) => (req.values === false ? res : { ...res, result: res.result.map((r: any) => decryptRow(t, r)) })),
          mutate: (req) => {
            if ((req.type === 'add' || req.type === 'put') && req.values) {
              try { return t.mutate({ ...req, values: req.values.map((v: any) => encryptRow(t, paths, v)) }); } catch (e) { return Promise.reject(e); }
            }
            return t.mutate(req);
          },
          openCursor: (req) => t.openCursor(req).then((cursor: DBCoreCursor | null) => {
            if (!cursor || req.values === false) return cursor;
            const d = findDescriptor(cursor, 'value'); if (!d) return cursor;
            // Real browsers expose `value` as a prototype accessor. fake-indexeddb uses a plain property, so support both.
            let held = d.value;
            Object.defineProperty(cursor, 'value', { configurable: true, get: () => decryptRow(t, d.get ? d.get.call(cursor) : held), set: (v) => { held = v; } });
            return cursor;
          }),
        };
      },
    };
  },
};

let installed = false;
export function installEncryption(db: Dexie) { if (installed) return; db.use(encryptionMiddleware); installed = true; }

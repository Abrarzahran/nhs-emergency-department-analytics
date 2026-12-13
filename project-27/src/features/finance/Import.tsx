import { useMemo, useRef, useState } from 'react';
import { FileUp, Link2 } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, ListRow, ProvBadge } from '@/ui/primitives';
import { Field, Select } from '@/ui/forms';
import { useToast } from '@/ui/overlay';
import { useFinanceData } from './data';
import { parseCsv } from '@/domain/csv';
import { applyRules, findHeader, hashRows, mapRows, PRESETS, shortHash, type Mapping, type ParsedRow } from '@/domain/bankImport';
import { db, create } from '@/db/db';
import { useRows } from '@/hooks/data';
import { fmtMoney } from '@/lib/money';
import { fmtDate, fmtDayShort, uid } from '@/lib/dates';
import type { Txn, TxnKind } from '@/db/types';
import { cx } from '@/lib/cx';

const MAX_BYTES = 5 * 1024 * 1024;

interface Prepared { row: ParsedRow; hash: string; status: 'new' | 'duplicate' | 'error'; kind: TxnKind; categoryId: string | null; transferHint: boolean }

export default function ImportPage() {
  const { accounts, txns, categories } = useFinanceData();
  const rules = useRows('categoryRules'); const history = useRows('imports');
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [filename, setFilename] = useState(''); const [rows, setRows] = useState<string[][]>([]); const [err, setErr] = useState('');
  const [headerIdx, setHeaderIdx] = useState(0); const [presetId, setPresetId] = useState('generic'); const [map, setMap] = useState<Mapping | null>(null);
  const [accountId, setAccountId] = useState('');
  const [busy, setBusy] = useState(false);
  const header = rows[headerIdx] ?? [];

  async function onFile(file: File | undefined) {
    setErr('');
    if (!file) return;
    if (file.size > MAX_BYTES) { setErr('That file is over 5 MB. Export a shorter date range.'); return; }
    if (!/\.(csv|txt)$/i.test(file.name) && !file.type.includes('csv') && !file.type.includes('text')) { setErr('Please choose a CSV file. For PDF statements, export CSV from the bank app or website instead.'); return; }
    const text = await file.text();
    const parsed = parseCsv(text);
    if (parsed.length < 2) { setErr('No rows found in that file.'); return; }
    const h = findHeader(parsed); const p = PRESETS.find((x) => x.match(parsed[h]))!;
    setRows(parsed); setFilename(file.name); setHeaderIdx(h); setPresetId(p.id); setMap(p.build(parsed[h]));
    const guess = accounts.find((a) => a.institution.toLowerCase().includes(p.id) || a.name.toLowerCase().includes(p.id));
    if (guess) setAccountId(guess.id);
  }

  const mapValid = !!map && map.date >= 0 && map.description >= 0 && (map.amount >= 0 || map.debit >= 0 || map.credit >= 0);
  const prepared: Prepared[] = useMemo(() => {
    if (!map || !mapValid || !accountId) return [];
    const parsed = mapRows(rows, headerIdx, map);
    const ok = parsed.filter((r) => !r.error);
    const hashes = hashRows(accountId, ok.map((r) => ({ date: r.date!, amount: r.amount!, description: r.description })));
    const existing = new Set(txns.filter((t) => t.accountId === accountId && t.importHash).map((t) => t.importHash));
    const existingManual = txns.filter((t) => t.accountId === accountId && !t.importHash);
    let k = 0;
    const others = txns.filter((t) => t.accountId !== accountId);
    return parsed.map((r) => {
      if (r.error) return { row: r, hash: '', status: 'error' as const, kind: 'expense' as TxnKind, categoryId: null, transferHint: false };
      const hash = shortHash(hashes[k++]);
      const dupImport = existing.has(hash);
      // a manually entered transaction with the same date/amount is probably the same item: flag it as duplicate too
      const dupManual = existingManual.some((t) => t.date === r.date && t.amount === r.amount);
      const catId = applyRules(r.description, rules ?? []);
      const transferHint = others.some((t) => t.amount === -r.amount! && Math.abs((Date.parse(t.date) - Date.parse(r.date!)) / 86400000) <= 3 && t.kind !== 'transfer');
      return { row: r, hash, status: dupImport || dupManual ? 'duplicate' as const : 'new' as const, kind: (r.amount! > 0 ? 'income' : 'expense') as TxnKind, categoryId: catId, transferHint };
    });
  }, [rows, headerIdx, map, mapValid, accountId, txns, rules]);

  const counts = { new: prepared.filter((p) => p.status === 'new').length, dup: prepared.filter((p) => p.status === 'duplicate').length, err: prepared.filter((p) => p.status === 'error').length };
  const [asTransfer, setAsTransfer] = useState<Set<number>>(new Set());
  const [includeDup, setIncludeDup] = useState<Set<number>>(new Set());

  async function commit() {
    setBusy(true);
    try {
      const importId = uid();
      const toAdd = prepared.map((p, i) => ({ p, i })).filter(({ p, i }) => p.status === 'new' || (p.status === 'duplicate' && includeDup.has(i)));
      const dates = toAdd.map(({ p }) => p.row.date!).sort();
      await db.transaction('rw', db.txns, db.imports, async () => {
        const batch: Partial<Txn>[] = toAdd.map(({ p, i }) => {
          const t = asTransfer.has(i);
          // forced duplicates get a unique hash so they remain re-import safe
          const hash = p.status === 'duplicate' ? `${p.hash}-f${importId.slice(0, 4)}` : p.hash;
          return { id: uid(), accountId, date: p.row.date!, amount: p.row.amount!, description: p.row.description, kind: t ? 'transfer' : p.kind, categoryId: t ? null : p.categoryId, transferGroupId: t ? uid() : undefined, source: 'import', importId, importHash: hash };
        });
        await db.txns.bulkAdd(batch as Txn[]);
        await create('imports', { id: importId, filename, accountId, preset: presetId, rows: prepared.length, added: batch.length, duplicates: counts.dup - [...includeDup].length, skipped: counts.err, dateFrom: dates[0], dateTo: dates[dates.length - 1] });
      });
      toast({ title: `Imported ${toAdd.length} transactions`, action: { label: 'Review', onClick: () => (location.href = '/finance/transactions') } });
      setRows([]); setMap(null); setFilename(''); setAsTransfer(new Set()); setIncludeDup(new Set());
    } catch (e) { setErr(`Import failed and nothing was saved: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setBusy(false); }
  }
  const col = (label: string, key: keyof Mapping, optional = false) => (
    <Field label={label} key={key}><Select value={map ? String(map[key]) : '-1'} onChange={(e) => map && setMap({ ...map, [key]: Number(e.target.value) })}>{optional && <option value="-1">None</option>}{!optional && <option value="-1">Choose column</option>}{header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}</Select></Field>
  );
  const accName = (id: string) => accounts.find((a) => a.id === id)?.name ?? 'Unknown';
  const catName = (id: string | null) => categories.find((c) => c.id === id)?.name;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Import a bank statement CSV" sub="Santander, Starling or any CSV. Processed on this device only. Nothing is uploaded." />
        {!accounts.length ? <EmptyState title="Add an account first" action={<Button variant="primary" to="/finance/accounts">Add account</Button>} /> : (
          <div className="space-y-4">
            <Field label="Import into account"><Select value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">Choose account</option>{accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
            <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" className="sr-only" aria-label="Choose CSV file" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
            <Button icon={<FileUp className="size-4" />} onClick={() => fileRef.current?.click()}>{filename ? 'Choose a different file' : 'Choose CSV file'}</Button>
            {filename && <span className="text-sm text-ink-2 ml-3">{filename}</span>}
            {err && <p role="alert" className="text-sm text-danger">{err}</p>}
            <p className="text-xs text-ink-3 leading-relaxed">Passwords are never requested and no screen scraping is used. Download your statement from your bank, then import the file here. Re-importing the same file is safe: duplicates are detected.</p>
          </div>)}
      </Card>

      {map && (
        <Card>
          <CardHeader title="Column mapping" sub={`Detected format: ${PRESETS.find((p) => p.id === presetId)?.label}`} />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {col('Date', 'date')}{col('Description', 'description')}{col('Amount (signed)', 'amount', true)}{col('Money out', 'debit', true)}{col('Money in', 'credit', true)}{col('Reference', 'reference', true)}
            <Field label="Date format"><Select value={map.dateFormat} onChange={(e) => setMap({ ...map, dateFormat: e.target.value as Mapping['dateFormat'] })}><option value="dmy">Day/Month/Year (UK)</option><option value="mdy">Month/Day/Year</option><option value="ymd">Year-Month-Day</option></Select></Field>
          </div>
          {!mapValid && <p className="text-sm text-warn mt-3">Choose a date column, a description column and either a signed amount or money in/out columns.</p>}
        </Card>)}

      {map && mapValid && accountId && (
        <Card>
          <CardHeader title="Preview" sub="Review before anything is saved" action={<div className="flex gap-1.5"><Badge tone="accent">{counts.new} new</Badge><Badge tone={counts.dup ? 'warn' : 'neutral'}>{counts.dup} duplicates</Badge>{counts.err > 0 && <Badge tone="danger">{counts.err} unreadable</Badge>}</div>} />
          <div className="max-h-[420px] overflow-auto -mx-4 md:-mx-5 border-y border-line">
            <ul className="divide-y divide-line">{prepared.slice(0, 200).map((p, i) => (
              <li key={i} className={cx('px-4 md:px-5 py-2.5 flex items-center gap-3 text-sm', p.status !== 'new' && !includeDup.has(i) && 'opacity-55')}>
                <div className="min-w-0 flex-1"><div className="truncate">{p.row.description || '(no description)'}</div>
                  <div className="text-xs text-ink-3">{p.row.date ? fmtDayShort(p.row.date) : `Line ${p.row.line}`}{p.status === 'error' ? ` · ${p.row.error}` : p.status === 'duplicate' ? ' · Already imported or entered' : catName(p.categoryId) ? ` · ${catName(p.categoryId)}` : ''}</div>
                  {p.transferHint && p.status === 'new' && <label className="text-xs text-info inline-flex items-center gap-1.5 mt-1 min-h-6"><input type="checkbox" checked={asTransfer.has(i)} onChange={() => setAsTransfer((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} /> Looks like a transfer from another account. Treat as transfer?</label>}
                  {p.status === 'duplicate' && <label className="text-xs text-warn inline-flex items-center gap-1.5 mt-1 min-h-6"><input type="checkbox" checked={includeDup.has(i)} onChange={() => setIncludeDup((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} /> Import anyway</label>}</div>
                <span className={cx('num shrink-0', (p.row.amount ?? 0) > 0 && 'text-accent')}>{p.row.amount === null ? '' : fmtMoney(p.row.amount, { sign: true })}</span>
              </li>))}</ul>
          </div>
          {prepared.length > 200 && <p className="text-xs text-ink-3 mt-2">Showing the first 200 of {prepared.length} rows. All rows are imported.</p>}
          <div className="flex justify-end gap-2 mt-4"><Button onClick={() => { setRows([]); setMap(null); setFilename(''); }}>Cancel</Button><Button variant="primary" disabled={busy || (counts.new === 0 && includeDup.size === 0)} onClick={commit}>Import {counts.new + includeDup.size} transactions</Button></div>
        </Card>)}

      <Card>
        <CardHeader title="Import history" />
        {!history?.length ? <p className="text-[13px] text-ink-3">No imports yet.</p> : <div className="divide-y divide-line">{[...history].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((h) => <ListRow key={h.id} title={h.filename} sub={`${accName(h.accountId)} · ${h.dateFrom ? `${fmtDate(h.dateFrom)} to ${fmtDate(h.dateTo)}` : 'No rows added'} · ${fmtDate(h.createdAt.slice(0, 10))}`} right={<span className="text-xs text-ink-3 num">{h.added} added · {h.duplicates} dup</span>} />)}</div>}
      </Card>

      <Card>
        <CardHeader title="Automatic bank sync" action={<ProvBadge kind="unavailable" />} />
        <div className="flex gap-3 text-[13px] text-ink-2 leading-relaxed"><Link2 className="size-4 mt-0.5 shrink-0 text-ink-3" />
          <p>Not available yet. Automatic sync needs a regulated Open Banking provider, which requires a server component and your explicit consent at your bank. Options for Phase 3 are documented in ARCHITECTURE.md (GoCardless Bank Account Data, TrueLayer, Yapily). CSV import is the supported route today.</p></div>
      </Card>
    </div>
  );
}

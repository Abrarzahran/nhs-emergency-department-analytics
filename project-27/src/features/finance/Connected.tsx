import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Landmark, Plug, RefreshCw, Unplug } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, ProvBadge, type Tone } from '@/ui/primitives';
import { Field, Input, Select } from '@/ui/forms';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { useRows, useSetting } from '@/hooks/data';
import { create, patch, remove, alive } from '@/db/db';
import { accountBalance } from '@/domain/finance';
import { consentDaysLeft, freshness, type Freshness } from '@/domain/bankSync';
import { reanchorAccount, syncConnection } from '@/banking/sync';
import { BankApiError, starling } from '@/banking/client';
import type { BankAccountInfo } from '@/banking/types';
import type { Account, Connection, ConnectionStatus, Ownership, SyncLog } from '@/db/types';
import { fmtMoney } from '@/lib/money';
import { fmtDate, fmtTime } from '@/lib/dates';

const STATUS: Record<ConnectionStatus, { label: string; tone: Tone }> = { connected: { label: 'Connected', tone: 'accent' }, error: { label: 'Sync failed', tone: 'warn' }, needs_reauth: { label: 'Reconnect needed', tone: 'danger' }, disconnected: { label: 'Disconnected', tone: 'neutral' } };
const FRESH: Record<Freshness, { label: string; tone: Tone }> = { fresh: { label: 'Up to date', tone: 'accent' }, stale: { label: 'Stale', tone: 'warn' }, old: { label: 'Out of date', tone: 'danger' }, never: { label: 'Never synced', tone: 'neutral' } };
const OWN: Record<Ownership, string> = { mine: 'Personal', business: 'EXTERMA (business)', held: 'Held for others' };
const when = (iso?: string | null) => (iso ? `${fmtDate(iso.slice(0, 10))} ${fmtTime(iso)}` : 'never');

export default function Connected() {
  const conns = useRows('connections'); const accounts = useRows('accounts'); const txns = useRows('txns');
  const logs = useRows('syncLogs'); const [cfg, setCfg] = useSetting('banking');
  const toast = useToast(); const confirm = useConfirm();
  const [adding, setAdding] = useState(false); const [busy, setBusy] = useState<string | null>(null); const [key, setKey] = useState(''); const [showLog, setShowLog] = useState(false);
  const now = Date.now();

  async function run(c: Connection, trigger: 'manual' | 'auto' = 'manual') {
    setBusy(c.id);
    try { const log = await syncConnection(c.id, trigger); toast(log.ok ? { title: `Synced: ${log.added} new, ${log.updated} updated, ${log.linked} linked`, tone: 'good' } : { title: log.message ?? 'Sync failed', tone: 'bad' }); }
    catch (e) { toast({ title: e instanceof Error ? e.message : 'Sync failed', tone: 'bad' }); } finally { setBusy(null); }
  }
  const byConn = (id: string) => alive(accounts ?? []).filter((a) => a.connectionId === id);
  const recent = useMemo(() => [...(logs ?? [])].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 12), [logs]);
  const connList = (conns ?? []).filter((c) => !c.deletedAt);

  return (<div className="space-y-4">
    <Card><CardHeader title="Live bank sync" sub="Read-only. Balances and transactions only. No payments, no passwords." action={<Button variant="primary" icon={<Plug className="size-4" />} onClick={() => setAdding(true)}>Connect</Button>} />
      <p className="text-[13px] text-ink-2">The dashboard works without any connection: add accounts by hand or import CSV files. A live connection adds automatic balances and transactions on top. Bank access tokens stay on the sync backend, never in this app or in Git.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] items-end">
        <Field label="Sync API key" hint={cfg.apiKey ? 'Saved on this device, encrypted. Not included in backups.' : 'The SYNC_API_KEY you set on the backend. See docs/BANKING.md.'}><Input type="password" autoComplete="off" placeholder={cfg.apiKey ? '••••••••••••' : 'Paste key'} value={key} onChange={(e) => setKey(e.target.value)} /></Field>
        <div className="flex gap-2"><Button disabled={!key.trim()} onClick={async () => { await setCfg({ ...cfg, apiKey: key.trim() }); setKey(''); toast({ title: 'Key saved', tone: 'good' }); }}>Save key</Button>{cfg.apiKey && <Button variant="ghost" onClick={async () => { await setCfg({ ...cfg, apiKey: '' }); toast({ title: 'Key removed' }); }}>Remove</Button>}</div>
      </div></Card>

    {connList.length === 0 ? <Card><EmptyState icon={<Landmark className="size-5" />} title="No bank connected" body="Connect Starling with a personal access token, or import CSV exports from Starling or Santander." action={<div className="flex gap-2 justify-center"><Button variant="primary" onClick={() => setAdding(true)}>Connect Starling</Button><Button to="/finance/import">Import CSV</Button></div>} /></Card>
      : connList.map((c) => {
        const st = STATUS[c.status]; const fr = freshness(c.lastSuccessAt, now); const left = consentDaysLeft(c.consentExpiresAt, now); const accs = byConn(c.id);
        return (<Card key={c.id}>
          <CardHeader title={<span className="flex items-center gap-2">{c.label}<Badge tone={st.tone}>{st.label}</Badge></span>} sub={`Starling · ${c.profile === 'business' ? 'business' : 'personal'} token`} />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] mb-3">
            <div><dt className="label">Last successful sync</dt><dd>{when(c.lastSuccessAt)}</dd></div>
            <div><dt className="label">Freshness</dt><dd><Badge tone={FRESH[fr].tone}>{FRESH[fr].label}</Badge></dd></div>
            <div><dt className="label">Consent</dt><dd>{left === null ? 'No expiry (access token)' : left < 0 ? 'Expired' : `Expires in ${left} day${left === 1 ? '' : 's'}`}</dd></div>
            <div><dt className="label">Automatic sync</dt><dd>{c.autoSync ? 'While the app is open' : 'Off'}</dd></div>
          </dl>
          {c.lastError && c.status !== 'connected' && <p role="alert" className="text-[13px] text-danger mb-3">{c.lastError.message} <span className="text-ink-3">({c.lastError.code}, {when(c.lastError.at)})</span></p>}
          <div className="flex flex-wrap gap-2">
            <Button icon={<RefreshCw className={`size-4 ${busy === c.id ? 'animate-spin' : ''}`} />} disabled={busy !== null || c.status === 'disconnected'} onClick={() => run(c)}>Refresh</Button>
            {(c.status === 'needs_reauth' || c.status === 'error' || c.status === 'disconnected') && <Button variant="primary" disabled={busy !== null} onClick={async () => { await patch('connections', c.id, { status: 'connected' }); await run(c); }}>Reconnect</Button>}
            {c.status !== 'disconnected' && <Button variant="ghost" icon={<Unplug className="size-4" />} onClick={async () => { if (await confirm({ title: 'Disconnect this bank?', body: 'Syncing stops. Existing accounts and transactions stay. To fully revoke access, delete the personal access token in the Starling developer portal and remove it from the backend settings.', confirmLabel: 'Disconnect', danger: true })) await patch('connections', c.id, { status: 'disconnected' }); }}>Disconnect</Button>}
            {c.status === 'disconnected' && <Button variant="ghost" onClick={async () => { if (await confirm({ title: 'Remove this connection?', body: 'Accounts and transactions stay. Only the connection record is removed.', confirmLabel: 'Remove', danger: true })) await remove('connections', c.id); }}>Remove</Button>}
          </div>
          {accs.length > 0 && <div className="mt-4 divide-y divide-line">
            {accs.map((a) => <AccountRow key={a.id} a={a} txns={txns ?? []} fresh={fr} />)}
          </div>}
        </Card>);
      })}

    <Card><CardHeader title="Santander" action={<Badge>Not connected</Badge>} />
      <p className="text-[13px] text-ink-2">Santander UK has no personal API. A live connection needs a regulated Open Banking provider, and I have not picked or signed up to one because that may involve cost and onboarding checks only you can approve. Until then, import Santander CSV exports in <Link to="/finance/import" className="underline underline-offset-2">Import</Link>, or update the balance by hand. See <code>docs/BANKING.md</code> for the options.</p></Card>

    <Card><CardHeader title="Sync log" action={<Button size="sm" variant="ghost" onClick={() => setShowLog(!showLog)}>{showLog ? 'Hide' : 'Show'}</Button>} />
      {showLog ? (recent.length === 0 ? <p className="text-[13px] text-ink-3">No syncs yet.</p> : <ul className="divide-y divide-line">{recent.map((l) => <LogRow key={l.id} l={l} />)}</ul>) : <p className="text-[13px] text-ink-3">{recent.length} recent run{recent.length === 1 ? '' : 's'}.</p>}</Card>

    <ConnectSheet open={adding} onClose={() => setAdding(false)} onCreated={(c) => { setAdding(false); void run(c); }} />
  </div>);
}

function LogRow({ l }: { l: SyncLog }) {
  return <li className="py-2 text-[13px] flex items-start gap-3"><Badge tone={l.ok ? 'accent' : 'danger'}>{l.ok ? 'OK' : 'Failed'}</Badge><span className="flex-1 min-w-0"><span className="block">{when(l.startedAt)} · {l.trigger}</span><span className="block text-ink-3">{l.ok ? `${l.added} added, ${l.updated} updated, ${l.linked} linked, ${l.flagged} for review` : `${l.code}: ${l.message}`}{l.attempts > 1 ? ` · ${l.attempts} attempts` : ''}</span></span></li>;
}

function AccountRow({ a, txns, fresh }: { a: Account; txns: import('@/db/types').Txn[]; fresh: Freshness }) {
  const toast = useToast(); const confirm = useConfirm();
  const bal = a.balanceMode === 'reported' ? (a.reportedBalance ?? 0) : accountBalance(a, txns.filter((t) => t.accountId === a.id));
  const drift = a.syncDriftPence ?? 0;
  return (<div className="py-3 first:pt-0">
    <div className="flex items-start gap-3"><div className="flex-1 min-w-0"><div className="text-sm font-medium truncate">{a.name}</div><div className="text-xs text-ink-3">{a.kind === 'savings' ? 'Savings' : 'Current'} · {OWN[a.ownership]}</div></div>
      <div className="text-right"><div className="num text-sm font-semibold">{fmtMoney(bal)}</div><ProvBadge kind={fresh === 'old' || fresh === 'never' ? 'imported' : 'live'} /></div></div>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <label className="text-xs text-ink-3 flex items-center gap-2">Owner
        <Select aria-label={`Ownership of ${a.name}`} className="h-9 w-auto text-[13px]" value={a.ownership} onChange={async (e) => { await patch('accounts', a.id, { ownership: e.target.value as Ownership }); toast({ title: 'Ownership updated. Figures follow it.' }); }}>
          <option value="mine">Personal</option><option value="business">EXTERMA (business)</option><option value="held">Held for others</option></Select></label>
      {a.reportedAt && <span className="text-xs text-ink-3">Bank figure {fmtMoney(a.reportedBalance ?? 0)} at {when(a.reportedAt)}</span>}
    </div>
    {drift !== 0 && a.balanceMode !== 'reported' && <div className="mt-2 rounded-ctl bg-warn-soft text-warn text-[13px] p-3">
      <b>{fmtMoney(Math.abs(drift))} {drift > 0 ? 'less' : 'more'} in your records than the bank reports.</b> A transaction may be missing, duplicated or pending. Nothing was changed automatically.
      <div className="mt-2 flex gap-2"><Button size="sm" onClick={async () => { if (await confirm({ title: 'Accept the bank balance?', body: 'This changes the opening balance so your records match the bank. Transactions are not edited.', confirmLabel: 'Accept bank balance' })) { await reanchorAccount(a.id); toast({ title: 'Balance matched to the bank', tone: 'good' }); } }}>Use bank balance</Button><Button size="sm" variant="ghost" to="/finance/review">Look for the cause</Button></div></div>}
  </div>);
}

// ───────────── Connect flow ─────────────
function ConnectSheet({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (c: Connection) => void }) {
  const accounts = useRows('accounts'); const [cfg] = useSetting('banking'); const toast = useToast();
  const [profile, setProfile] = useState<'personal' | 'business'>('personal'); const [label, setLabel] = useState('Starling'); const [days, setDays] = useState(90);
  const [found, setFound] = useState<BankAccountInfo[] | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [links, setLinks] = useState<Record<string, string>>({});
  const own = profile === 'business' ? 'business' : 'mine';
  const candidates = alive(accounts ?? []).filter((a) => !a.connectionId && a.kind === 'current' && a.ownership === own);

  async function check() {
    setBusy(true); setErr('');
    try { const r = await starling.accounts(cfg, profile); setFound(r.accounts.filter((a) => !a.parentExternalId)); if (!r.accounts.length) setErr('The bank returned no GBP accounts.'); }
    catch (e) { setErr(e instanceof BankApiError ? `${e.message} (${e.code})` : 'Could not check the connection.'); setFound(null); } finally { setBusy(false); }
  }
  async function save() {
    const clean = Object.fromEntries(Object.entries(links).filter(([, v]) => v));
    const id = await create('connections', { provider: 'starling', label: label.trim() || 'Starling', profile, ownership: own, status: 'connected', historyDays: days, autoSync: true, accountLinks: clean } as any);
    toast({ title: 'Connection added. First sync starting.', tone: 'good' });
    onCreated({ id } as Connection); setFound(null); setLinks({});
  }
  return <Sheet open={open} onClose={onClose} title="Connect Starling" footer={<><Button onClick={onClose}>Cancel</Button>{found ? <Button variant="primary" onClick={save}>Connect and sync</Button> : <Button variant="primary" disabled={busy || !cfg.apiKey} onClick={check}>{busy ? 'Checking…' : 'Check connection'}</Button>}</>}>
    <div className="space-y-4 text-sm">
      {!cfg.apiKey && <p className="text-warn">Save the sync API key first (top of this page). Without a deployed backend there is nothing to connect to.</p>}
      <Field label="Name"><Input value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
      <Field label="Which Starling token" hint="Personal and business accounts use separate tokens set on the backend."><Select value={profile} onChange={(e) => { setProfile(e.target.value as 'personal' | 'business'); setFound(null); }}><option value="personal">Personal account token</option><option value="business">Business account token (EXTERMA)</option></Select></Field>
      <Field label="History to import" hint="Longer history is slower. You can import older months from CSV."><Select value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={30}>30 days</option><option value={90}>90 days</option><option value={180}>180 days</option><option value={365}>1 year</option></Select></Field>
      {err && <p role="alert" className="text-danger">{err}</p>}
      {found && <div className="space-y-3"><p className="text-ink-2">Found {found.length} account{found.length === 1 ? '' : 's'}. Match each to an account you already track, or create a new one. Matching avoids duplicate history if you imported CSV before.</p>
        {found.map((a) => <Field key={a.externalId} label={`${a.name} (${fmtMoney(a.effectiveBalance)})`}><Select value={links[a.externalId] ?? ''} onChange={(e) => setLinks({ ...links, [a.externalId]: e.target.value })}><option value="">Create a new account</option>{candidates.map((c) => <option key={c.id} value={c.id}>Use “{c.name}”</option>)}</Select></Field>)}
        <p className="text-xs text-ink-3">Savings Spaces appear as separate savings accounts. Transfers into Spaces are treated as transfers, not spending.</p></div>}
    </div>
  </Sheet>;
}

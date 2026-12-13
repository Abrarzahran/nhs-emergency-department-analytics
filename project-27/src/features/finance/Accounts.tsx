import { useMemo, useState } from 'react';
import { Plus, Scale as ScaleIcon } from 'lucide-react';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ListRow, SectionTitle } from '@/ui/primitives';
import { DateInput, Field, MoneyInput, Textarea } from '@/ui/forms';
import { Sheet, useToast } from '@/ui/overlay';
import { useFinanceData } from './data';
import { AccountSheet, PositionSheet } from './forms';
import { accountBalance, netWorthAt } from '@/domain/finance';
import { fmtMoney, type Pence } from '@/lib/money';
import { today, fmtDate } from '@/lib/dates';
import type { Account, Position } from '@/db/types';
import { create } from '@/db/db';
import { useRows } from '@/hooks/data';

export default function Accounts() {
  const f = useFinanceData();
  const recs = useRows('reconciliations');
  const [acc, setAcc] = useState<{ open: boolean; editing: Account | null }>({ open: false, editing: null });
  const [pos, setPos] = useState<{ open: boolean; editing: Position | null; kind: Position['kind'] }>({ open: false, editing: null, kind: 'debt' });
  const [rec, setRec] = useState<Account | null>(null);
  const nw = useMemo(() => (f.loading ? null : netWorthAt(today(), f.accounts, f.txns, f.positions, f.valuations)), [f]);
  if (f.loading || !nw) return <CardSkeleton rows={5} />;
  const visible = f.accounts.filter((a) => !a.archived);
  const group = (o: Account['ownership']) => visible.filter((a) => a.ownership === o);
  const lastRec = (id: string) => (recs ?? []).filter((r) => r.accountId === id).sort((a, b) => b.date.localeCompare(a.date))[0];
  const posList = (k: Position['kind']) => f.positions.filter((p) => p.kind === k && !p.closed);
  const openPos = (kind: Position['kind'], editing: Position | null = null) => setPos({ open: true, editing, kind });

  const AccountList = ({ list, title, note }: { list: Account[]; title: string; note?: string }) => !list.length ? null : (
    <>
      <SectionTitle>{title}</SectionTitle>
      {note && <p className="text-xs text-ink-3 -mt-1 mb-2">{note}</p>}
      <Card pad={false}><ul className="divide-y divide-line">{list.map((a) => {
        const bal = accountBalance(a, f.txns); const r = lastRec(a.id);
        const early = f.txns.filter((t) => t.accountId === a.id && t.date < a.openingDate).length;
        return (
          <li key={a.id} className="px-4 py-3 flex items-center gap-3">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setAcc({ open: true, editing: a })}>
              <span className="block text-sm font-medium truncate">{a.name}</span>
              <span className="block text-xs text-ink-3">{a.institution || a.kind}{a.isEmergencyFund ? ' · Emergency fund' : ''}{r ? ` · Reconciled ${fmtDate(r.date)}${r.difference ? ` (diff ${fmtMoney(r.difference)})` : ''}` : ' · Never reconciled'}</span>
              {early > 0 && <span className="block text-xs text-warn">{early} transactions pre-date the start date and are excluded from this balance.</span>}
            </button>
            <span className="num font-semibold">{fmtMoney(bal)}</span>
            <Button size="sm" variant="ghost" icon={<ScaleIcon className="size-3.5" />} onClick={() => setRec(a)} aria-label={`Reconcile ${a.name}`}>Reconcile</Button>
          </li>);
      })}</ul></Card>
    </>
  );

  const PosList = ({ kind, title, sub, empty }: { kind: Position['kind']; title: string; sub: string; empty: string }) => (
    <Card>
      <CardHeader title={title} sub={sub} action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => openPos(kind)}>Add</Button>} />
      {!posList(kind).length ? <p className="text-[13px] text-ink-3">{empty}</p> : <div className="divide-y divide-line">{posList(kind).map((p) => <ListRow key={p.id} title={p.name} sub={`${p.counterparty ? p.counterparty + ' · ' : ''}Updated ${fmtDate(p.valuationDate)}${p.kind === 'held' && p.heldInPersonalAccount ? ' · in a personal account' : ''}`} right={<span className="num text-sm font-medium">{fmtMoney(p.amount)}</span>} onClick={() => openPos(kind, p)} />)}</div>}
    </Card>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><p className="text-[13px] text-ink-3 max-w-xl">Balances are calculated from your start balance plus transactions. Reconcile against a statement to catch gaps.</p><Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAcc({ open: true, editing: null })}>Account</Button></div>
      {!visible.length ? <Card><EmptyState title="No accounts yet" body="Add each bank account, cash holding and savings pot. Choose whose money it is: yours, EXTERMA's, or held for someone else." /></Card> : null}
      <AccountList list={group('mine')} title="Personal accounts" />
      <AccountList list={group('business')} title="EXTERMA business accounts" note={`Not part of personal net worth (${fmtMoney(nw.businessAccounts)} currently).`} />
      <AccountList list={group('held')} title="Held on behalf of others" note="Never counted as your money, income or spending." />
      <SectionTitle>Assets, debts and balances</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-2">
        <PosList kind="asset" title="Other assets" sub="Valued by you" empty="Investments, equipment or other assets you want in net worth." />
        <PosList kind="debt" title="Debts I owe" sub="Student loan, credit cards, loans" empty="No debts recorded." />
        <PosList kind="receivable" title="Money owed to me" sub="Counted as an asset" empty="Nothing recorded." />
        <PosList kind="held" title="Money held for others" sub="Subtracted from net worth when it sits in your account" empty="Nothing recorded." />
      </div>
      <AccountSheet open={acc.open} editing={acc.editing} onClose={() => setAcc({ open: false, editing: null })} />
      <PositionSheet open={pos.open} editing={pos.editing} defaultKind={pos.kind} onClose={() => setPos({ ...pos, open: false })} />
      <ReconcileSheet account={rec} onClose={() => setRec(null)} />
    </div>
  );
}

function ReconcileSheet({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const { txns } = useFinanceData();
  const toast = useToast();
  const [date, setDate] = useState(today()); const [stmt, setStmt] = useState<Pence | null>(null); const [note, setNote] = useState('');
  if (!account) return <Sheet open={false} onClose={onClose} title="Reconcile">{null}</Sheet>;
  const computed = accountBalance(account, txns, date);
  const diff = stmt === null ? null : stmt - computed;
  async function save(adjust: boolean) {
    if (stmt === null || !account) return;
    await create('reconciliations', { accountId: account.id, date, statementBalance: stmt, computedBalance: computed, difference: stmt - computed, note: note.trim() || undefined });
    if (adjust && diff) await create('txns', { accountId: account.id, date, amount: diff, description: 'Reconciliation adjustment', kind: diff > 0 ? 'income' : 'expense', categoryId: null, source: 'manual', notes: note || 'Added to match statement balance' });
    toast({ title: diff === 0 ? 'Reconciled. Balances match.' : adjust ? 'Adjustment added' : 'Difference recorded' }); setStmt(null); setNote(''); onClose();
  }
  return (
    <Sheet open onClose={onClose} title={`Reconcile ${account.name}`} footer={<><Button onClick={onClose}>Cancel</Button>{diff !== null && diff !== 0 && <Button onClick={() => save(true)}>Add adjustment</Button>}<Button variant="primary" disabled={stmt === null} onClick={() => save(false)}>Record</Button></>}>
      <div className="space-y-4 pb-2">
        <p className="text-[13px] text-ink-3">Enter the balance shown on your bank statement or app for a date. Compare it with what PROJECT 27 calculates.</p>
        <div className="grid grid-cols-2 gap-3"><Field label="Statement date"><DateInput value={date} onChange={(e) => setDate(e.target.value)} /></Field><Field label="Statement balance"><MoneyInput allowNegative value={stmt} onChange={setStmt} /></Field></div>
        <div className="rounded-ctl bg-surface-2 border border-line p-3 text-sm space-y-1.5 num">
          <div className="flex justify-between"><span className="text-ink-3">Calculated balance</span><span>{fmtMoney(computed)}</span></div>
          <div className="flex justify-between"><span className="text-ink-3">Statement balance</span><span>{stmt === null ? 'n/a' : fmtMoney(stmt)}</span></div>
          <div className="flex justify-between font-semibold"><span>Difference</span><span className={diff === 0 ? 'text-accent' : diff === null ? '' : 'text-warn'}>{diff === null ? 'n/a' : fmtMoney(diff, { sign: true })}</span></div>
        </div>
        {diff !== null && diff !== 0 && <Badge tone="warn">A difference usually means a missing, duplicated or mis-dated transaction. Check before adding an adjustment.</Badge>}
        <Field label="Note"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}

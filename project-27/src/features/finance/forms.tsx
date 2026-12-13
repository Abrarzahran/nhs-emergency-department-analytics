import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { create, db, patch, remove } from '@/db/db';
import type { Account, Category, Obligation, Position, Recurring, Txn, TxnKind } from '@/db/types';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { Button, Badge } from '@/ui/primitives';
import { ChipSelect, DateInput, Field, Input, MoneyInput, Select, Textarea, Toggle, useDraft } from '@/ui/forms';
import { today, uid, nowIso } from '@/lib/dates';
import { fmtMoney, type Pence } from '@/lib/money';
import { splitsValid } from '@/domain/finance';
import { learnRule } from '@/domain/rules';
import { useFinanceData } from './data';

// ───────────── Transaction ─────────────
interface TxnDraft { kind: TxnKind; accountId: string; toAccountId: string; date: string; amount: Pence | null; description: string; categoryId: string; incomeSource: string; notes: string; splits: { categoryId: string; amount: Pence | null }[] }

export function TxnSheet({ open, onClose, editing, defaultKind = 'expense' }: { open: boolean; onClose: () => void; editing?: Txn | null; defaultKind?: TxnKind }) {
  const { accounts, categories } = useFinanceData();
  const confirm = useConfirm();
  const toast = useToast();
  const usable = accounts.filter((a) => !a.archived);
  const blank = (): TxnDraft => ({ kind: defaultKind, accountId: usable.find((a) => a.ownership === 'mine')?.id ?? usable[0]?.id ?? '', toAccountId: '', date: today(), amount: null, description: '', categoryId: '', incomeSource: '', notes: '', splits: [] });
  const [d, set, setD] = useDraft<TxnDraft>(blank);
  const [err, setErr] = useState<Record<string, string>>({});
  const [splitting, setSplitting] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErr({});
    if (editing) {
      setD({ kind: editing.kind, accountId: editing.accountId, toAccountId: '', date: editing.date, amount: Math.abs(editing.amount), description: editing.description, categoryId: editing.categoryId ?? '', incomeSource: editing.incomeSource ?? '', notes: editing.notes ?? '',
        splits: (editing.splits ?? []).map((s) => ({ categoryId: s.categoryId ?? '', amount: Math.abs(s.amount) })) });
      setSplitting(!!editing.splits?.length);
    } else { setD(blank()); setSplitting(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);

  const cats = categories.filter((c) => (d.kind === 'income' || d.kind === 'drawing' ? c.kind === 'income' : c.kind === 'expense') && !c.archived);
  const sign = d.kind === 'expense' ? -1 : 1;

  async function save() {
    const e: Record<string, string> = {};
    if (!d.accountId) e.accountId = 'Add an account first (Finance, Accounts).';
    if (!d.amount || d.amount <= 0) e.amount = 'Enter an amount above £0.00.';
    if (!d.date) e.date = 'Choose a date.';
    if (!d.description.trim() && d.kind !== 'transfer') e.description = 'Add a short description.';
    if (d.kind === 'transfer') {
      if (!d.toAccountId && !editing) e.toAccountId = 'Choose the destination account.';
      if (d.toAccountId === d.accountId) e.toAccountId = 'Choose a different account.';
    }
    const amt = d.amount ?? 0;
    let splits: Txn['splits'];
    if (splitting && d.kind === 'expense' && d.splits.length) {
      splits = d.splits.map((s) => ({ categoryId: s.categoryId || null, amount: -(s.amount ?? 0) }));
      if (!splitsValid(-amt, splits)) e.splits = `Splits must add up to ${fmtMoney(amt)}.`;
    }
    setErr(e);
    if (Object.keys(e).length) return;
    const base = { accountId: d.accountId, date: d.date, description: d.description.trim() || 'Transfer', kind: d.kind, notes: d.notes.trim() || undefined, categoryId: d.kind === 'transfer' ? null : d.categoryId || null, incomeSource: d.kind === 'income' ? d.incomeSource.trim() || undefined : undefined, splits };
    if (editing) {
      // A manual correction is authoritative: automation will not overwrite it, and it can teach a rule.
      const reclassified = (editing.categoryId ?? null) !== (base.categoryId ?? null) || editing.kind !== d.kind;
      await patch('txns', editing.id, { ...base, amount: d.kind === 'transfer' ? editing.amount : sign * amt, splits: base.splits ?? null, ...(reclassified || editing.needsReview ? { userConfirmed: true, needsReview: false, reviewReason: null } : {}) });
      const rule = reclassified && base.categoryId ? learnRule({ description: editing.description, merchant: editing.merchant }, { categoryId: base.categoryId }, await db.categoryRules.toArray()) : null;
      toast(rule ? { title: 'Transaction updated', action: { label: `Always file “${rule.pattern}” here`, onClick: async () => { await create('categoryRules', rule); toast({ title: 'Rule added. Turn it off any time in Settings, Categories.' }); } } } : { title: 'Transaction updated' });
    } else if (d.kind === 'transfer') {
      const gid = uid();
      const toName = accounts.find((a) => a.id === d.toAccountId)?.name ?? 'account';
      const fromName = accounts.find((a) => a.id === d.accountId)?.name ?? 'account';
      await db.transaction('rw', db.txns, async () => {
        await create('txns', { ...base, amount: -amt, description: d.description.trim() || `Transfer to ${toName}`, transferGroupId: gid, source: 'manual' });
        await create('txns', { ...base, accountId: d.toAccountId, amount: amt, description: d.description.trim() || `Transfer from ${fromName}`, transferGroupId: gid, source: 'manual' });
      });
      toast({ title: 'Transfer recorded. Not counted as income or spending.' });
    } else {
      await create('txns', { ...base, amount: sign * amt, source: 'manual' });
      toast({ title: d.kind === 'expense' ? 'Expense added' : 'Income added' });
    }
    onClose();
  }
  async function del() {
    if (!editing) return;
    const linked = editing.transferGroupId ? await db.txns.where('transferGroupId').equals(editing.transferGroupId).toArray() : [];
    if (!(await confirm({ title: 'Delete transaction?', body: linked.length > 1 ? 'This is one side of a transfer. Both sides will be deleted. You can restore them from Settings, Trash.' : 'You can restore it from Settings, Trash.', confirmLabel: 'Delete', danger: true }))) return;
    if (linked.length > 1) for (const t of linked) await remove('txns', t.id); else await remove('txns', editing.id);
    toast({ title: 'Deleted', action: { label: 'Undo', onClick: async () => { for (const t of linked.length ? linked : [editing]) await patch('txns', t.id, { deletedAt: null }); } } });
    onClose();
  }

  const splitTotal = d.splits.reduce((a, s) => a + (s.amount ?? 0), 0);
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit transaction' : d.kind === 'income' ? 'Add income' : d.kind === 'transfer' ? 'Transfer between accounts' : d.kind === 'drawing' ? 'Add EXTERMA drawing' : 'Add expense'}
      footer={<>{editing && <Button variant="danger" onClick={del} icon={<Trash2 className="size-4" />}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        {!editing && <ChipSelect label="Type" value={d.kind} onChange={(v) => { set('kind', v); set('categoryId', ''); }} options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer' }, { value: 'drawing', label: 'EXTERMA drawing' }]} />}
        {d.kind === 'drawing' && <p className="text-xs text-ink-3 leading-relaxed -mt-1">Money you moved from EXTERMA to yourself. It counts as personal income here, and is never added to EXTERMA revenue, so nothing is counted twice.</p>}
        {d.kind === 'transfer' && <p className="text-xs text-ink-3 leading-relaxed -mt-1">Moving money between your own accounts. Excluded from income and spending.</p>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount" error={err.amount}><MoneyInput value={d.amount} onChange={(v) => set('amount', v)} /></Field>
          <Field label="Date" error={err.date}><DateInput value={d.date} onChange={(e) => set('date', e.target.value)} /></Field>
        </div>
        <Field label={d.kind === 'transfer' ? 'From account' : 'Account'} error={err.accountId}>
          <Select value={d.accountId} onChange={(e) => set('accountId', e.target.value)}>
            <option value="">Choose account</option>{usable.map((a) => <option key={a.id} value={a.id}>{a.name}{a.ownership !== 'mine' ? ` (${a.ownership === 'held' ? 'held for others' : 'business'})` : ''}</option>)}
          </Select>
        </Field>
        {d.kind === 'transfer' && !editing && <Field label="To account" error={err.toAccountId}><Select value={d.toAccountId} onChange={(e) => set('toAccountId', e.target.value)}><option value="">Choose account</option>{usable.filter((a) => a.id !== d.accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>}
        {d.kind !== 'transfer' && <Field label="Description" error={err.description}><Input value={d.description} onChange={(e) => set('description', e.target.value)} placeholder={d.kind === 'expense' ? 'e.g. Tesco' : 'e.g. Salary'} /></Field>}
        {d.kind === 'income' && <Field label="Income source" hint="Used for the income by source chart."><Input value={d.incomeSource} onChange={(e) => set('incomeSource', e.target.value)} placeholder="e.g. Employer, Student finance" /></Field>}
        {d.kind !== 'transfer' && !splitting && (
          <Field label="Category"><Select value={d.categoryId} onChange={(e) => set('categoryId', e.target.value)}><option value="">Uncategorised</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        )}
        {d.kind === 'expense' && (
          <div>
            <Toggle checked={splitting} onChange={(v) => { setSplitting(v); if (v && !d.splits.length) set('splits', [{ categoryId: d.categoryId, amount: d.amount }, { categoryId: '', amount: null }]); }} label="Split across categories" />
            {splitting && (
              <div className="space-y-2 mt-1">
                {d.splits.map((s, i) => (
                  <div key={i} className="grid grid-cols-[1fr_120px_36px] gap-2 items-center">
                    <Select aria-label="Split category" value={s.categoryId} onChange={(e) => set('splits', d.splits.map((x, j) => (j === i ? { ...x, categoryId: e.target.value } : x)))}><option value="">Uncategorised</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
                    <MoneyInput aria-label="Split amount" value={s.amount} onChange={(v) => set('splits', d.splits.map((x, j) => (j === i ? { ...x, amount: v } : x)))} />
                    <button type="button" aria-label="Remove split" className="size-9 grid place-items-center text-ink-3 hover:text-danger" onClick={() => set('splits', d.splits.filter((_, j) => j !== i))}><Trash2 className="size-4" /></button>
                  </div>))}
                <div className="flex items-center justify-between">
                  <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={() => set('splits', [...d.splits, { categoryId: '', amount: Math.max(0, (d.amount ?? 0) - splitTotal) || null }])}>Add split</Button>
                  <span className={`text-xs num ${splitTotal === (d.amount ?? 0) ? 'text-accent' : 'text-warn'}`}>Allocated {fmtMoney(splitTotal)} of {fmtMoney(d.amount ?? 0)}</span>
                </div>
                {err.splits && <p role="alert" className="text-xs text-danger">{err.splits}</p>}
              </div>)}
          </div>)}
        <Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        {editing?.source === 'import' && <Badge tone="info">Imported from a bank file</Badge>}
      </div>
    </Sheet>
  );
}

// ───────────── Account ─────────────
export function AccountSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: Account | null }) {
  const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ name: '', institution: '', kind: 'current' as Account['kind'], ownership: 'mine' as Account['ownership'], openingBalance: 0 as Pence | null, openingDate: today(), isEmergencyFund: false, notes: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => { if (open) { setErr({}); setD(editing ? { name: editing.name, institution: editing.institution, kind: editing.kind, ownership: editing.ownership, openingBalance: editing.openingBalance, openingDate: editing.openingDate, isEmergencyFund: !!editing.isEmergencyFund, notes: editing.notes ?? '' } : { name: '', institution: '', kind: 'current', ownership: 'mine', openingBalance: 0, openingDate: today(), isEmergencyFund: false, notes: '' }); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);
  async function save() {
    const e: Record<string, string> = {};
    if (!d.name.trim()) e.name = 'Give the account a name.';
    if (d.openingBalance === null) e.openingBalance = 'Enter the balance (use 0 if empty).';
    setErr(e); if (Object.keys(e).length) return;
    const row = { name: d.name.trim(), institution: d.institution.trim(), kind: d.kind, ownership: d.ownership, openingBalance: d.openingBalance ?? 0, openingDate: d.openingDate, isEmergencyFund: d.isEmergencyFund && d.ownership === 'mine', notes: d.notes.trim() || undefined };
    if (editing) await patch('accounts', editing.id, row); else await create('accounts', row);
    toast({ title: editing ? 'Account updated' : 'Account added' }); onClose();
  }
  async function archive() {
    if (!editing) return;
    if (!(await confirm({ title: 'Archive this account?', body: 'It stops appearing in lists but its history stays in your totals. Transactions are not deleted.', confirmLabel: 'Archive' }))) return;
    await patch('accounts', editing.id, { archived: !editing.archived }); onClose();
  }
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit account' : 'Add account'} footer={<>{editing && <Button onClick={archive}>{editing.archived ? 'Unarchive' : 'Archive'}</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        <Field label="Name" error={err.name}><Input value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Starling current" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Institution"><Input value={d.institution} onChange={(e) => set('institution', e.target.value)} placeholder="Starling" /></Field>
          <Field label="Type"><Select value={d.kind} onChange={(e) => set('kind', e.target.value as Account['kind'])}>{['current', 'savings', 'cash', 'investment', 'pension', 'other'].map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}</Select></Field>
        </div>
        <Field label="Whose money is this?" hint={d.ownership === 'held' ? 'Held for others: never counted in your net worth, income or spending.' : d.ownership === 'business' ? 'EXTERMA money kept apart from your personal net worth.' : undefined}>
          <Select value={d.ownership} onChange={(e) => set('ownership', e.target.value as Account['ownership'])}><option value="mine">Mine (personal)</option><option value="business">EXTERMA business account</option><option value="held">Held on behalf of someone else</option></Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Balance on start date" error={err.openingBalance} hint="Transactions from this date onward adjust it."><MoneyInput allowNegative value={d.openingBalance} onChange={(v) => set('openingBalance', v)} /></Field>
          <Field label="Start date"><DateInput value={d.openingDate} onChange={(e) => set('openingDate', e.target.value)} /></Field>
        </div>
        {d.ownership === 'mine' && <Toggle checked={d.isEmergencyFund} onChange={(v) => set('isEmergencyFund', v)} label="Counts as emergency fund" />}
        <Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}

// ───────────── Position (asset / debt / owed to me / held) ─────────────
const POS_LABEL: Record<Position['kind'], string> = { asset: 'Asset', debt: 'Debt I owe', receivable: 'Owed to me', held: 'Held for someone else' };
export function PositionSheet({ open, onClose, editing, defaultKind = 'debt' }: { open: boolean; onClose: () => void; editing?: Position | null; defaultKind?: Position['kind'] }) {
  const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ kind: defaultKind as Position['kind'], name: '', counterparty: '', amount: null as Pence | null, interestRate: null as number | null, heldInPersonalAccount: true, dueDate: '', notes: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => { if (open) { setErr({}); setD(editing ? { kind: editing.kind, name: editing.name, counterparty: editing.counterparty ?? '', amount: editing.amount, interestRate: editing.interestRate ?? null, heldInPersonalAccount: editing.heldInPersonalAccount ?? true, dueDate: editing.dueDate ?? '', notes: editing.notes ?? '' } : { kind: defaultKind, name: '', counterparty: '', amount: null, interestRate: null, heldInPersonalAccount: true, dueDate: '', notes: '' }); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id, defaultKind]);
  async function save() {
    const e: Record<string, string> = {};
    if (!d.name.trim()) e.name = 'Give it a name.';
    if (d.amount === null || d.amount < 0) e.amount = 'Enter the current amount.';
    setErr(e); if (Object.keys(e).length) return;
    const row = { kind: d.kind, name: d.name.trim(), counterparty: d.counterparty.trim() || undefined, amount: d.amount ?? 0, interestRate: d.interestRate ?? undefined, heldInPersonalAccount: d.kind === 'held' ? d.heldInPersonalAccount : undefined, dueDate: d.dueDate || undefined, notes: d.notes.trim() || undefined, valuationDate: today() };
    if (editing) {
      await patch('positions', editing.id, row);
      if (editing.amount !== row.amount) await create('valuations', { positionId: editing.id, date: today(), amount: row.amount });
    } else {
      const id = await create('positions', row);
      await create('valuations', { positionId: id, date: today(), amount: row.amount });
    }
    toast({ title: 'Saved' }); onClose();
  }
  async function del() { if (editing && (await confirm({ title: 'Delete this entry?', body: 'Past net worth history will no longer include it. Restorable from Settings, Trash.', danger: true, confirmLabel: 'Delete' }))) { await remove('positions', editing.id); onClose(); } }
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit entry' : 'Add asset, debt or balance owed'} footer={<>{editing && <Button variant="danger" onClick={del}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        <ChipSelect label="Type" value={d.kind} onChange={(v) => set('kind', v)} options={(Object.keys(POS_LABEL) as Position['kind'][]).map((k) => ({ value: k, label: POS_LABEL[k] }))} />
        <Field label="Name" error={err.name}><Input value={d.name} onChange={(e) => set('name', e.target.value)} placeholder={d.kind === 'debt' ? 'e.g. Student loan' : d.kind === 'held' ? 'e.g. Family savings I hold' : d.kind === 'receivable' ? 'e.g. Loan to a friend' : 'e.g. Laptop'} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={d.kind === 'debt' ? 'Outstanding balance' : 'Current value'} error={err.amount}><MoneyInput value={d.amount} onChange={(v) => set('amount', v)} /></Field>
          <Field label={d.kind === 'held' || d.kind === 'receivable' ? 'Person' : 'Creditor / provider'}><Input value={d.counterparty} onChange={(e) => set('counterparty', e.target.value)} /></Field>
        </div>
        {d.kind === 'debt' && <div className="grid grid-cols-2 gap-3"><Field label="Interest rate %"><Input type="number" inputMode="decimal" step="0.01" value={d.interestRate ?? ''} onChange={(e) => set('interestRate', e.target.value === '' ? null : Number(e.target.value))} /></Field><Field label="Next payment date"><DateInput value={d.dueDate} onChange={(e) => set('dueDate', e.target.value)} /></Field></div>}
        {d.kind === 'held' && <Toggle checked={d.heldInPersonalAccount} onChange={(v) => set('heldInPersonalAccount', v)} label="Sits in one of my personal accounts" hint="If on, this amount is subtracted from your net worth because it is not yours." />}
        <Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        <p className="text-xs text-ink-3">Each time the amount changes, a dated valuation is recorded, so your net worth history stays accurate.</p>
      </div>
    </Sheet>
  );
}

// ───────────── Recurring + obligation ─────────────
export function RecurringSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: Recurring | null }) {
  const { categories } = useFinanceData();
  const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ name: '', amount: null as Pence | null, direction: 'out' as 'out' | 'in', frequency: 'monthly' as Recurring['frequency'], nextDue: today(), kind: 'bill' as Recurring['kind'], categoryId: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => { if (open) { setErr({}); setD(editing ? { name: editing.name, amount: editing.amount, direction: editing.direction, frequency: editing.frequency, nextDue: editing.nextDue, kind: editing.kind, categoryId: editing.categoryId ?? '' } : { name: '', amount: null, direction: 'out', frequency: 'monthly', nextDue: today(), kind: 'bill', categoryId: '' }); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);
  async function save() {
    const e: Record<string, string> = {};
    if (!d.name.trim()) e.name = 'Name it.';
    if (!d.amount || d.amount <= 0) e.amount = 'Enter an amount.';
    setErr(e); if (Object.keys(e).length) return;
    const row = { name: d.name.trim(), amount: d.amount ?? 0, direction: d.direction, frequency: d.frequency, nextDue: d.nextDue, kind: d.kind, categoryId: d.categoryId || null, active: true };
    if (editing) await patch('recurring', editing.id, row); else await create('recurring', row);
    toast({ title: 'Saved' }); onClose();
  }
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit recurring item' : 'Add recurring item'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete recurring item?', danger: true, confirmLabel: 'Delete' })) { await remove('recurring', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        <ChipSelect label="Direction" value={d.direction} onChange={(v) => set('direction', v)} options={[{ value: 'out', label: 'Payment out' }, { value: 'in', label: 'Money in' }]} />
        <Field label="Name" error={err.name}><Input value={d.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Phone contract" /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Amount" error={err.amount}><MoneyInput value={d.amount} onChange={(v) => set('amount', v)} /></Field><Field label="Next due"><DateInput value={d.nextDue} onChange={(e) => set('nextDue', e.target.value)} /></Field></div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Repeats"><Select value={d.frequency} onChange={(e) => set('frequency', e.target.value as Recurring['frequency'])}>{['weekly', 'fortnightly', 'monthly', 'quarterly', 'yearly'].map((f) => <option key={f} value={f}>{f[0].toUpperCase() + f.slice(1)}</option>)}</Select></Field>
          <Field label="Kind"><Select value={d.kind} onChange={(e) => set('kind', e.target.value as Recurring['kind'])}>{['bill', 'subscription', 'tuition', 'family', 'tax', 'other'].map((f) => <option key={f} value={f}>{f[0].toUpperCase() + f.slice(1)}</option>)}</Select></Field>
        </div>
        <Field label="Category"><Select value={d.categoryId} onChange={(e) => set('categoryId', e.target.value)}><option value="">None</option>{categories.filter((c) => c.kind === (d.direction === 'out' ? 'expense' : 'income')).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
      </div>
    </Sheet>
  );
}

export function ObligationSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: Obligation | null }) {
  const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ title: '', kind: 'tuition' as Obligation['kind'], amount: null as Pence | null, direction: 'out' as 'out' | 'in', dueDate: today(), notes: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  useEffect(() => { if (open) { setErr({}); setD(editing ? { title: editing.title, kind: editing.kind, amount: editing.amount, direction: editing.direction, dueDate: editing.dueDate, notes: editing.notes ?? '' } : { title: '', kind: 'tuition', amount: null, direction: 'out', dueDate: today(), notes: '' }); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);
  async function save() {
    const e: Record<string, string> = {};
    if (!d.title.trim()) e.title = 'Name it.'; if (!d.amount || d.amount <= 0) e.amount = 'Enter an amount.';
    setErr(e); if (Object.keys(e).length) return;
    const row = { title: d.title.trim(), kind: d.kind, amount: d.amount ?? 0, direction: d.direction, dueDate: d.dueDate, notes: d.notes.trim() || undefined };
    if (editing) await patch('obligations', editing.id, row); else await create('obligations', { ...row, status: 'due' });
    toast({ title: 'Saved' }); onClose();
  }
  const labels = { tuition: 'Tuition instalment', student_finance: 'Student finance payment', family: 'Family responsibility', tax: 'Tax', other: 'Other' };
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit obligation' : 'Add one-off obligation'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete?', danger: true, confirmLabel: 'Delete' })) { await remove('obligations', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        <Field label="Kind"><Select value={d.kind} onChange={(e) => { const k = e.target.value as Obligation['kind']; set('kind', k); set('direction', k === 'student_finance' ? 'in' : 'out'); }}>{(Object.keys(labels) as Obligation['kind'][]).map((k) => <option key={k} value={k}>{labels[k]}</option>)}</Select></Field>
        <Field label="Title" error={err.title}><Input value={d.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. MSc tuition instalment 2" /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Amount" error={err.amount}><MoneyInput value={d.amount} onChange={(v) => set('amount', v)} /></Field><Field label="Due date"><DateInput value={d.dueDate} onChange={(e) => set('dueDate', e.target.value)} /></Field></div>
        <ChipSelect label="Direction" value={d.direction} onChange={(v) => set('direction', v)} options={[{ value: 'out', label: 'I pay' }, { value: 'in', label: 'I receive' }]} />
        <Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}

export function useCategoryName() {
  const { categories } = useFinanceData();
  return useMemo(() => { const m = new Map<string, Category>(categories.map((c) => [c.id, c])); return (id?: string | null) => (id ? m.get(id)?.name ?? '' : ''); }, [categories]);
}
export const nowStamp = nowIso;

import { useMemo } from 'react';
import { Wallet, Plus } from 'lucide-react';
import { Button, Card, CardHeader, CardSkeleton, EmptyState, ProgressBar, ProvBadge, Stat } from '@/ui/primitives';
import { MoneyBars, MoneyTrend, RankedBars } from '@/ui/charts';
import { useFinanceData } from './data';
import { avgMonthlyExpenses, flowForMonth, incomeBySource, liquidCash, monthlyFlow, netWorthAt, netWorthHistory, runwayMonths, spendingByCategory, dueItems } from '@/domain/finance';
import { fmtMoney, fmtPct, sum } from '@/lib/money';
import { today, monthKey, fmtMonth, fmtMonthLong, relDay, addMonthKey } from '@/lib/dates';
import { useRows, useSetting } from '@/hooks/data';
import { Link } from 'react-router';
import { freshness } from '@/domain/bankSync';
import { fmtTime } from '@/lib/dates';

/** One honest line about where bank-sourced figures stand. Absent when nothing is connected. */
function BankStrip() {
  const conns = useRows('connections'); const live = (conns ?? []).filter((c) => c.status !== 'disconnected');
  if (!live.length) return null;
  const worst = live.map((c) => ({ c, f: freshness(c.lastSuccessAt, Date.now()) })).sort((a, b) => ['never', 'old', 'stale', 'fresh'].indexOf(a.f) - ['never', 'old', 'stale', 'fresh'].indexOf(b.f))[0];
  const bad = worst.c.status === 'needs_reauth' || worst.c.status === 'error' || worst.f === 'old' || worst.f === 'never';
  return <Link to="/finance/connected" className={`block rounded-ctl border px-3 py-2 text-[13px] ${bad ? 'border-warn/40 bg-warn-soft text-warn' : 'border-line bg-surface text-ink-2'}`}>
    {worst.c.status === 'needs_reauth' ? `${worst.c.label}: reconnect needed. Bank figures may be out of date.` : worst.c.lastSuccessAt ? `Bank data last synced ${fmtTime(worst.c.lastSuccessAt)} on ${worst.c.lastSuccessAt.slice(0, 10)}${worst.f === 'old' ? '. Out of date, refresh.' : '.'}` : `${worst.c.label}: not synced yet.`}</Link>;
}

export default function FinanceOverview() {
  const f = useFinanceData();
  const [prefs] = useSetting('finance');
  const now = today(); const mk = monthKey(now);
  const m = useMemo(() => {
    if (f.loading) return null;
    const nw = netWorthAt(now, f.accounts, f.txns, f.positions, f.valuations, prefs.includeBusinessAccounts);
    const hist = netWorthHistory(f.accounts, f.txns, f.positions, f.valuations, prefs.includeBusinessAccounts, now);
    const flows = monthlyFlow(f.txns, f.accounts);
    const cur = flowForMonth(f.txns, f.accounts, mk);
    const last6 = Array.from({ length: 6 }, (_, i) => addMonthKey(mk, i - 5));
    const bars = last6.map((k) => { const fl = flows.find((x) => x.month === k); return { x: fmtMonth(k), Income: fl?.income ?? null, Spending: fl?.expenses ?? null }; });
    const cats = spendingByCategory(f.txns, f.accounts, f.categories, mk);
    const src = incomeBySource(f.txns, f.accounts, mk);
    const essentialIds = new Set(f.categories.filter((c) => c.essential).map((c) => c.id));
    const avg = avgMonthlyExpenses(f.txns, f.accounts, 3, now);
    const avgEss = avgMonthlyExpenses(f.txns, f.accounts, 3, now, essentialIds);
    const efBal = sum(f.accounts.filter((a) => a.isEmergencyFund && a.ownership === 'mine').map((a) => liquidCash([a], f.txns)));
    const due = dueItems(f.recurring, f.obligations, f.positions, now, 21).filter((x) => x.direction === 'out');
    return { nw, hist, flows, cur, bars, cats, src, avg, avgEss, efBal, runway: runwayMonths(f.accounts, f.txns, now), due, savingsSeries: hist.map((h) => ({ x: fmtMonth(h.month), 'Net worth': h.total })) };
  }, [f, now, mk, prefs.includeBusinessAccounts]);

  if (!m) return <div className="grid gap-4 md:grid-cols-2"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>;
  if (!f.accounts.length) return <Card><EmptyState icon={<Wallet className="size-5" />} title="Start with one account" body="Add a bank account with its current balance. Then add transactions by hand or import a Santander or Starling CSV. Nothing here is pre-filled with made-up numbers." action={<Button variant="primary" to="/finance/accounts" icon={<Plus className="size-4" />}>Add account</Button>} /></Card>;

  const emergencyTarget = m.avgEss ? m.avgEss.value * prefs.emergencyMonths : m.avg ? m.avg.value * prefs.emergencyMonths : null;
  return (
    <div className="space-y-4">
      <BankStrip />
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-1"><Stat size="lg" label="Net worth" prov="calculated" value={fmtMoney(m.nw.total, { whole: true })} sub={`Cash ${fmtMoney(m.nw.cash + m.nw.savings, { whole: true })} · Debts ${fmtMoney(m.nw.debts, { whole: true })}`} />
          {(m.nw.held > 0) && <p className="text-xs text-ink-3 mt-3">Excludes {fmtMoney(m.nw.held, { whole: true })} held for others.</p>}</Card>
        <Card><div className="grid grid-cols-2 gap-4">
          <Stat label={`Income ${fmtMonth(mk)}`} value={fmtMoney(m.cur.income, { whole: true })} prov="calculated" />
          <Stat label="Spending" value={fmtMoney(m.cur.expenses, { whole: true })} prov="calculated" />
          <Stat label="Net cash flow" value={fmtMoney(m.cur.net, { sign: true, whole: true })} tone={m.cur.net >= 0 ? 'good' : 'bad'} />
          <Stat label="Savings rate" value={fmtPct(m.cur.savingsRate)} sub={m.cur.income === 0 ? 'No income logged yet' : 'Month to date'} />
        </div></Card>
        <Card><div className="grid grid-cols-2 gap-4">
          <Stat label="Runway" value={m.runway === null ? 'No data' : `${m.runway.toFixed(1)} mo`} sub={m.avg ? `Avg spend ${fmtMoney(m.avg.value, { whole: true })} (${m.avg.months} full mo)` : 'Needs one full month of spending'} prov={m.runway === null ? 'unavailable' : 'estimated'} />
          <Stat label="Emergency fund" value={fmtMoney(m.efBal, { whole: true })} sub={emergencyTarget ? `Target ${fmtMoney(emergencyTarget, { whole: true })}` : 'Flag a savings account'} />
          {emergencyTarget ? <div className="col-span-2"><ProgressBar value={(m.efBal / emergencyTarget) * 100} label="Emergency fund progress" /></div> : null}
        </div></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Net worth over time" sub="Month-end. Includes only accounts that existed at each date." action={<ProvBadge kind="calculated" />} />
          {m.savingsSeries.length < 2 ? <EmptyState title="History builds as months pass" body="A trend needs at least two month-ends. Nothing is back-filled or invented." /> : <MoneyTrend label="Net worth over time" data={m.savingsSeries} series={[{ key: 'Net worth', label: 'Net worth' }]} />}</Card>
        <Card><CardHeader title="Income versus spending" sub="Last six months. Transfers excluded." />
          {m.flows.length === 0 ? <EmptyState title="No transactions yet" body="Add or import transactions to see monthly cash flow." /> : <MoneyBars label="Income versus spending by month" data={m.bars} series={[{ key: 'Income', label: 'Income' }, { key: 'Spending', label: 'Spending', color: 'var(--c2)' }]} />}</Card>
        <Card><CardHeader title={`Spending by category, ${fmtMonthLong(mk)}`} />
          {m.cats.length === 0 ? <EmptyState title="No spending this month" /> : <RankedBars rows={m.cats.slice(0, 8).map((c) => ({ name: c.name, value: c.amount }))} format={(v) => fmtMoney(v, { whole: true })} />}</Card>
        <Card><CardHeader title={`Income by source, ${fmtMonthLong(mk)}`} sub="EXTERMA drawings are shown as personal income, never as business revenue." />
          {m.src.length === 0 ? <EmptyState title="No income this month" /> : <RankedBars rows={m.src.map((s) => ({ name: s.source, value: s.amount }))} format={(v) => fmtMoney(v, { whole: true })} />}</Card>
      </div>

      <Card><CardHeader title="Due in the next 3 weeks" to="/finance/bills" />
        {m.due.length === 0 ? <p className="text-[13px] text-ink-3">Nothing scheduled. Add bills, tuition and family commitments under Bills and dues.</p> :
          <ul className="divide-y divide-line">{m.due.slice(0, 6).map((d) => <li key={d.id} className="flex items-center justify-between py-2.5 text-sm"><span className="truncate pr-3">{d.title}<span className={`block text-xs ${d.overdue ? 'text-danger' : 'text-ink-3'}`}>{d.overdue ? 'Overdue · ' : ''}{relDay(d.date)}</span></span><span className="num">{fmtMoney(d.amount)}</span></li>)}</ul>}</Card>
    </div>
  );
}

import { useMemo } from 'react';
import { Card, CardHeader, CardSkeleton, ProvBadge, Stat, EmptyState } from '@/ui/primitives';
import { Field, MoneyInput, NumberInput } from '@/ui/forms';
import { MoneyTrend } from '@/ui/charts';
import { useFinanceData } from './data';
import { useRows, useSetting } from '@/hooks/data';
import { netWorthAt, netWorthHistory, projectNetWorth, requiredMonthlySaving, monthlyFlow } from '@/domain/finance';
import { fmtMoney, sum } from '@/lib/money';
import { addMonthKey, fmtMonth, monthKey, monthsBetween, today } from '@/lib/dates';

export default function Plan() {
  const f = useFinanceData();
  const goals = useRows('goals');
  const [a, setA] = useSetting('projection');
  const [profile] = useSetting('profile');
  const now = today(); const mk = monthKey(now);
  const end = profile.objectiveDate ? monthKey(profile.objectiveDate) : addMonthKey(mk, 60);
  const target = useMemo(() => (goals ?? []).find((g) => g.target?.link === 'netWorth' && g.status === 'active'), [goals]);
  const data = useMemo(() => {
    if (f.loading) return null;
    const nw = netWorthAt(now, f.accounts, f.txns, f.positions, f.valuations).total;
    const start = a.startNetWorthOverride ?? nw;
    const proj = projectNetWorth(start, a, mk, end);
    const hist = netWorthHistory(f.accounts, f.txns, f.positions, f.valuations, false, now);
    const months = monthsBetween(hist[0]?.month ?? mk, end);
    const rows = months.map((m) => ({ x: fmtMonth(m), Actual: hist.find((h) => h.month === m)?.total ?? null, Projection: proj.find((p) => p.month === m)?.value ?? null }));
    // continuity: connect the projection to the last actual point
    const flows = monthlyFlow(f.txns, f.accounts).filter((x) => x.month < mk).slice(-3);
    const observedSaving = flows.length ? Math.round(sum(flows.map((x) => x.net)) / flows.length) : null;
    const tgt = target?.target ? target.target.targetValue * 100 : null;
    const monthsLeft = monthsBetween(mk, end).length - 1;
    return { nw, rows, proj, observedSaving, tgt, need: tgt !== null ? requiredMonthlySaving(start, tgt, a.annualReturnPct, monthsLeft) : null, monthsLeft, endVal: proj[proj.length - 1]?.value ?? 0 };
  }, [f, a, end, mk, now, target]);
  if (!data) return <CardSkeleton rows={6} />;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Projection assumptions" sub="Editable. These are assumptions, not predictions, and not your actual results." action={<ProvBadge kind="projection" />} />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Field label="Monthly saving"><MoneyInput value={a.monthlySaving} onChange={(v) => setA({ ...a, monthlySaving: v ?? 0 })} /></Field>
          <Field label="Annual return %"><NumberInput step={0.5} value={a.annualReturnPct} onChange={(v) => setA({ ...a, annualReturnPct: v ?? 0 })} /></Field>
          <Field label="Saving growth % / yr"><NumberInput step={0.5} value={a.monthlySavingGrowthPct} onChange={(v) => setA({ ...a, monthlySavingGrowthPct: v ?? 0 })} /></Field>
          <Field label="Start from (optional)" hint="Blank uses current net worth."><MoneyInput allowNegative value={a.startNetWorthOverride} onChange={(v) => setA({ ...a, startNetWorthOverride: v })} /></Field>
        </div>
        {data.observedSaving !== null && <p className="text-xs text-ink-3 mt-3">For comparison, your actual average net cash flow over the last {Math.min(3, data.rows.length)} full months was {fmtMoney(data.observedSaving, { whole: true })} a month (calculated from transactions).</p>}
      </Card>
      <div className="grid md:grid-cols-3 gap-4">
        <Card><Stat label="Current net worth" value={fmtMoney(data.nw, { whole: true })} prov="calculated" /></Card>
        <Card><Stat label={`Projected ${fmtMonth(end)}`} value={fmtMoney(data.endVal, { whole: true })} prov="projection" sub={`${data.monthsLeft} months from now`} /></Card>
        <Card>{data.tgt === null ? <Stat label="Required monthly saving" value="No target" prov="unavailable" sub="Set a net worth goal in Goals to compare." /> : <Stat label={`To reach ${fmtMoney(data.tgt, { whole: true })}`} value={data.need === null ? 'n/a' : `${fmtMoney(data.need, { whole: true })} / mo`} prov="estimated" sub={data.need === 0 ? 'Already on course at this return' : 'Constant saving, same return'} />}</Card>
      </div>
      <Card>
        <CardHeader title="Net worth: actual and projected" sub="Solid line is recorded history. Dashed line is the projection." />
        {data.rows.length < 2 ? <EmptyState title="Not enough range" body="Set your objective date in Settings to extend the chart." /> :
          <MoneyTrend label="Net worth actual and projected" area={false} data={data.rows} series={[{ key: 'Actual', label: 'Actual' }, { key: 'Projection', label: 'Projection', dashed: true, color: 'var(--warn)' }]} target={data.tgt ?? undefined} />}
      </Card>
    </div>
  );
}

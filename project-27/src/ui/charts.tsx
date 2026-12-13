import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import type { ReactNode } from 'react';
import { fmtMoneyCompact, fmtMoney } from '@/lib/money';
import { cx } from '@/lib/cx';

export const CHART_COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];
const axis = { stroke: 'transparent', tickLine: false, axisLine: false } as const;

export interface SeriesDef { key: string; label: string; color?: string; dashed?: boolean }

function TooltipBox({ active, payload, label, format }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-surface-3 border border-line-strong rounded-lg px-3 py-2 shadow-xl text-xs min-w-32">
      <div className="text-ink-3 mb-1">{label}</div>
      {payload.filter((p: any) => p.value !== null && p.value !== undefined).map((p: any) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-ink-2"><span className="size-2 rounded-full" style={{ background: p.color || p.stroke }} />{p.name}</span>
          <span className="num text-ink font-medium">{format(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

export function ChartFrame({ height = 220, children, empty, label }: { height?: number; children: ReactNode; empty?: ReactNode; label: string }) {
  if (empty) return <div style={{ height }} className="grid place-items-center">{empty}</div>;
  return <div role="img" aria-label={label} style={{ height }} className="w-full min-w-0">{children}</div>;
}

/** Money area/line over time. `data` rows carry `x` plus one numeric key per series. Null values leave gaps (no invented points). */
const gid = (k: string) => `g-${k.replace(/[^a-zA-Z0-9]/g, '_')}`;
export function MoneyTrend({ data, series, height = 220, area = true, target, label }: { data: Record<string, any>[]; series: SeriesDef[]; height?: number; area?: boolean; target?: number; label: string }) {
  const colors = series.map((s, i) => s.color ?? (i === 0 ? 'var(--accent)' : CHART_COLORS[i]));
  const Chart: any = area ? AreaChart : LineChart;
  return (
    <ChartFrame height={height} label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <Chart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <defs>{series.map((s, i) => <linearGradient key={s.key} id={gid(s.key)} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style={{ stopColor: colors[i], stopOpacity: 0.22 }} /><stop offset="100%" style={{ stopColor: colors[i], stopOpacity: 0 }} /></linearGradient>)}</defs>
          <CartesianGrid vertical={false} strokeDasharray="0" />
          <XAxis dataKey="x" {...axis} tick={{ fontSize: 11 }} minTickGap={24} />
          <YAxis {...axis} tick={{ fontSize: 11 }} width={52} tickFormatter={(v) => fmtMoneyCompact(v)} />
          <Tooltip content={<TooltipBox format={(v: number) => fmtMoney(v, { whole: true })} />} cursor={{ stroke: 'var(--line-strong)' }} />
          {target !== undefined && <ReferenceLine y={target} stroke="var(--warn)" strokeDasharray="4 4" label={{ value: 'Target', fill: 'var(--warn)', fontSize: 11, position: 'insideTopRight' }} />}
          {series.map((s, i) => area
            ? <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={colors[i]} strokeWidth={2} fill={`url(#${gid(s.key)})`} strokeDasharray={s.dashed ? '5 4' : undefined} connectNulls={false} dot={false} activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }} />
            : <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={colors[i]} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} dot={false} connectNulls={false} activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }} />)}
          {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--ink-2)', paddingTop: 6 }} />}
        </Chart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** Grouped or stacked bars over categories/months. */
export function MoneyBars({ data, series, height = 220, stacked = false, label, format = (v: number) => fmtMoney(v, { whole: true }), tick = (v: number) => fmtMoneyCompact(v) }: { data: Record<string, any>[]; series: SeriesDef[]; height?: number; stacked?: boolean; label: string; format?: (v: number) => string; tick?: (v: number) => string }) {
  const colors = series.map((s, i) => s.color ?? (i === 0 ? 'var(--accent)' : CHART_COLORS[i]));
  return (
    <ChartFrame height={height} label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barGap={2} barCategoryGap="28%">
          <CartesianGrid vertical={false} />
          <XAxis dataKey="x" {...axis} tick={{ fontSize: 11 }} minTickGap={16} />
          <YAxis {...axis} tick={{ fontSize: 11 }} width={52} tickFormatter={tick} />
          <Tooltip content={<TooltipBox format={format} />} cursor={{ fill: 'var(--surface-3)', opacity: 0.35 }} />
          {series.map((s, i) => <Bar key={s.key} dataKey={s.key} name={s.label} fill={colors[i]} stackId={stacked ? 'a' : undefined} radius={stacked ? 0 : [4, 4, 0, 0]} maxBarSize={28} stroke={stacked ? 'var(--surface)' : undefined} strokeWidth={stacked ? 2 : 0} />)}
          {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--ink-2)', paddingTop: 6 }} />}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** Ranked horizontal bars with direct value labels. Used for category breakdowns: clearer than a donut. */
export function RankedBars({ rows, format, max, className }: { rows: { name: string; value: number; color?: string; sub?: string }[]; format: (v: number) => string; max?: number; className?: string }) {
  const m = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={cx('space-y-2.5', className)}>
      {rows.map((r, i) => (
        <li key={r.name}>
          <div className="flex items-baseline justify-between gap-3 text-[13px] mb-1"><span className="truncate text-ink-2">{r.name}</span><span className="num text-ink shrink-0">{format(r.value)}{r.sub && <span className="text-ink-3 ml-1.5 text-xs">{r.sub}</span>}</span></div>
          <div className="h-1.5 rounded-full bg-surface-3 overflow-hidden"><div className="h-full rounded-full" style={{ width: `${Math.max(2, (r.value / m) * 100)}%`, background: r.color ?? (i === 0 ? 'var(--accent)' : 'var(--c1)') }} /></div>
        </li>
      ))}
    </ul>
  );
}

export function Sparkbars({ values, className }: { values: number[]; className?: string }) {
  const m = Math.max(1, ...values);
  return <div className={cx('flex items-end gap-[3px] h-8', className)} aria-hidden>{values.map((v, i) => <span key={i} className="flex-1 rounded-sm bg-accent/70" style={{ height: `${Math.max(6, (v / m) * 100)}%` }} />)}</div>;
}

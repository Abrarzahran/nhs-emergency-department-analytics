import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { cx } from '@/lib/cx';

// ───────────── Button ─────────────
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';
type Size = 'sm' | 'md' | 'lg';
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-strong font-semibold',
  secondary: 'bg-surface-2 text-ink border border-line hover:bg-surface-3 hover:border-line-strong',
  ghost: 'text-ink-2 hover:text-ink hover:bg-surface-2',
  quiet: 'text-accent hover:bg-accent-soft',
  danger: 'bg-danger-soft text-danger border border-danger/30 hover:bg-danger/20',
};
const sizes: Record<Size, string> = { sm: 'h-9 px-3 text-[13px] gap-1.5', md: 'h-11 px-4 text-sm gap-2', lg: 'h-12 px-5 text-[15px] gap-2' };

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: Size; to?: string; icon?: ReactNode; full?: boolean }
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'secondary', size = 'md', to, icon, full, className, children, ...rest }, ref) {
  const cls = cx('inline-flex items-center justify-center rounded-ctl font-medium transition-colors duration-150 select-none disabled:opacity-45 disabled:pointer-events-none active:scale-[0.985]', variants[variant], sizes[size], full && 'w-full', className);
  if (to) return <Link to={to} className={cls}>{icon}{children}</Link>;
  return <button ref={ref} type="button" className={cls} {...rest}>{icon}{children}</button>;
});

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx('inline-grid place-items-center size-11 rounded-ctl text-ink-2 hover:text-ink hover:bg-surface-2 transition-colors', className)} {...rest}>
      {children}
    </button>
  );
}

// ───────────── Card ─────────────
export function Card({ children, className, pad = true, as: As = 'section', ...rest }: { children: ReactNode; className?: string; pad?: boolean; as?: any } & Record<string, any>) {
  return <As className={cx('bg-surface border border-line rounded-card shadow-card min-w-0', pad && 'p-4 md:p-5', className)} {...rest}>{children}</As>;
}
export function CardHeader({ title, sub, action, to, className }: { title: ReactNode; sub?: ReactNode; action?: ReactNode; to?: string; className?: string }) {
  const inner = (
    <>
      <div className="min-w-0">
        <h3 className="text-[13px] font-semibold tracking-tight text-ink flex items-center gap-1 truncate">{title}{to && <ChevronRight className="size-3.5 text-ink-3" aria-hidden />}</h3>
        {sub && <p className="text-xs text-ink-3 mt-0.5">{sub}</p>}
      </div>
      {action}
    </>
  );
  const cls = cx('flex items-start justify-between gap-3 mb-3', className);
  return to ? <Link to={to} className={cx(cls, 'group')}>{inner}</Link> : <div className={cls}>{inner}</div>;
}

// ───────────── Data provenance ─────────────
export type Prov = 'manual' | 'historical' | 'estimated' | 'unavailable' | 'calculated' | 'projection' | 'imported' | 'live';
const provMeta: Record<Prov, { label: string; cls: string; tip: string }> = {
  live: { label: 'Live', cls: 'text-accent bg-accent-soft', tip: 'Synchronised from a connected source.' },
  manual: { label: 'Manual', cls: 'text-ink-2 bg-surface-3', tip: 'Entered by you.' },
  imported: { label: 'Imported', cls: 'text-info bg-info-soft', tip: 'Imported from a file you supplied.' },
  historical: { label: 'Historical', cls: 'text-violet bg-surface-3', tip: 'A dated snapshot reported earlier, not a current verified balance.' },
  estimated: { label: 'Estimate', cls: 'text-warn bg-warn-soft', tip: 'Based on assumptions, not on verified records.' },
  calculated: { label: 'Calculated', cls: 'text-ink-2 bg-surface-3', tip: 'Calculated from your records.' },
  projection: { label: 'Projection', cls: 'text-warn bg-warn-soft', tip: 'A projection from editable assumptions. Not an actual result.' },
  unavailable: { label: 'No data', cls: 'text-ink-3 bg-surface-2', tip: 'There is not enough data to show this honestly.' },
};
export function ProvBadge({ kind, className }: { kind: Prov; className?: string }) {
  const m = provMeta[kind];
  return <span title={m.tip} className={cx('inline-flex items-center h-[18px] px-1.5 rounded-md text-[10px] font-semibold tracking-wide uppercase', m.cls, className)}>{m.label}</span>;
}

export type Tone = 'neutral' | 'accent' | 'warn' | 'danger' | 'info';
const tones: Record<Tone, string> = { neutral: 'bg-surface-3 text-ink-2', accent: 'bg-accent-soft text-accent', warn: 'bg-warn-soft text-warn', danger: 'bg-danger-soft text-danger', info: 'bg-info-soft text-info' };
export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return <span className={cx('inline-flex items-center h-5 px-2 rounded-full text-[11px] font-medium whitespace-nowrap', tones[tone], className)}>{children}</span>;
}

// ───────────── Stat ─────────────
export function Stat({ label, value, sub, prov, tone, to, size = 'md' }: { label: string; value: ReactNode; sub?: ReactNode; prov?: Prov; tone?: 'good' | 'bad' | 'warn'; to?: string; size?: 'md' | 'lg' }) {
  const body = (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 mb-1"><span className="label">{label}</span>{prov && <ProvBadge kind={prov} />}</div>
      <div className={cx('num font-semibold tracking-tight truncate', size === 'lg' ? 'text-3xl' : 'text-xl', tone === 'good' && 'text-accent', tone === 'bad' && 'text-danger', tone === 'warn' && 'text-warn')}>{value}</div>
      {sub && <div className="text-xs text-ink-3 mt-0.5">{sub}</div>}
    </div>
  );
  return to ? <Link to={to} className="block rounded-ctl -m-1 p-1 hover:bg-surface-2 transition-colors">{body}</Link> : body;
}

export function ProgressBar({ value, tone = 'accent', className, label }: { value: number; tone?: 'accent' | 'warn' | 'danger' | 'info'; className?: string; label?: string }) {
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  const color = { accent: 'bg-accent', warn: 'bg-warn', danger: 'bg-danger', info: 'bg-info' }[tone];
  return (
    <div role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label} className={cx('h-1.5 rounded-full bg-surface-3 overflow-hidden', className)}>
      <div className={cx('h-full rounded-full transition-[width] duration-500', color)} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) { return <div aria-hidden className={cx('skeleton', className)} />; }
export function CardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <Card aria-busy="true" aria-label="Loading">
      <Skeleton className="h-3 w-24 mb-4" />
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className={cx('h-4 mb-2.5', i % 2 ? 'w-2/3' : 'w-full')} />)}
    </Card>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-8 px-4 gap-2">
      {icon && <div className="size-10 rounded-full bg-surface-2 border border-line grid place-items-center text-ink-3 mb-1">{icon}</div>}
      <p className="text-sm font-medium text-ink">{title}</p>
      {body && <p className="text-[13px] text-ink-3 max-w-sm leading-relaxed">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, sub, actions, back }: { title: string; sub?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 mb-4 md:mb-6">
      <div className="min-w-0">
        {back}
        <h1 className="text-[26px] md:text-3xl font-semibold tracking-tight leading-tight">{title}</h1>
        {sub && <p className="text-[13px] text-ink-3 mt-1">{sub}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </header>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="flex items-center justify-between mb-2.5 mt-6 first:mt-0"><h2 className="label">{children}</h2>{action}</div>;
}

// ───────────── Segmented / tabs ─────────────
export function Segmented<T extends string>({ value, onChange, options, className, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; count?: number }[]; className?: string; label?: string }) {
  return (
    <div role="tablist" aria-label={label} className={cx('inline-flex p-0.5 rounded-ctl bg-surface-2 border border-line max-w-full scroll-x', className)}>
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} type="button" onClick={() => onChange(o.value)}
          className={cx('h-9 px-3 rounded-[9px] text-[13px] font-medium whitespace-nowrap transition-colors', value === o.value ? 'bg-surface-3 text-ink shadow-sm' : 'text-ink-3 hover:text-ink-2')}>
          {o.label}{o.count !== undefined && <span className="ml-1.5 text-ink-3 num">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Route-based tab strip used inside modules. */
export function TabNav({ tabs }: { tabs: { to: string; label: string; end?: boolean }[] }) {
  return (
    <nav aria-label="Section" className="scroll-x -mx-4 px-4 md:mx-0 md:px-0 mb-5 border-b border-line">
      <ul className="flex gap-1 min-w-max">
        {tabs.map((t) => (
          <li key={t.to}>
            <NavLink to={t.to} end={t.end} className={({ isActive }) => cx('relative inline-flex items-center h-11 px-3 text-[13px] font-medium transition-colors', isActive ? 'text-ink after:absolute after:left-2 after:right-2 after:-bottom-px after:h-0.5 after:bg-accent after:rounded-full' : 'text-ink-3 hover:text-ink-2')}>{t.label}</NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function ListRow({ title, sub, right, to, onClick, leading, className }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; to?: string; onClick?: () => void; leading?: ReactNode; className?: string }) {
  const inner = (
    <>
      {leading}
      <div className="min-w-0 flex-1">
        <div className="text-sm text-ink truncate">{title}</div>
        {sub && <div className="text-xs text-ink-3 mt-0.5 truncate">{sub}</div>}
      </div>
      {right && <div className="shrink-0 text-right">{right}</div>}
    </>
  );
  const cls = cx('flex items-center gap-3 min-h-[52px] py-2 px-1 -mx-1 rounded-ctl text-left w-[calc(100%+0.5rem)]', (to || onClick) && 'hover:bg-surface-2 transition-colors', className);
  if (to) return <Link to={to} className={cls}>{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
  return <div className={cls}>{inner}</div>;
}
export const Divided = ({ children }: { children: ReactNode }) => <div className="divide-y divide-line">{children}</div>;

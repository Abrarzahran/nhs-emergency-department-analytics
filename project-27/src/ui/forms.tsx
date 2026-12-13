import { useId, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cx } from '@/lib/cx';
import { parseMoney, penceToInput, type Pence } from '@/lib/money';

const ctl = 'w-full bg-surface-2 border border-line rounded-ctl px-3 text-ink placeholder:text-ink-3 transition-colors hover:border-line-strong focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:opacity-50';

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="block text-xs font-medium text-ink-2 mb-1.5">{label}</span>
      {children}
      {error ? <span role="alert" className="block text-xs text-danger mt-1.5">{error}</span> : hint ? <span className="block text-xs text-ink-3 mt-1.5">{hint}</span> : null}
    </label>
  );
}
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input className={cx(ctl, 'h-11', className)} {...p} />;
export const Select = ({ className, children, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select className={cx(ctl, 'h-11 pr-8 appearance-none bg-no-repeat bg-[right_0.7rem_center] bg-[length:14px]', className)}
    style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%237e878d' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }} {...p}>{children}</select>
);
export const Textarea = ({ className, rows = 3, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={rows} className={cx(ctl, 'py-2.5 leading-relaxed resize-y', className)} {...p} />;
export const DateInput = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input type="date" className={cx(ctl, 'h-11 num', className)} {...p} />;
export const TimeInput = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input type="time" className={cx(ctl, 'h-11 num', className)} {...p} />;

/** Money input storing integer pence. Holds its own text so partial typing (e.g. "12.") is never mangled. */
export function MoneyInput({ value, onChange, allowNegative = false, placeholder = '0.00', ...rest }: { value: Pence | null | undefined; onChange: (p: Pence | null) => void; allowNegative?: boolean; placeholder?: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [text, setText] = useState(value === null || value === undefined ? '' : penceToInput(value));
  const [last, setLast] = useState<Pence | null | undefined>(value);
  if (value !== last && value !== parseMoney(text)) { setText(value === null || value === undefined ? '' : penceToInput(value)); setLast(value); }
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 text-sm pointer-events-none">£</span>
      <input inputMode={allowNegative ? 'text' : 'decimal'} autoComplete="off" className={cx(ctl, 'h-11 pl-7 num')} placeholder={placeholder} value={text}
        onChange={(e) => { const t = e.target.value; setText(t); const p = parseMoney(t); const v = p !== null && !allowNegative && p < 0 ? null : p; setLast(v); onChange(v); }}
        onBlur={() => { const p = parseMoney(text); if (p !== null) setText(penceToInput(p)); }} {...rest} />
    </div>
  );
}
export function NumberInput({ value, onChange, min, max, step = 1, ...rest }: { value: number | null | undefined; onChange: (n: number | null) => void; min?: number; max?: number; step?: number } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min' | 'max' | 'step'>) {
  return <Input type="number" inputMode="decimal" min={min} max={max} step={step} value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} className="num" {...rest} />;
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 min-h-11 py-1.5">
      <label htmlFor={id} className="min-w-0 cursor-pointer"><span className="block text-sm text-ink">{label}</span>{hint && <span className="block text-xs text-ink-3 mt-0.5">{hint}</span>}</label>
      <button id={id} type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cx('relative shrink-0 w-11 h-6 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-surface-3 border border-line-strong')}>
        <span className={cx('absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform', checked && 'translate-x-5')} />
      </button>
    </div>
  );
}

export function Checkbox({ checked, onChange, label, className }: { checked: boolean; onChange: (v: boolean) => void; label?: string; className?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={cx('grid place-items-center size-11 -m-2.5 shrink-0', className)}>
      <span className={cx('size-[22px] rounded-md border grid place-items-center transition-colors', checked ? 'bg-accent border-accent text-accent-ink' : 'border-line-strong bg-surface-2')}>
        {checked && <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7" /></svg>}
      </span>
    </button>
  );
}

export function ChipSelect<T extends string | number>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cx('h-9 px-3 rounded-full border text-[13px] transition-colors', value === o.value ? 'bg-accent-soft border-accent/50 text-accent' : 'bg-surface-2 border-line text-ink-2 hover:border-line-strong')}>{o.label}</button>
      ))}
    </div>
  );
}

export function Scale({ value, onChange, max = 5, label }: { value: number; onChange: (n: number) => void; max?: number; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1.5">
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => onChange(n)}
          className={cx('flex-1 h-11 rounded-ctl border text-sm num transition-colors', value === n ? 'bg-accent-soft border-accent/60 text-accent font-semibold' : 'bg-surface-2 border-line text-ink-2')}>{n}</button>
      ))}
    </div>
  );
}

/** Tiny form-state helper. */
export function useDraft<T extends object>(initial: T | (() => T)) {
  const [d, setD] = useState<T>(initial);
  const set = <K extends keyof T>(k: K, v: T[K]) => setD((p) => ({ ...p, [k]: v }));
  return [d, set, setD] as const;
}

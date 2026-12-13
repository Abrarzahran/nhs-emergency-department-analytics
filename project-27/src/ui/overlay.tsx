import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { cx } from '@/lib/cx';
import { Button, IconButton } from './primitives';

const FOCUSABLE = 'a[href],button:not([disabled]),textarea,input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Bottom sheet on phones, centred dialog on larger screens. Traps focus, closes on Escape, locks background scroll. */
export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const prev = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    prev.current = document.activeElement as HTMLElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => { const el = ref.current?.querySelector<HTMLElement>('input,select,textarea') ?? ref.current?.querySelector<HTMLElement>(FOCUSABLE); el?.focus({ preventScroll: true }); }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; prev.current?.focus?.({ preventScroll: true }); };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center" role="presentation">
      <div className="absolute inset-0 anim-fade" style={{ background: 'var(--overlay)' }} onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={cx('relative anim-sheet w-full bg-surface border border-line shadow-2xl flex flex-col rounded-t-[22px] md:rounded-[20px] max-h-[92dvh] md:max-h-[88dvh]', wide ? 'md:max-w-2xl' : 'md:max-w-lg')}>
        <div className="md:hidden mx-auto mt-2 h-1 w-9 rounded-full bg-line-strong" aria-hidden />
        <div className="flex items-center justify-between gap-3 px-5 pt-3 pb-2 md:pt-5">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          <IconButton label="Close" onClick={onClose} className="-mr-2"><X className="size-5" /></IconButton>
        </div>
        <div className="overflow-y-auto px-5 pb-4 flex-1 overscroll-contain">{children}</div>
        {footer && <div className="px-5 pt-3 pb-4 md:pb-5 border-t border-line flex gap-2 justify-end safe-bottom bg-surface rounded-b-[20px]">{footer}</div>}
      </div>
    </div>, document.body);
}

// ───────────── Confirm ─────────────
interface ConfirmOpts { title: string; body?: ReactNode; confirmLabel?: string; danger?: boolean }
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

// ───────────── Toast ─────────────
interface ToastOpts { title: string; tone?: 'good' | 'bad' | 'info'; action?: { label: string; onClick: () => void } }
const ToastCtx = createContext<(t: ToastOpts) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [confirmState, setConfirm] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const [toasts, setToasts] = useState<(ToastOpts & { id: number })[]>([]);
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setConfirm({ ...o, resolve })), []);
  const toast = useCallback((t: ToastOpts) => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x.slice(-2), { ...t, id }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), t.action ? 7000 : 3600);
  }, []);
  const close = (v: boolean) => { confirmState?.resolve(v); setConfirm(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      <ToastCtx.Provider value={toast}>
        {children}
        <Sheet open={!!confirmState} onClose={() => close(false)} title={confirmState?.title ?? ''}
          footer={<><Button onClick={() => close(false)}>Cancel</Button><Button variant={confirmState?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{confirmState?.confirmLabel ?? 'Confirm'}</Button></>}>
          <div className="text-sm text-ink-2 leading-relaxed pb-2">{confirmState?.body}</div>
        </Sheet>
        {createPortal(
          <div className="fixed left-0 right-0 z-[60] flex flex-col items-center gap-2 px-4 pointer-events-none bottom-[calc(env(safe-area-inset-bottom)+84px)] md:bottom-6" aria-live="polite">
            {toasts.map((t) => (
              <div key={t.id} className="anim-rise pointer-events-auto flex items-center gap-2.5 max-w-md w-full md:w-auto bg-surface-3 border border-line-strong rounded-ctl px-3.5 py-2.5 shadow-xl text-sm">
                {t.tone === 'bad' ? <AlertTriangle className="size-4 text-danger shrink-0" /> : t.tone === 'info' ? <Info className="size-4 text-info shrink-0" /> : <CheckCircle2 className="size-4 text-accent shrink-0" />}
                <span className="flex-1 min-w-0">{t.title}</span>
                {t.action && <button className="text-accent font-medium text-[13px] px-1" onClick={t.action.onClick}>{t.action.label}</button>}
              </div>
            ))}
          </div>, document.body)}
      </ToastCtx.Provider>
    </ConfirmCtx.Provider>
  );
}

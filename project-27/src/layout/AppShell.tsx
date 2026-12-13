import { lazy, useEffect, useState, Suspense } from 'react';
import { NavLink, Outlet, useLocation, Link } from 'react-router';
import { Lock, Plus, Search } from 'lucide-react';
import { cx } from '@/lib/cx';
import { MORE_NAV, PRIMARY_NAV, SIDEBAR_GROUPS } from './nav';
import { SearchSheet } from './Search';
const QuickAdd = lazy(() => import('./QuickAdd').then((m) => ({ default: m.QuickAdd })));
import { CardSkeleton } from '@/ui/primitives';
import { Logo } from './Logo';
import { lock } from '@/security/vault';
import { useAutoSync } from '@/banking/useAutoSync';

export function AppShell() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false); const [addUsed, setAddUsed] = useState(false);
  useEffect(() => { if (addOpen) setAddUsed(true); }, [addOpen]);
  const loc = useLocation(); useAutoSync();

  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true); }
      const t = e.target as HTMLElement;
      if (e.key === 'n' && !e.metaKey && !e.ctrlKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) && !t.isContentEditable) setAddOpen(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const isActive = (m?: string, to?: string, end?: boolean) => (end ? loc.pathname === to : m ? loc.pathname.startsWith(m) : false);

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[248px_1fr]">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col sticky top-0 h-dvh border-r border-line bg-bg px-3 py-5 overflow-y-auto" aria-label="Primary">
        <Link to="/" className="flex items-center gap-2.5 px-2 mb-6"><Logo className="size-7" /><span className="font-semibold tracking-tight">PROJECT 27</span></Link>
        <nav className="flex-1 space-y-5">
          {SIDEBAR_GROUPS.map((g) => (
            <div key={g.label}>
              <div className="label px-2 mb-1.5">{g.label}</div>
              <ul className="space-y-0.5">
                {g.items.map((it) => (
                  <li key={it.to}>
                    <NavLink to={it.to} end={it.end || it.to === '/'} className={({ isActive: a }) => cx('flex items-center gap-2.5 h-10 px-2.5 rounded-ctl text-[13.5px] transition-colors', a ? 'bg-surface-2 text-ink font-medium' : 'text-ink-2 hover:text-ink hover:bg-surface')}>
                      {({ isActive: a }) => (<><it.icon className={cx('size-[18px]', a ? 'text-accent' : 'text-ink-3')} strokeWidth={1.8} />{it.label}</>)}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="px-2 pt-4 text-[11px] text-ink-3 leading-relaxed">Data stays on this device unless you export it.</div>
      </aside>

      <div className="min-w-0 flex flex-col min-h-dvh">
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-bg/85 backdrop-blur-xl border-b border-line/70 safe-top">
          <div className="h-14 md:h-16 px-4 md:px-8 max-w-[1240px] mx-auto w-full flex items-center gap-3">
            <Link to="/" className="md:hidden flex items-center gap-2"><Logo className="size-6" /><span className="text-[13px] font-semibold tracking-tight">PROJECT 27</span></Link>
            <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search" className="hidden md:flex items-center gap-2.5 h-10 w-full max-w-md px-3 rounded-ctl bg-surface border border-line text-ink-3 text-sm hover:border-line-strong transition-colors">
              <Search className="size-4" /><span className="flex-1 text-left">Search everything</span><kbd className="text-[11px] border border-line rounded px-1.5 py-0.5">⌘K</kbd>
            </button>
            <div className="flex-1 md:hidden" />
            <button type="button" onClick={() => setSearchOpen(true)} aria-label="Search" className="md:hidden grid place-items-center size-11 text-ink-2"><Search className="size-5" /></button>
            <button type="button" onClick={() => lock('Locked')} aria-label="Lock" className="grid place-items-center size-11 md:size-10 -mr-2 md:mr-0 text-ink-2 hover:text-ink"><Lock className="size-5 md:size-[18px]" /></button>
            <button type="button" onClick={() => setAddOpen(true)} className="hidden md:inline-flex items-center gap-1.5 h-10 px-4 rounded-ctl bg-accent text-accent-ink text-sm font-semibold hover:bg-accent-strong transition-colors"><Plus className="size-4" strokeWidth={2.5} />Quick add</button>
          </div>
        </header>

        <main id="main" className="flex-1 w-full max-w-[1240px] mx-auto px-4 md:px-8 pt-5 md:pt-8 pb-[calc(env(safe-area-inset-bottom)+112px)] md:pb-16">
          <Suspense fallback={<div className="space-y-3"><CardSkeleton /><CardSkeleton rows={4} /></div>}>
            <div key={loc.pathname.split('/').slice(0, 3).join('/')} className="anim-rise"><Outlet /></div>
          </Suspense>
        </main>
      </div>

      {/* Mobile FAB + bottom navigation */}
      <button type="button" onClick={() => setAddOpen(true)} aria-label="Quick add" className="md:hidden fixed right-4 z-40 size-14 rounded-full bg-accent text-accent-ink grid place-items-center shadow-[0_8px_28px_-6px_rgb(16_185_129/0.55)] active:scale-95 transition-transform bottom-[calc(env(safe-area-inset-bottom)+76px)]">
        <Plus className="size-6" strokeWidth={2.5} />
      </button>
      <nav aria-label="Primary" className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-bg/90 backdrop-blur-xl border-t border-line safe-bottom">
        <ul className="grid grid-cols-5 h-16 max-w-xl mx-auto">
          {PRIMARY_NAV.map((it) => {
            const active = isActive(it.match, it.to, it.end);
            return (
              <li key={it.to}>
                <NavLink to={it.to} end={it.end} aria-current={active ? 'page' : undefined} className="h-full flex flex-col items-center justify-center gap-1 relative">
                  <it.icon className={cx('size-[22px] transition-colors', active ? 'text-accent' : 'text-ink-3')} strokeWidth={active ? 2.1 : 1.8} />
                  <span className={cx('text-[10.5px] font-medium transition-colors', active ? 'text-ink' : 'text-ink-3')}>{it.label}</span>
                  {active && <span className="absolute top-0 h-0.5 w-7 rounded-full bg-accent" />}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>

      <SearchSheet open={searchOpen} onClose={() => setSearchOpen(false)} />
      {(addOpen || addUsed) && <Suspense fallback={null}><QuickAdd open={addOpen} onClose={() => setAddOpen(false)} /></Suspense>}
    </div>
  );
}
export const MORE_LINKS = MORE_NAV;

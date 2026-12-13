import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Search as SearchIcon, CornerDownLeft } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, alive } from '@/db/db';
import { Sheet } from '@/ui/overlay';
import { Input } from '@/ui/forms';
import { fmtMoney } from '@/lib/money';
import { fmtDate } from '@/lib/dates';

interface Hit { key: string; group: string; title: string; sub?: string; to: string }

/** Client-side search across the main records. Private reflections and decisions are deliberately excluded. */
export function SearchSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const nav = useNavigate();
  useEffect(() => { if (!open) setQ(''); }, [open]);
  const idx = useLiveQuery(async () => {
    if (!open) return null;
    const [txns, jobs, customers, apps, contacts, tasks, goals, modules, assessments, skills, accounts] = await Promise.all([
      db.txns.toArray(), db.jobs.toArray(), db.customers.toArray(), db.applications.toArray(), db.contacts.toArray(), db.tasks.toArray(), db.goals.toArray(), db.modules.toArray(), db.assessments.toArray(), db.skills.toArray(), db.accounts.toArray(),
    ]);
    const hits: Hit[] = [];
    for (const t of alive(txns)) hits.push({ key: t.id, group: 'Transactions', title: t.description, sub: `${fmtDate(t.date)} · ${fmtMoney(t.amount)}`, to: `/finance/transactions?open=${t.id}` });
    for (const a of alive(accounts)) hits.push({ key: a.id, group: 'Accounts', title: a.name, sub: a.institution, to: '/finance/accounts' });
    const cust = new Map(alive(customers).map((c) => [c.id, c.name]));
    for (const j of alive(jobs)) hits.push({ key: j.id, group: 'EXTERMA jobs', title: `${j.treatment}${j.customerId ? ` · ${cust.get(j.customerId) ?? ''}` : ''}`, sub: `${fmtDate(j.date)} · ${fmtMoney(j.price)}`, to: `/work/exterma/jobs?open=${j.id}` });
    for (const c of alive(customers)) hits.push({ key: c.id, group: 'Customers', title: c.name, sub: c.phone ?? c.email, to: `/work/exterma/customers?open=${c.id}` });
    for (const a of alive(apps)) hits.push({ key: a.id, group: 'Applications', title: `${a.role} at ${a.company}`, sub: a.stage, to: `/work/career?open=${a.id}` });
    for (const c of alive(contacts)) hits.push({ key: c.id, group: 'Contacts', title: c.name, sub: [c.title, c.company].filter(Boolean).join(' · '), to: `/work/career/contacts?open=${c.id}` });
    for (const t of alive(tasks)) hits.push({ key: t.id, group: 'Tasks', title: t.title, sub: t.status, to: `/goals?open=${t.id}` });
    for (const g of alive(goals)) hits.push({ key: g.id, group: 'Goals', title: g.title, sub: g.level, to: `/goals/tree?open=${g.id}` });
    for (const m of alive(modules)) hits.push({ key: m.id, group: 'Modules', title: m.name, sub: m.code, to: '/work/education' });
    for (const a of alive(assessments)) hits.push({ key: a.id, group: 'Assessments', title: a.title, sub: a.dueDate ? fmtDate(a.dueDate) : undefined, to: '/work/education' });
    for (const s of alive(skills)) hits.push({ key: s.id, group: 'Skills', title: s.name, sub: s.group, to: `/work/skills?open=${s.id}` });
    return hits;
  }, [open]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!idx || s.length < 2) return [];
    const terms = s.split(/\s+/);
    return idx.filter((h) => { const hay = `${h.title} ${h.sub ?? ''} ${h.group}`.toLowerCase(); return terms.every((t) => hay.includes(t)); }).slice(0, 40);
  }, [idx, q]);
  const grouped = useMemo(() => { const m = new Map<string, Hit[]>(); for (const r of results) m.set(r.group, [...(m.get(r.group) ?? []), r]); return [...m.entries()]; }, [results]);
  const go = (to: string) => { onClose(); nav(to); };

  return (
    <Sheet open={open} onClose={onClose} title="Search">
      <div className="relative mb-3">
        <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-ink-3" />
        <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Transactions, jobs, contacts, goals..." className="pl-9" aria-label="Search" onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) go(results[0].to); }} />
      </div>
      {q.trim().length < 2 ? <p className="text-[13px] text-ink-3 py-6 text-center">Type at least two characters. Search runs on this device only.</p>
        : !results.length ? <p className="text-[13px] text-ink-3 py-6 text-center">No matches.</p>
        : <div className="space-y-4 pb-2">{grouped.map(([g, hs]) => (
          <div key={g}><div className="label mb-1">{g}</div>
            {hs.map((h) => (
              <button key={h.key} type="button" onClick={() => go(h.to)} className="w-full text-left flex items-center gap-2 min-h-12 px-2 -mx-2 rounded-ctl hover:bg-surface-2">
                <span className="min-w-0 flex-1"><span className="block text-sm truncate">{h.title}</span>{h.sub && <span className="block text-xs text-ink-3 truncate">{h.sub}</span>}</span>
                <CornerDownLeft className="size-3.5 text-ink-3 shrink-0" />
              </button>
            ))}
          </div>))}</div>}
    </Sheet>
  );
}

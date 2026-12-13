import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, BookOpen, Briefcase, CheckSquare, SprayCan, UserPlus, Wrench } from 'lucide-react';
import { Sheet } from '@/ui/overlay';
import { TxnSheet } from '@/features/finance/forms';
import { JobSheet } from '@/features/exterma/Jobs';
import { BizExpenseSheet } from '@/features/exterma/Money';
import { ContactSheet, ApplicationSheet } from '@/features/career/forms';
import { TaskSheet } from '@/features/goals/TaskSheet';
import { SessionSheet } from '@/features/skills/Skills';
import type { TxnKind } from '@/db/types';

type Kind = 'expense' | 'income' | 'job' | 'bizexp' | 'contact' | 'app' | 'task' | 'learn';
const ACTIONS: { k: Kind; label: string; icon: typeof Wrench }[] = [
  { k: 'expense', label: 'Expense', icon: ArrowUpRight },
  { k: 'income', label: 'Income', icon: ArrowDownLeft },
  { k: 'job', label: 'EXTERMA job', icon: SprayCan },
  { k: 'bizexp', label: 'EXTERMA cost', icon: Wrench },
  { k: 'task', label: 'Task', icon: CheckSquare },
  { k: 'learn', label: 'Learning session', icon: BookOpen },
  { k: 'app', label: 'Application', icon: Briefcase },
  { k: 'contact', label: 'Contact', icon: UserPlus },
];

export function QuickAdd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [active, setActive] = useState<Kind | null>(null);
  const close = () => setActive(null);
  const pick = (k: Kind) => { onClose(); setActive(k); };
  return (<>
    <Sheet open={open} onClose={onClose} title="Quick add">
      <div className="grid grid-cols-2 gap-2.5">
        {ACTIONS.map(({ k, label, icon: Icon }) => (
          <button key={k} type="button" onClick={() => pick(k)} className="flex items-center gap-3 min-h-14 px-4 rounded-card bg-surface-2 border border-line hover:border-accent text-left text-sm font-medium">
            <Icon className="size-5 text-accent" aria-hidden />{label}
          </button>
        ))}
      </div>
    </Sheet>
    <TxnSheet open={active === 'expense' || active === 'income'} onClose={close} defaultKind={(active === 'income' ? 'income' : 'expense') as TxnKind} />
    <JobSheet open={active === 'job'} onClose={close} />
    <BizExpenseSheet open={active === 'bizexp'} onClose={close} />
    <TaskSheet open={active === 'task'} onClose={close} />
    <SessionSheet open={active === 'learn'} onClose={close} />
    <ApplicationSheet open={active === 'app'} onClose={close} />
    <ContactSheet open={active === 'contact'} onClose={close} />
  </>);
}

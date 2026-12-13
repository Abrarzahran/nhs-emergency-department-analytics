import type { Category, Goal, Skill } from '@/db/types';
import { uid, nowIso } from '@/lib/dates';

type NewCat = Omit<Category, 'id' | 'createdAt' | 'updatedAt'>;
export const DEFAULT_CATEGORIES: NewCat[] = [
  { name: 'Housing', kind: 'expense', essential: true }, { name: 'Groceries', kind: 'expense', essential: true },
  { name: 'Transport', kind: 'expense', essential: true }, { name: 'Bills and utilities', kind: 'expense', essential: true },
  { name: 'Phone and internet', kind: 'expense', essential: true }, { name: 'Tuition and education', kind: 'expense', essential: true },
  { name: 'Family support', kind: 'expense', essential: true }, { name: 'Health and fitness', kind: 'expense', essential: false },
  { name: 'Eating out', kind: 'expense', essential: false }, { name: 'Subscriptions', kind: 'expense', essential: false },
  { name: 'Shopping', kind: 'expense', essential: false }, { name: 'Entertainment', kind: 'expense', essential: false },
  { name: 'Travel', kind: 'expense', essential: false }, { name: 'Giving and charity', kind: 'expense', essential: false },
  { name: 'Tax', kind: 'expense', essential: true }, { name: 'Fees and interest', kind: 'expense', essential: false }, { name: 'Other', kind: 'expense', essential: false },
  { name: 'Employment', kind: 'income' }, { name: 'Student finance', kind: 'income' }, { name: 'Gifts', kind: 'income' }, { name: 'Interest', kind: 'income' }, { name: 'Refunds', kind: 'income' }, { name: 'Other income', kind: 'income' },
];

const g = (group: string, names: string[], target = 5): Omit<Skill, 'id' | 'createdAt' | 'updatedAt'>[] => names.map((name) => ({ name, group, level: 1, target }));
export const DEFAULT_SKILLS: Omit<Skill, 'id' | 'createdAt' | 'updatedAt'>[] = [
  ...g('AI and machine learning', ['AI fundamentals', 'Machine learning fundamentals', 'Large language models', 'Prompt engineering', 'AI agents', 'RAG', 'Embeddings', 'Vector databases', 'AI evaluation']),
  ...g('Engineering', ['APIs', 'Webhooks', 'SQL', 'Python', 'Authentication', 'Databases', 'Cloud infrastructure', 'Software architecture', 'Deployment'], 4),
  ...g('Reliability', ['System reliability', 'Queues', 'Concurrency', 'Rate limits', 'Retries', 'Idempotency', 'Caching', 'Error handling'], 4),
  ...g('Governance', ['Data privacy', 'Security', 'Cost management'], 4),
  ...g('Business and delivery', ['Business analysis', 'Requirements gathering', 'Stakeholder communication', 'AI implementation', 'Commercial return on investment']),
];

type NewGoal = Omit<Goal, 'id' | 'createdAt' | 'updatedAt'>;
/** Suggested long-term objectives from the original brief. They are adjustable aspirations, not predictions. */
export function starterObjectives(deadline: string): NewGoal[] {
  const base = { level: 'vision' as const, parentId: null, deadline, dependencies: [], status: 'active' as const, reviews: [], progress: 0 };
  const rows: [string, string, string, NewGoal['target']?][] = [
    ['Annual personal income of £150,000 or more', 'Money', 'Gives my household and family real security.', { label: 'Annual personal income', unit: '£', targetValue: 150000, currentValue: 0, link: 'manual' }],
    ['Personal net assets of £100,000 or more', 'Money', 'Financial stability that does not depend on one pay cheque.', { label: 'Net worth', unit: '£', targetValue: 100000, currentValue: 0, link: 'netWorth' }],
    ['A strong career in AI solutions, business transformation or equivalent entrepreneurial income', 'Career', 'Work at the intersection of AI, engineering and business.'],
    ['A profitable business that does not depend entirely on my personal labour', 'Business', 'Scale beyond my own hours.'],
    ['Financial stability sufficient to support a household', 'Money', 'A future family should be secure.'],
    ['Ability to financially support my family', 'Family', 'Looking after the people who matter most.'],
    ['Strong technical and commercial competency', 'Skills', 'Credible, evidenced ability, not just familiarity.'],
    ['Consistent religious practice', 'Faith', 'Faith is a foundation, not a metric.'],
    ['Good physical health', 'Health', 'Energy and longevity.'],
    ['Meaningful professional relationships', 'Network', 'Relationships built on real value in both directions.'],
    ['Financial independence', 'Money', 'Choice over how I spend my time.'],
  ];
  return rows.map(([title, category, motivation, target]) => ({ ...base, title, category, motivation, priority: 2 as const, target }));
}
export const withMeta = <T extends object>(o: T): T & { id: string; createdAt: string; updatedAt: string } => ({ id: uid(), createdAt: nowIso(), updatedAt: nowIso(), ...o });

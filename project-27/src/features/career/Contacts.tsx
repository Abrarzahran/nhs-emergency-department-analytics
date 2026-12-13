import { useMemo, useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { Badge, Button, Card, CardHeader, CardSkeleton, EmptyState, ListRow } from '@/ui/primitives';
import { Input } from '@/ui/forms';
import { useRows } from '@/hooks/data';
import { ContactSheet } from './forms';
import { contactNudges } from '@/domain/career';
import type { Contact } from '@/db/types';
import { fmtDate, diffDays, today } from '@/lib/dates';
import { useOpenParam } from '@/hooks/useOpenParam';

export default function Contacts() {
  const contacts = useRows('contacts');
  const [editing, setEditing] = useState<Contact | null>(null); const [adding, setAdding] = useState(false); const [q, setQ] = useState('');
  useOpenParam(contacts, setEditing);
  const nudges = useMemo(() => contactNudges(contacts ?? []), [contacts]);
  if (!contacts) return <CardSkeleton rows={4} />;
  const rows = contacts.filter((c) => !q || `${c.name} ${c.company ?? ''} ${c.title ?? ''}`.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (b.lastContact ?? '').localeCompare(a.lastContact ?? ''));
  return (
    <div className="space-y-4">
      {nudges.length > 0 && <Card><CardHeader title="Worth reaching out" sub="People to check in with. Lead with something useful to them, not a request." />
        <div className="divide-y divide-line">{nudges.slice(0, 5).map((n) => <ListRow key={n.contact.id} title={n.contact.name} sub={n.reason === 'follow_up' ? `Follow up planned ${fmtDate(n.dueDate)}` : `Last spoke ${n.contact.lastContact ? `${diffDays(n.contact.lastContact, today())} days ago` : 'never'}`} right={<Badge tone={n.reason === 'follow_up' ? 'info' : 'neutral'}>{n.reason === 'follow_up' ? 'Follow up' : 'Catch up'}</Badge>} onClick={() => setEditing(n.contact)} />)}</div></Card>}
      <div className="flex gap-2.5"><Input aria-label="Search contacts" placeholder="Search contacts" value={q} onChange={(e) => setQ(e.target.value)} /><Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>Contact</Button></div>
      {!contacts.length ? <Card><EmptyState icon={<Users className="size-5" />} title="No contacts yet" body="Record people you meet: how you met, what you discussed and when to be in touch. Only keep what you would be comfortable with them seeing." action={<Button variant="primary" onClick={() => setAdding(true)}>Add contact</Button>} /></Card>
        : <Card><div className="divide-y divide-line">{rows.map((c) => <ListRow key={c.id} title={c.name} sub={[c.title, c.company].filter(Boolean).join(' · ') || c.kind} right={<span className="text-xs text-ink-3">{c.lastContact ? `Spoke ${fmtDate(c.lastContact)}` : 'No contact logged'}</span>} onClick={() => setEditing(c)} />)}</div></Card>}
      <ContactSheet open={adding || !!editing} editing={editing} onClose={() => { setAdding(false); setEditing(null); }} />
    </div>
  );
}

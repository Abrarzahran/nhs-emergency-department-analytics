import { useEffect, useState } from 'react';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { Button } from '@/ui/primitives';
import { ChipSelect, DateInput, Field, Input, Select, Textarea, Toggle, useDraft } from '@/ui/forms';
import { create, patch, remove } from '@/db/db';
import { useRows } from '@/hooks/data';
import type { Task } from '@/db/types';
import { today } from '@/lib/dates';

export function TaskSheet({ open, onClose, editing, focusToday }: { open: boolean; onClose: () => void; editing?: Task | null; focusToday?: boolean }) {
  const goals = useRows('goals') ?? []; const tasks = useRows('tasks') ?? []; const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft({ title: '', priority: 2 as 1 | 2 | 3, dueDate: '', goalId: '', notes: '', focus: false }); const [err, setErr] = useState('');
  useEffect(() => { if (open) { setErr(''); setD(editing ? { title: editing.title, priority: editing.priority, dueDate: editing.dueDate ?? '', goalId: editing.goalId ?? '', notes: editing.notes ?? '', focus: editing.focusDate === today() } : { title: '', priority: 2, dueDate: '', goalId: '', notes: '', focus: !!focusToday }); } }, [open, editing?.id, focusToday]); // eslint-disable-line react-hooks/exhaustive-deps
  const focusCount = tasks.filter((t) => t.status === 'todo' && t.focusDate === today() && t.id !== editing?.id).length;
  async function save() {
    if (!d.title.trim()) { setErr('What needs doing?'); return; }
    if (d.focus && focusCount >= 3) { setErr('Today already has three priorities. Remove one first, or leave this off.'); return; }
    const row = { title: d.title.trim(), priority: d.priority, dueDate: d.dueDate || undefined, goalId: d.goalId || null, notes: d.notes.trim() || undefined, focusDate: d.focus ? today() : null };
    if (editing) await patch('tasks', editing.id, row); else await create('tasks', { ...row, status: 'todo' });
    toast({ title: editing ? 'Task updated' : 'Task added' }); onClose();
  }
  return (
    <Sheet open={open} onClose={onClose} title={editing ? 'Edit task' : 'Add task'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete task?', danger: true, confirmLabel: 'Delete' })) { await remove('tasks', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2"><Field label="Task" error={err}><Input value={d.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Send application to ..." onKeyDown={(e) => { if (e.key === 'Enter') save(); }} /></Field>
        <ChipSelect label="Priority" value={d.priority} onChange={(v) => set('priority', v as 1 | 2 | 3)} options={[{ value: 1, label: 'High' }, { value: 2, label: 'Normal' }, { value: 3, label: 'Low' }]} />
        <div className="grid grid-cols-2 gap-3"><Field label="Due date"><DateInput value={d.dueDate} onChange={(e) => set('dueDate', e.target.value)} /></Field><Field label="Supports goal"><Select value={d.goalId} onChange={(e) => set('goalId', e.target.value)}><option value="">None</option>{goals.filter((g) => g.status === 'active').map((g) => <option key={g.id} value={g.id}>{g.title.slice(0, 60)}</option>)}</Select></Field></div>
        <Toggle checked={d.focus} onChange={(v) => set('focus', v)} label="One of today's three" hint={`${focusCount} of 3 chosen`} />
        <Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field></div>
    </Sheet>
  );
}

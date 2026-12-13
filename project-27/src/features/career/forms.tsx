import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Sheet, useConfirm, useToast } from '@/ui/overlay';
import { Button } from '@/ui/primitives';
import { DateInput, Field, Input, MoneyInput, Select, Textarea, useDraft } from '@/ui/forms';
import { create, patch, remove } from '@/db/db';
import { useRows } from '@/hooks/data';
import type { AppStage, Application, Contact } from '@/db/types';
import { ROLE_TYPES, STAGES } from '@/domain/career';
import { today } from '@/lib/dates';
import type { Pence } from '@/lib/money';

interface AD { company: string; role: string; roleType: string; location: string; salaryMin: Pence | null; salaryMax: Pence | null; deadline: string; appliedDate: string; stage: AppStage; recruiter: string; followUpDate: string; url: string; cvVersion: string;
  jobDescription: string; skills: string; interviewPrep: string; outcome: string; notes: string; contactIds: string[]; interviews: { date: string; kind: string; notes?: string }[]; assessmentDates: string[]; documents: { label: string; url: string }[] }
const blankA = (): AD => ({ company: '', role: '', roleType: '', location: 'London', salaryMin: null, salaryMax: null, deadline: '', appliedDate: '', stage: 'wishlist', recruiter: '', followUpDate: '', url: '', cvVersion: '', jobDescription: '', skills: '', interviewPrep: '', outcome: '', notes: '', contactIds: [], interviews: [], assessmentDates: [], documents: [] });

export function ApplicationSheet({ open, onClose, editing, defaultStage = 'wishlist' }: { open: boolean; onClose: () => void; editing?: Application | null; defaultStage?: AppStage }) {
  const toast = useToast(); const confirm = useConfirm(); const contacts = useRows('contacts') ?? [];
  const [d, set, setD] = useDraft<AD>(blankA); const [err, setErr] = useState<Record<string, string>>({}); const [more, setMore] = useState(false);
  useEffect(() => {
    if (!open) return; setErr({});
    if (editing) { setD({ ...blankA(), ...editing, roleType: editing.roleType ?? '', location: editing.location ?? '', salaryMin: editing.salaryMin ?? null, salaryMax: editing.salaryMax ?? null, deadline: editing.deadline ?? '', appliedDate: editing.appliedDate ?? '', recruiter: editing.recruiter ?? '', followUpDate: editing.followUpDate ?? '', url: editing.url ?? '', cvVersion: editing.cvVersion ?? '', jobDescription: editing.jobDescription ?? '', skills: editing.skills.join(', '), interviewPrep: editing.interviewPrep ?? '', outcome: editing.outcome ?? '', notes: editing.notes ?? '' }); setMore(true); }
    else { setD({ ...blankA(), stage: defaultStage }); setMore(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);
  async function save() {
    const e: Record<string, string> = {};
    if (!d.company.trim()) e.company = 'Company is required.'; if (!d.role.trim()) e.role = 'Role is required.';
    if (d.salaryMin && d.salaryMax && d.salaryMin > d.salaryMax) e.salaryMax = 'Maximum is below minimum.';
    if (d.url && !/^https?:\/\//i.test(d.url)) e.url = 'Link must start with http:// or https://';
    setErr(e); if (Object.keys(e).length) return;
    const applied = d.appliedDate || (['applied', 'screening', 'interview', 'final', 'offer', 'accepted'].includes(d.stage) && !editing?.appliedDate ? today() : d.appliedDate);
    const row = { company: d.company.trim(), role: d.role.trim(), roleType: d.roleType || undefined, location: d.location.trim() || undefined, salaryMin: d.salaryMin ?? undefined, salaryMax: d.salaryMax ?? undefined, deadline: d.deadline || undefined, appliedDate: applied || undefined, stage: d.stage, recruiter: d.recruiter.trim() || undefined, followUpDate: d.followUpDate || undefined, url: d.url.trim() || undefined, cvVersion: d.cvVersion.trim() || undefined,
      jobDescription: d.jobDescription.trim() || undefined, skills: d.skills.split(',').map((s) => s.trim()).filter(Boolean), interviewPrep: d.interviewPrep.trim() || undefined, outcome: d.outcome.trim() || undefined, notes: d.notes.trim() || undefined, contactIds: d.contactIds, interviews: d.interviews.filter((i) => i.date), assessmentDates: d.assessmentDates.filter(Boolean), documents: d.documents.filter((x) => x.url) };
    if (editing) await patch('applications', editing.id, row); else await create('applications', row);
    toast({ title: editing ? 'Application updated' : 'Application added' }); onClose();
  }
  return (
    <Sheet wide open={open} onClose={onClose} title={editing ? 'Edit application' : 'Add application'} footer={<>{editing && <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={async () => { if (await confirm({ title: 'Delete application?', body: 'Restorable from Settings, Trash.', danger: true, confirmLabel: 'Delete' })) { await remove('applications', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        <div className="grid grid-cols-2 gap-3"><Field label="Company" error={err.company}><Input value={d.company} onChange={(e) => set('company', e.target.value)} /></Field><Field label="Role" error={err.role}><Input value={d.role} onChange={(e) => set('role', e.target.value)} /></Field>
          <Field label="Stage"><Select value={d.stage} onChange={(e) => set('stage', e.target.value as AppStage)}>{STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</Select></Field>
          <Field label="Role type"><Select value={d.roleType} onChange={(e) => set('roleType', e.target.value)}><option value="">Not set</option>{ROLE_TYPES.map((r) => <option key={r}>{r}</option>)}</Select></Field>
          <Field label="Deadline"><DateInput value={d.deadline} onChange={(e) => set('deadline', e.target.value)} /></Field><Field label="Date applied"><DateInput value={d.appliedDate} onChange={(e) => set('appliedDate', e.target.value)} /></Field>
          <Field label="Follow-up date"><DateInput value={d.followUpDate} onChange={(e) => set('followUpDate', e.target.value)} /></Field><Field label="Location"><Input value={d.location} onChange={(e) => set('location', e.target.value)} /></Field></div>
        <Button size="sm" variant="ghost" onClick={() => setMore(!more)}>{more ? 'Hide details' : 'More details'}</Button>
        {more && <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3"><Field label="Salary from"><MoneyInput value={d.salaryMin} onChange={(v) => set('salaryMin', v)} /></Field><Field label="Salary to" error={err.salaryMax}><MoneyInput value={d.salaryMax} onChange={(v) => set('salaryMax', v)} /></Field>
            <Field label="Recruiter"><Input value={d.recruiter} onChange={(e) => set('recruiter', e.target.value)} /></Field><Field label="CV version"><Input value={d.cvVersion} onChange={(e) => set('cvVersion', e.target.value)} placeholder="e.g. AI consulting v3" /></Field></div>
          <Field label="Posting link" error={err.url}><Input type="url" value={d.url} onChange={(e) => set('url', e.target.value)} placeholder="https://" /></Field>
          <Field label="Professional contacts"><select multiple className="w-full min-h-24 bg-surface-2 border border-line rounded-ctl p-2 text-sm" value={d.contactIds} onChange={(e) => set('contactIds', [...e.target.selectedOptions].map((o) => o.value))} aria-label="Professional contacts">{contacts.map((c: Contact) => <option key={c.id} value={c.id}>{c.name}{c.company ? `, ${c.company}` : ''}</option>)}</select></Field>
          <Field label="Required skills (comma separated)"><Input value={d.skills} onChange={(e) => set('skills', e.target.value)} /></Field>
          <Field label="Job description"><Textarea rows={4} value={d.jobDescription} onChange={(e) => set('jobDescription', e.target.value)} /></Field>
          <div><div className="label mb-1.5">Interviews</div>{d.interviews.map((it, i) => <div key={i} className="grid grid-cols-[1fr_1fr_36px] gap-2 mb-2"><DateInput aria-label="Interview date" value={it.date} onChange={(e) => set('interviews', d.interviews.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} /><Input aria-label="Interview type" placeholder="Type, e.g. Technical" value={it.kind} onChange={(e) => set('interviews', d.interviews.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)))} /><button type="button" aria-label="Remove interview" className="text-ink-3 hover:text-danger" onClick={() => set('interviews', d.interviews.filter((_, j) => j !== i))}><Trash2 className="size-4 mx-auto" /></button></div>)}
            <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => set('interviews', [...d.interviews, { date: today(), kind: '' }])}>Add interview</Button></div>
          <div><div className="label mb-1.5">Assessment dates</div>{d.assessmentDates.map((a, i) => <div key={i} className="grid grid-cols-[1fr_36px] gap-2 mb-2"><DateInput aria-label="Assessment date" value={a} onChange={(e) => set('assessmentDates', d.assessmentDates.map((x, j) => (j === i ? e.target.value : x)))} /><button type="button" aria-label="Remove assessment" className="text-ink-3 hover:text-danger" onClick={() => set('assessmentDates', d.assessmentDates.filter((_, j) => j !== i))}><Trash2 className="size-4 mx-auto" /></button></div>)}
            <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => set('assessmentDates', [...d.assessmentDates, today()])}>Add assessment</Button></div>
          <div><div className="label mb-1.5">Documents (links)</div>{d.documents.map((doc, i) => <div key={i} className="grid grid-cols-[1fr_1.4fr_36px] gap-2 mb-2"><Input aria-label="Document label" placeholder="Label" value={doc.label} onChange={(e) => set('documents', d.documents.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} /><Input aria-label="Document link" placeholder="https://drive.google.com/..." value={doc.url} onChange={(e) => set('documents', d.documents.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} /><button type="button" aria-label="Remove document" className="text-ink-3 hover:text-danger" onClick={() => set('documents', d.documents.filter((_, j) => j !== i))}><Trash2 className="size-4 mx-auto" /></button></div>)}
            <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => set('documents', [...d.documents, { label: '', url: '' }])}>Add link</Button></div>
          <Field label="Interview preparation"><Textarea rows={3} value={d.interviewPrep} onChange={(e) => set('interviewPrep', e.target.value)} /></Field>
          <Field label="Outcome"><Input value={d.outcome} onChange={(e) => set('outcome', e.target.value)} placeholder="e.g. Rejected after interview, feedback..." /></Field>
          <Field label="Notes"><Textarea rows={3} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field></div>}
      </div>
    </Sheet>
  );
}

interface CD { name: string; company: string; title: string; email: string; phone: string; linkedin: string; howMet: string; kind: Contact['kind']; lastContact: string; followUpDate: string; cadenceDays: number | null; context: string; opportunities: string; notes: string }
const blankC = (): CD => ({ name: '', company: '', title: '', email: '', phone: '', linkedin: '', howMet: '', kind: 'career', lastContact: '', followUpDate: '', cadenceDays: 45, context: '', opportunities: '', notes: '' });
export function ContactSheet({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: Contact | null }) {
  const toast = useToast(); const confirm = useConfirm();
  const [d, set, setD] = useDraft<CD>(blankC); const [err, setErr] = useState<Record<string, string>>({}); const [convo, setConvo] = useState(''); const [convoDate, setConvoDate] = useState(today());
  useEffect(() => { if (open) { setErr({}); setConvo(''); setConvoDate(today()); setD(editing ? { ...blankC(), name: editing.name, company: editing.company ?? '', title: editing.title ?? '', email: editing.email ?? '', phone: editing.phone ?? '', linkedin: editing.linkedin ?? '', howMet: editing.howMet ?? '', kind: editing.kind, lastContact: editing.lastContact ?? '', followUpDate: editing.followUpDate ?? '', cadenceDays: editing.cadenceDays ?? 45, context: editing.context ?? '', opportunities: editing.opportunities ?? '', notes: editing.notes ?? '' } : blankC()); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editing?.id]);
  async function save() {
    const e: Record<string, string> = {};
    if (!d.name.trim()) e.name = 'Name is required.'; if (d.email && !/^\S+@\S+\.\S+$/.test(d.email)) e.email = 'That email does not look right.';
    if (d.linkedin && !/^https?:\/\//i.test(d.linkedin)) e.linkedin = 'Link must start with https://';
    setErr(e); if (Object.keys(e).length) return;
    const conversations = [...(editing?.conversations ?? [])];
    let last = d.lastContact || undefined;
    if (convo.trim()) { conversations.push({ date: convoDate, note: convo.trim() }); if (!last || convoDate > last) last = convoDate; }
    const row = { name: d.name.trim(), company: d.company.trim() || undefined, title: d.title.trim() || undefined, email: d.email.trim() || undefined, phone: d.phone.trim() || undefined, linkedin: d.linkedin.trim() || undefined, howMet: d.howMet.trim() || undefined, kind: d.kind, lastContact: last, followUpDate: d.followUpDate || undefined, cadenceDays: d.cadenceDays ?? undefined, context: d.context.trim() || undefined, opportunities: d.opportunities.trim() || undefined, notes: d.notes.trim() || undefined, conversations };
    if (editing) await patch('contacts', editing.id, row); else await create('contacts', row);
    toast({ title: convo.trim() ? 'Conversation logged' : 'Contact saved' }); onClose();
  }
  return (
    <Sheet wide open={open} onClose={onClose} title={editing ? editing.name : 'Add contact'} footer={<>{editing && <Button variant="danger" onClick={async () => { if (await confirm({ title: 'Delete contact?', danger: true, confirmLabel: 'Delete' })) { await remove('contacts', editing.id); onClose(); } }}>Delete</Button>}<div className="flex-1" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-4 pb-2">
        <div className="grid grid-cols-2 gap-3"><Field label="Name" error={err.name}><Input value={d.name} onChange={(e) => set('name', e.target.value)} /></Field><Field label="Company"><Input value={d.company} onChange={(e) => set('company', e.target.value)} /></Field>
          <Field label="Job title"><Input value={d.title} onChange={(e) => set('title', e.target.value)} /></Field><Field label="Relationship"><Select value={d.kind} onChange={(e) => set('kind', e.target.value as Contact['kind'])}><option value="career">Career contact</option><option value="mentor">Mentor</option><option value="peer">Peer</option><option value="recruiter">Recruiter</option><option value="business">EXTERMA or business</option><option value="other">Other</option></Select></Field>
          <Field label="Email" error={err.email}><Input type="email" value={d.email} onChange={(e) => set('email', e.target.value)} /></Field><Field label="Phone"><Input inputMode="tel" value={d.phone} onChange={(e) => set('phone', e.target.value)} /></Field></div>
        <Field label="LinkedIn or profile link" error={err.linkedin}><Input type="url" value={d.linkedin} onChange={(e) => set('linkedin', e.target.value)} /></Field>
        <Field label="How we met"><Input value={d.howMet} onChange={(e) => set('howMet', e.target.value)} /></Field>
        <div className="p-3 rounded-ctl bg-surface-2 border border-line space-y-3"><div className="label">Log a conversation</div><div className="grid grid-cols-[130px_1fr] gap-3"><DateInput aria-label="Conversation date" value={convoDate} onChange={(e) => setConvoDate(e.target.value)} /><Input aria-label="What you talked about" placeholder="What did you talk about? What did they care about?" value={convo} onChange={(e) => setConvo(e.target.value)} /></div></div>
        {editing && editing.conversations.length > 0 && <div><div className="label mb-1.5">Previous conversations</div><ul className="space-y-1.5 text-sm">{[...editing.conversations].sort((a, b) => b.date.localeCompare(a.date)).map((c, i) => <li key={i} className="flex gap-3"><span className="text-ink-3 text-xs w-20 shrink-0 pt-0.5">{c.date}</span><span className="text-ink-2">{c.note}</span></li>)}</ul></div>}
        <div className="grid grid-cols-2 gap-3"><Field label="Follow up on" hint="Optional specific date"><DateInput value={d.followUpDate} onChange={(e) => set('followUpDate', e.target.value)} /></Field><Field label="Stay in touch every (days)" hint="0 turns reminders off"><Input type="number" min={0} value={d.cadenceDays ?? ''} onChange={(e) => set('cadenceDays', e.target.value === '' ? null : Number(e.target.value))} /></Field></div>
        <Field label="Relationship context" hint="What matters to them. How could you be useful to them?"><Textarea rows={2} value={d.context} onChange={(e) => set('context', e.target.value)} /></Field>
        <Field label="Potential opportunities"><Textarea rows={2} value={d.opportunities} onChange={(e) => set('opportunities', e.target.value)} /></Field>
        <Field label="Notes"><Textarea rows={2} value={d.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}

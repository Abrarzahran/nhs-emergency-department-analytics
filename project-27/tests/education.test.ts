import { describe, expect, it } from 'vitest';
import { moduleResult, programme } from '@/domain/education';
import { evidencedLevel } from '@/domain/skills';
import { DEFAULT_GRADING } from '@/domain/settings';
import type { Assessment, Evidence, Module } from '@/db/types';

const b = { id: 'x', createdAt: '', updatedAt: '' };
const mod = (id: string, credits: number): Module => ({ ...b, id, name: id, credits, status: 'active' });
const asm = (moduleId: string, weight: number, mark: number | null): Assessment => ({ ...b, id: `${moduleId}${weight}${mark}`, moduleId, title: 't', kind: 'coursework', weight, mark, status: mark === null ? 'todo' : 'marked' });
describe('education', () => {
  it('weights marks by assessment weight, not equally', () => {
    const r = moduleResult([asm('a', 70, 80), asm('a', 30, 50)]);
    expect(r.mark).toBeCloseTo(71); expect(r.complete).toBe(true);
  });
  it('flags weights that do not sum to 100', () => { expect(moduleResult([asm('a', 60, 70)]).weightOk).toBe(false); });
  it('weights by credits and computes required average on the remainder', () => {
    const mods = [mod('a', 15), mod('b', 15), mod('d', 60)];
    const p = programme(mods, [asm('a', 100, 75), asm('b', 100, 65)], { ...DEFAULT_GRADING, totalCredits: 90 });
    expect(p.average).toBeCloseTo(70); expect(p.markedCredits).toBe(30);
    expect(p.requiredOnRemaining).toBeCloseTo(70); expect(p.band).toBe('Distinction');
  });
  it('reports unknown with no marks', () => { expect(programme([mod('a', 15)], [asm('a', 100, null)], DEFAULT_GRADING).targetStatus).toBe('unknown'); });
  it('says unreachable when the target needs over 100', () => {
    const p = programme([mod('a', 90)], [asm('a', 100, 30)], DEFAULT_GRADING);
    expect(p.targetStatus).toBe('unreachable');
  });
});
describe('skills evidence', () => {
  const e = (p: Partial<Evidence>): Evidence => ({ ...b, skillId: 's', kind: 'project', title: 't', date: '2026-12-01', independent: false, ...p } as Evidence);
  it('ignores AI summaries entirely', () => { expect(evidencedLevel([e({ kind: 'ai_summary', independent: true })])).toBe(1); });
  it('requires independent evidence for level 5 and teaching for 6', () => {
    expect(evidencedLevel([e({})])).toBe(4);
    expect(evidencedLevel([e({ independent: true })])).toBe(5);
    expect(evidencedLevel([e({ kind: 'taught', independent: true })])).toBe(6);
    expect(evidencedLevel([e({ kind: 'certification' })])).toBe(3);
  });
});

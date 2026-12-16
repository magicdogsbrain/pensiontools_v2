/**
 * "Your review" (7.10.0; spec-7100 §4): one page in every phase on #/plan/<id>/review — the reader (answers/plan/review.js
 * reviewOf), the screen, "Save this review" and the choices (the rule, how often, the window, the saving level), each ONE
 * write of `phases` and the stamp through Phases.phasesPatch. Opening the page writes nothing. Fictional plans only.
 */
import { describe, it, expect } from 'vitest';
import { reviewOf, reviewSavePatch, phaseChoicePatch, reviewBoxesOf, checkReview, ruleOfChoice, onTrackOf, CHOICE_PARTS } from '../../../src/answers/plan/review.js';
import { REVIEW as W } from '../../../src/v7/copy/review.js';
import { whereAmIFor } from '../../../src/services/PlanReading.js';
import { corpus, entryOf, entriesAt, noon } from './_plans.js';

const C = corpus();
const copy = (v) => JSON.parse(JSON.stringify(v));
const AT = '2027-04-06T10:00:00.000Z';
const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };

/** A store with the plans read, the plan write started on fake Firestore; every write kept. */

describe('the reader: the phase, the choices and what each phase reads, with nothing written', () => {
  it('every plan of the corpus at three dates: the phase as the home reads it; every input byte-identical after', () => {
    for (const day of ['2026-10-02', '2027-04-05', '2027-04-06']) {
      const es = entriesAt(day);
      const before = JSON.stringify(es);
      deepFreeze(es);
      for (const e of es) {
        const R = reviewOf(es, e.plan.id, { today: day });
        expect(R.found, e.plan.id).toBe(true);
        expect([null, 'saving', 'moving', 'drawing', 'closed']).toContain(R.phase);
        expect(R.rule.value).toMatch(/^(success:\d{2}|guardrails)$/);
        if (R.phase === 'saving') { expect(R.every).toBe(null); expect(R.moveWindow && R.level).toBeTruthy(); expect(R.save).toBe(null); }
        if (R.phase === 'moving') { expect(R.moveWindow && R.level && R.moving).toBeTruthy(); }
        if (R.phase === 'drawing') { expect(R.moveWindow).toBe(null); expect(R.level).toBe(null); expect(R.living).toBeTruthy(); }
        if (R.phase === 'closed') { expect(R.editable).toBe(false); expect(R.save).toBe(null); }
      }
      expect(JSON.stringify(es)).toBe(before);
    }
  });

  it('Living on it, locked: the boxes start from the last month recorded; the band, the rate against the start and taken against planned', () => {
    const day = '2026-10-02';
    const es = entriesAt(day);
    const id = C['04-buckets-running'].id;
    const R = reviewOf(es, id, { today: day });
    expect(R).toMatchObject({ phase: 'drawing', locked: true, often: 'taxYear', due: { next: 'April 2027', due: false } });
    expect(R.living.start).toMatchObject({ potsFrom: 'record', potsAsOf: 'September 2026', tookFrom: 'record', tookMonths: 6 });
    expect(R.living.band).toMatchObject({ id: 'lower' });
    expect(R.living.guardrail).toMatchObject({ state: 'within' });
    // 7.12.0: the plan's figure for the year is the year's set-up, £2,600 a month × 12, never the document's row
    expect(R.living.taken).toMatchObject({ took: '£15,600', planned: '£' + (2600 * 12).toLocaleString('en-GB'), entered: false });
    expect(R.living.fields.map((f) => f.path)).toEqual(['rv.pension', 'rv.isa', 'rv.other', 'rv.took', 'rv.choice']);
    // what the person types is read: the pots against the band on the figures entered, said as entered
    const typed = { 'rv.pension': '500000', 'rv.took': '20000' };
    const R2 = reviewOf(es, id, { today: day, typed });
    expect(R2.living.entered).toEqual({ pots: true, took: true });
    expect(R2.living.band.id).toBe('below');
    expect(R2.living.taken).toMatchObject({ took: '£20,000', entered: true });
    // what the box holds is the plan's income for the year as "Where you are" adds it (the pension's draws, the State Pension
    // and other income, before tax), against the plan's own income: said as income, never "taken from your pots"
    const w = whereAmIFor(es.find((e) => e.plan.id === id).plan, { now: noon(day) });
    expect(reviewBoxesOf(es.find((e) => e.plan.id === id).plan, { today: day }).took).toBe(w.incomeThisYear.drawn);
    expect(W.living.fields['rv.took'].label).toMatch(/^Your income since 6 April \{year\}, before tax/);
    expect(JSON.stringify(W.living)).not.toMatch(/taken from your pots/);
    // the guardrails rule is offered where the rate against the start reads
    expect(R.rule.options.map((o) => o.value)).toEqual(['success:13', 'success:14', 'success:15', 'success:16', 'success:17', 'success:18', 'guardrails']);
  });

  it('Living on it: a plan stored with a later start says its year 0 and reads nothing against it; an unlocked plan its pots only', () => {
    const day = '2026-10-02';
    const es = entriesAt(day);
    const later = reviewOf(es, C['20-locked-start-after-stop'].id, { today: day });
    expect(later.living.later).toEqual({ year: '2027' });
    expect(later.living.band).toBe(null);
    expect(later.living.guardrail).toBe(null);
    expect(later.living.taken).toBe(null);
    const draft = reviewOf(es, C['02-pnv-draft'].id, { today: day });
    expect(draft).toMatchObject({ phase: 'drawing', locked: false });
    expect(draft.living.fields.map((f) => f.path)).toEqual(['rv.pension', 'rv.isa', 'rv.other']);
    expect(draft.living.start.potsFrom).toBe('plan');
    expect(draft.rule.options.some((o) => o.value === 'guardrails')).toBe(false);
    // drawn: the way to see what a change does, on "Does it last?" — the unlocked review offers it too
  });

  it('Moving: months left, each bucket held against the mix the plan moves to, on course; a plan with no record reads the plan as it stands', () => {
    const day = '2026-10-02';
    const es = entriesAt(day);
    const R = reviewOf(es, C['19-back-to-work-saving'].id, { today: day });
    expect(R.phase).toBe('moving');
    expect(R.moving).toMatchObject({ record: true, runOn: 'held' });
    expect(R.moving.buckets.map((b) => b.bucket)).toEqual(['shares', 'bonds', 'cash']);
    expect(R.moving.onTrack.on).toBe(true);
    expect(R.moveWindow.years).toBe(3);
    const b = reviewOf(entriesAt('2027-04-06'), C['10-couple-b'].id, { today: '2027-04-06' });
    expect(b.phase).toBe('moving');
    expect(b.moving).toMatchObject({ record: false, runOn: 'asPlanned', buckets: null });
  });

  it('on course: within five points of where the move would be by now', () => {
    expect(onTrackOf({ kind: 'buckets', maxDrift: 16 }, { start: 20, monthsLeft: 18, windowMonths: 36 })).toEqual({ on: false, expected: 10 });
    expect(onTrackOf({ kind: 'buckets', maxDrift: 15 }, { start: 20, monthsLeft: 18, windowMonths: 36 })).toEqual({ on: true, expected: 10 });
    expect(onTrackOf({ kind: 'ladder' }, { start: 20, monthsLeft: 18, windowMonths: 36 })).toBe(null);
  });

  it('Saving: the check-in is the review; the window and the saving level are shown, read from what is held until chosen', () => {
    const day = '2026-10-02';
    const R = reviewOf(entriesAt(day), C['05-saver-committed'].id, { today: day });
    expect(R).toMatchObject({ phase: 'saving', every: null, due: { next: 'September 2027' } });
    expect(R.level).toMatchObject({ stored: false, options: ['cautious', 'balanced', 'adventurous'] });
    expect(R.moveWindow).toMatchObject({ years: 3, stored: false, options: Array.from({ length: 16 }, (_, i) => i) });   // 0 to 15 (7.15.0)
  });
});

describe('"Save this review" and the choices: ONE write of `phases` each', () => {
  it('reviewSavePatch: the stored keys after are the keys before, the log and `of`; the entry as entered; refused where it cannot go', () => {
    const day = '2027-04-06';
    const plan = entryOf(copy(C['04-buckets-running']), day).plan;
    const p = reviewSavePatch(plan, { today: day, typed: { 'rv.pension': '600000', 'rv.choice': 'keep' }, at: AT });
    expect(p.ok).toBe(true);
    expect(Object.keys(p.patch)).toEqual(['phases']);
    expect(Object.keys(p.patch.phases).sort()).toEqual(['of', 'review']);
    expect(p.patch.phases.of).toBe(plan.createdAt);
    expect(p.patch.phases.review.log).toHaveLength(1);
    expect(p.entry).toMatchObject({ at: AT, phase: 'drawing', pots: { pension: 600000 }, entered: { pots: true, took: false }, choice: 'keep', reading: null });
    expect(['within', 'above', 'below', null]).toContain(p.entry.guardrail);
    expect(p.entry.documentAt).toBe(plan.planDocument.createdAt || plan.planDocument.lockedAt);
    // a box with a problem
    expect(reviewSavePatch(plan, { today: day, typed: { 'rv.pension': 'lots' }, at: AT })).toMatchObject({ ok: false, problem: 'problems' });
    // a closed plan, the example, a saver (its review is the check-in)
    expect(reviewSavePatch(entryOf(copy(C['18-moved-to-new-plan']), day).plan, { today: day, at: AT })).toMatchObject({ ok: false, problem: 'closed' });
    expect(reviewSavePatch(entryOf(copy(C['05-saver-committed']), day).plan, { today: day, at: AT })).toMatchObject({ ok: false, problem: 'notNow' });
    // Moving: no pots, the drift kept
    const mv = reviewSavePatch(entryOf(copy(C['19-back-to-work-saving']), '2026-10-02').plan, { today: '2026-10-02', at: AT });
    expect(mv.entry).toMatchObject({ phase: 'moving', pots: null, took: null });
    expect(Object.keys(mv.entry.drift).sort()).toEqual(['bonds', 'cash', 'diversifiers', 'shares']);
  });

  it('phaseChoicePatch: each part sets that part alone and a history line; a value it cannot take is refused', () => {
    const day = '2026-10-02';
    const plan = entryOf(copy(C['19-back-to-work-saving']), day).plan;
    for (const [part, value, path] of [['window', 4, (ph) => ph.moving.window.years], ['saving.level', 'cautious', (ph) => ph.saving.strategy.level], ['review.every', 'quarter', (ph) => ph.review.every], ['review.rule', 'success:16', (ph) => ph.review.rule.floor]]) {
      const p = phaseChoicePatch(plan, part, value, { at: AT, today: day });
      expect(p.ok, part).toBe(true);
      expect(path(p.patch.phases)).toBe(part === 'review.rule' ? 0.8 : value);
      expect(p.patch.phases.history).toHaveLength(1);
      expect(p.patch.phases.history[0]).toMatchObject({ at: AT, what: part });
      expect(Object.keys(p.patch.phases).sort()).toEqual(['history', 'of', part === 'window' ? 'moving' : part === 'saving.level' ? 'saving' : 'review'].sort());
    }
    expect(phaseChoicePatch(plan, 'window', 16, { at: AT })).toMatchObject({ ok: false, problem: 'problems' });
    expect(phaseChoicePatch(plan, 'saving.level', 'bold', { at: AT })).toMatchObject({ ok: false });
    expect(phaseChoicePatch(plan, 'review.rule', 'success:12', { at: AT })).toMatchObject({ ok: false });
    expect(phaseChoicePatch(plan, 'moving.agreed', {}, { at: AT })).toMatchObject({ ok: false });
    expect(ruleOfChoice('guardrails')).toMatchObject({ kind: 'guardrails' });
    expect(CHOICE_PARTS).toEqual(['level', 'window', 'saving.level', 'review.every', 'review.rule']);   // 'level': the plan's "How careful?" (lead4.md R5)
  });

});

describe('the boxes', () => {
  it('start from the last month recorded; a figure typed the same as it started is not "entered"', () => {
    const day = '2026-10-02';
    const plan = entryOf(copy(C['04-buckets-running']), day).plan;
    const b = reviewBoxesOf(plan, { today: day });
    expect(b).toMatchObject({ potsFrom: 'record', potsAsOf: '2026-09', tookFrom: 'record', tookMonths: 6, took: 15600 });
    expect(checkReview(plan, { 'rv.pension': String(b.pots.pension) }, { today: day }).entered).toEqual({ pots: false, took: false });
    expect(checkReview(plan, { 'rv.pension': '' }, { today: day }).errors).toEqual({ 'rv.pension': 'required' });
  });
});

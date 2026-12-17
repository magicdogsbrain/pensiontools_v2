/**
 * Every unlocked plan is asked before a Decision month locks it, and "yes" runs the FULL lock (v6 usability audit,
 * decision 3, 17 Oct 2026; research/v7/v6-usability-audit.md §1 problem 5, §2.6, §5 decision 3).
 *
 * Until now the first monthly entry, or its tax-year set-up, locked an unlocked plan without a word (only a saver was
 * asked, 6.20.2) — on the Decision tool's own defaults (£500,000, a £31,200 target, 35 years), with no plan document.
 * Now everyone is asked "This locks the plan. Lock it now?"; "yes" runs the same lock as Stress settings → Lock
 * (settings copied across, document written) BEFORE the month is recorded; "Not now" leaves the month unrecorded.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { deriveStage, decisionLockQuestion, decisionEntryAllowed } from '../src/services/LifeStage.js';
import { askBeforeMonthLocks, decisionLockQuestionHtml, LOCKED_FROM_DECISION } from '../src/ui/decisionLockAsk.js';

const NOW = new Date(2026, 9, 2);   // 2 October 2026
const saver = JSON.parse(readFileSync('tests/fixtures/plans/05-saver-committed.json', 'utf8'));   // 48, retiring at 60
const ladder = JSON.parse(readFileSync('tests/fixtures/plans/20-locked-start-after-stop.json', 'utf8'));   // retired, locked with a later start (stored the old way)
const unlocked = (p) => ({ ...p, decisionTool: { ...p.decisionTool, settings: { ...p.decisionTool.settings, locked: false }, history: [], taxYears: {} } });
const stageOf = (p) => deriveStage(p, NOW);

describe('decisionLockQuestion: who is asked', () => {
  it('a saver with an unlocked plan, before the month they stop, is asked — and told where a saver records their pot', () => {
    const st = stageOf(unlocked(saver));
    expect(st.timingMode).toBe('future');
    expect(st.locked).toBe(false);
    expect(st.beforeStart).toBe(true);
    const q = decisionLockQuestion(st);
    expect(q).not.toBeNull();
    expect(q.title).toBe('This locks the plan. Lock it now?');
    expect(q.okLabel).toBe('Lock the plan and carry on');
    expect(q.cancelLabel).toBe('Not now');
    const words = q.paragraphs.join(' ');
    expect(words).toMatch(/still saving until [A-Z][a-z]+ \d{4}/);
    expect(words).toContain('locks the plan');
    expect(words).toContain('copies your Stress tester settings across to the Decision tool');
    expect(words).toContain('writes the plan document');
    expect(words).toContain('record your pot each month on the Saving tab');
    expect(words).toContain('"Not now" leaves this month unrecorded');
  });
  it('a retired plan that is not locked is asked too (decision 3: everyone), in words that say what the lock does and keeps', () => {
    const q = decisionLockQuestion(stageOf(unlocked(ladder)));
    expect(q).not.toBeNull();
    expect(q.title).toBe('This locks the plan. Lock it now?');
    expect(q.okLabel).toBe('Lock the plan and record this month');
    expect(q.cancelLabel).toBe('Not now');
    const words = q.paragraphs.join(' ');
    expect(words).toContain('or setting up its tax year — locks the plan');
    expect(words).toContain('copies your Stress tester settings across to the Decision tool');
    expect(words).toContain('writes the plan document');
    expect(words).toContain('How often you draw, your records, the mix you have today and the Budget stay changeable');
    expect(words).toContain('"Not now" leaves this month unrecorded');
    expect(words).toContain('Lock plan & create the plan document');
  });
  it('a plan already locked is never asked (savers or retired)', () => {
    expect(decisionLockQuestion(stageOf(saver))).toBeNull();
    expect(decisionLockQuestion(stageOf(ladder))).toBeNull();
  });
  it('a plan past its stop month, or with no age, is asked in the general words', () => {
    const st = stageOf(unlocked(saver));
    expect(decisionLockQuestion({ ...st, beforeStart: false }).okLabel).toBe('Lock the plan and record this month');
    expect(decisionLockQuestion({ ...st, timingMode: 'legacy' }).okLabel).toBe('Lock the plan and record this month');
    expect(decisionLockQuestion(null)).toBeNull();
  });
});

// step F5 (lead4.md D17): a saver whose plan is not locked is not led into Monthly Entry as if drawing
describe('decisionEntryAllowed: an unlocked saver is not led into a month as if drawing', () => {
  it('a month before the stop is refused, with where a saver records their pot; nothing is asked or locked', () => {
    const st = stageOf(unlocked(saver));
    expect(st.locked).toBe(false);
    expect(st.beforeStart).toBe(true);
    const g = decisionEntryAllowed(st, '2026-10');
    expect(g.ok).toBe(false);
    expect(g.reason).toMatch(/^This plan says you are still saving until [A-Z][a-z]+ \d{4}\. Monthly entries open from then\./);
    expect(g.reason).toContain('record your pot on the Saving tab; nothing is locked');
    expect(decisionEntryAllowed(st, st.startMonth).ok).toBe(true);
  });
  it('a retired plan not locked is let through (its month is worked out at once, on Calculate)', () => {
    expect(decisionEntryAllowed(stageOf(unlocked(ladder)), '2026-10').ok).toBe(true);
  });
});

describe('askBeforeMonthLocks: the question, then the full lock', () => {
  const st = stageOf(unlocked(saver));
  const retired = stageOf(unlocked(ladder));
  const asker = (answer) => { const calls = []; return { calls, confirm: async (msg, opts) => { calls.push({ msg, opts }); return answer; } }; };
  const locker = () => { const reasons = []; return { reasons, lock: async (why) => { reasons.push(why); return true; } }; };

  it('a locked plan: carries on without asking, and locks nothing', async () => {
    const a = asker(false), l = locker();
    expect(await askBeforeMonthLocks(stageOf(ladder), { planId: 'p0', confirm: a.confirm, lock: l.lock })).toBe(true);
    expect(a.calls.length).toBe(0);
    expect(l.reasons).toEqual([]);
  });
  it('"Not now": stops, locks nothing, and asks again next time', async () => {
    const a = asker(false), l = locker();
    expect(await askBeforeMonthLocks(st, { planId: 'p1', confirm: a.confirm, lock: l.lock })).toBe(false);
    expect(await askBeforeMonthLocks(st, { planId: 'p1', confirm: a.confirm, lock: l.lock })).toBe(false);
    expect(a.calls.length).toBe(2);
    expect(l.reasons).toEqual([]);
    expect(a.calls[0].opts).toEqual({ okLabel: 'Lock the plan and carry on', cancelLabel: 'Not now' });
    expect(a.calls[0].msg.html).toBe(decisionLockQuestionHtml(decisionLockQuestion(st)));
  });
  it('"yes": the FULL lock runs first (the same route as Stress settings → Lock), then the month carries on; not asked again for that plan', async () => {
    const a = asker(true), l = locker();
    expect(await askBeforeMonthLocks(retired, { planId: 'p2', confirm: a.confirm, lock: l.lock })).toBe(true);
    expect(l.reasons).toEqual([LOCKED_FROM_DECISION]);
    expect(LOCKED_FROM_DECISION).toBe('first monthly entry');
    expect(await askBeforeMonthLocks(retired, { planId: 'p2', confirm: a.confirm, lock: l.lock })).toBe(true);   // Save after Calculate
    expect(a.calls.length).toBe(1);
    expect(l.reasons.length).toBe(1);   // locked once
    expect(await askBeforeMonthLocks(retired, { planId: 'p3', confirm: a.confirm, lock: l.lock })).toBe(true);   // another plan is asked
    expect(a.calls.length).toBe(2);
  });
  it('"yes" but the lock fails: the month does NOT go ahead, and the person is told', async () => {
    const a = asker(true); const said = [];
    const ok = await askBeforeMonthLocks(retired, { planId: 'p4', confirm: a.confirm, lock: async () => { throw new Error('offline'); }, say: (m, t) => said.push([m, t]) });
    expect(ok).toBe(false);
    expect(said.length).toBe(1);
    expect(said[0][0]).toContain('could not be locked, so this month was not recorded');
    expect(said[0][0]).toContain('offline');
    // not remembered as a yes: asked again
    expect(await askBeforeMonthLocks(retired, { planId: 'p4', confirm: a.confirm, lock: async () => { throw new Error('offline'); }, say: () => {} })).toBe(false);
    expect(a.calls.length).toBe(2);
  });
  it('"yes" with no way to lock (no commitPlanLock on the page): never records against an unlocked plan', async () => {
    const a = asker(true);
    expect(await askBeforeMonthLocks(retired, { planId: 'p5', confirm: a.confirm, lock: null })).toBe(false);
  });
  it('the question is plain text in the dialog: a heading and paragraphs, nothing else', () => {
    const html = decisionLockQuestionHtml(decisionLockQuestion(retired));
    expect(html.startsWith('<h3')).toBe(true);
    expect(html).toContain('This locks the plan. Lock it now?');
    expect(html).toContain('&quot;Lock plan &amp; create the plan document&quot;');
    expect(html).not.toMatch(/<script|data-on-/);
  });
});

describe('index.html: the Decision tool asks before the month that would lock, and the lock is the full one', () => {
  const html = readFileSync('index.html', 'utf8');
  const fn = (name) => html.slice(html.indexOf('window.' + name + ' = async function'), html.indexOf('window.' + name + ' = async function') + 6000);
  // retaken in step F5 (lead4.md D17): Calculate is a read and never asks about locking before a figure exists. The question
  // comes before the writes that lock: the tax-year set-up's Confirm (the wizard's beforeSave) and Save.
  it('Calculate never asks about locking; the tax-year set-up asks on its Confirm, before it writes', () => {
    const f = fn('handleDecisionSubmit');
    const body = f.slice(0, f.indexOf('window.saveCurrentDecision'));
    expect(body.indexOf('decisionEntryAllowed(stage, dateStr)')).toBeGreaterThan(0);
    expect(body.indexOf('beforeSave: async () => askBeforeMonthLocks(')).toBeGreaterThan(body.indexOf('initTaxYearWizard(wizardContainer'));
    expect(body.replace(/beforeSave: async \(\) => askBeforeMonthLocks\(/, '')).not.toContain('askBeforeMonthLocks(');
    const wiz = readFileSync('src/ui/components/TaxYearSetupWizard.js', 'utf8');
    const fin = wiz.slice(wiz.indexOf('async function finishWizard'));
    expect(fin.indexOf('beforeSaveHook()')).toBeGreaterThan(0);
    expect(fin.indexOf('beforeSaveHook()')).toBeLessThan(fin.indexOf('await saveTaxYearConfig('));
  });
  it('Save asks before anything is written', () => {
    const f = fn('saveCurrentDecision');
    const ask = f.indexOf('askBeforeMonthLocks(');
    expect(ask).toBeGreaterThan(0);
    // the writes moved into src/ui/monthFillEntry.js (3 Nov 2026): the shell's one call to it is the write, and every record it makes goes through saveDecision
    // (one-entry round) handed through src/ui/monthPasteUi.js save, which adds a pasted list to the record
    expect(f.indexOf('await monthPaste.save(currentDecision, (d) => monthEntry.save(d))')).toBeGreaterThan(0);
    expect(ask).toBeLessThan(f.indexOf('await monthPaste.save('));
  });
  // retaken in step F5 (lead4.md D18): the full lock is the simple view's one write path (src/ui/lockWrite.js over
  // answers/plan/lock.js lockPatch): the seed, the flags, the plan of record, the document and the journey in ONE write
  it('commitPlanLock is the one full lock: lockPatch in one write, the document from the plan\'s own run, then the repaint', () => {
    const f = fn('commitPlanLock');
    expect(f.indexOf('lockWrite({')).toBeGreaterThan(0);
    expect(f.indexOf('documentRunNow(')).toBeLessThan(f.indexOf('lockWrite({'));
    expect(f).toContain("repaintPlan('lock')");
    expect(f.indexOf('lockWrite({')).toBeLessThan(f.indexOf("repaintPlan('lock')"));
    for (const w of ['seedDecisionFromStress(', 'lockPlanIfNeeded(', 'buildPlanDocumentNow(', 'saveDecisionSettings(', 'saveActivePlanDocument(']) expect(f.slice(0, f.indexOf('installLockFromStress')), w).not.toContain(w);
  });
  // retaken in 7.12.0: the button's handler moved to src/ui/lockFromStressUi.js (it reads the lock's fit before it locks)
  // retaken in step F5 (lead4.md R3, D18): the button no longer runs the whole Settings save (a second write the simple view's
  // lock never makes); it sends only a change still waiting to go, then takes the same route (tests/reading/lockStampF5.test.js)
  it('the Stress settings button sends what is waiting to go, then takes the same route', () => {
    const f = readFileSync('src/ui/lockFromStressUi.js', 'utf8');
    expect(f).not.toContain('saveStressSettingsUI(');
    expect(f.indexOf('await d.settle()')).toBeGreaterThan(0);
    expect(f.indexOf('await d.settle()')).toBeLessThan(f.indexOf("d.commitPlanLock('locked from Stress settings'"));
    expect(f).toContain('lockFromStressQuestion()');
    expect(html).toContain('installLockFromStress(window, {');
  });
  it('the plan chip says the plan asks first, not that it locks itself', () => {
    expect(html).not.toContain('It locks itself when you record');
    expect(html).not.toContain('The plan locks itself again the moment a new entry is recorded');
    expect(html).toContain('You are asked before the first monthly entry or tax-year set-up locks it');
  });
});

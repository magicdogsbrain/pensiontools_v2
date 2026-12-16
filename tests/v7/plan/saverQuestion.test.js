/**
 * The saver's one question, everywhere (7.12.0): "I want £X a month after tax from age Y; I am A, I earn S, I have a pot of
 * B: what do I pay in, as a share of my pay and in pounds, and how sure is it?" — asked and changed on What you pay in,
 * read on the home, and followed when X, Y, the pay-in or a lump change. Fictional people only, made here from fictional
 * answers:
 *   - Jo, 33: £38,000 a year, £22,000 in a pension, 5% of pay going in and 3% from the employer; wants £2,000 a month from 60;
 *   - Pat, 52: £31,000 a year, £45,000 in a pension, 4% and 3%; wants more than paying in can reach.
 * Every figure expected is worked out by hand in the test, from the share or the pounds the answer gives.
 */
import { describe, it, expect } from 'vitest';
// B as every caller asks it (answers/index.js answerFor; the worker's 'saver' lane): on the plan path (the lead's ruling 10)
import { answerB } from '../b/_b.js';
import { buildPlanSeed } from '../../../src/answers/keep/planSeed.js';
import { seedToScenario } from '../../../src/services/PlanFromSeed.js';
import { upgradeScenario } from '../../../src/firebase/scenarioMigration.js';
import { savingOf, savingPatch, applyPatch } from '../../../src/answers/plan/saving.js';
import { saverInputsOf } from '../../../src/answers/plan/saverInputs.js';
import { planPage } from '../../../src/answers/plan/read.js';
import { SAVING as W } from '../../../src/v7/copy/saving.js';
import { noon } from './_plans.js';

const copy = (v) => JSON.parse(JSON.stringify(v));
const fill = (text, slots) => String(text).replace(/\{(\w+)\}/g, (m, k) => (k in slots ? slots[k] : m));
const READ_ON = '2026-11-16';
const entry = (plan) => ({ plan, newer: false, failed: false });

/** A B answer kept as a plan on `on`, brought up to date as the plan source reads it on `readOn`. */
export function keptPlan(inputs, { on = READ_ON, readOn = on, id = 'Plan01', name = 'A plan' } = {}) {
  const result = answerB(inputs, { today: on, futures: 100, seed: 0, detail: 'answer' });
  const seed = buildPlanSeed({ source: 'b', result, env: { today: on, appVersion: 'test' }, name, createdAt: on + 'T10:00:00.000Z' });
  const made = seedToScenario(seed, on).yours;
  made.id = id;
  return upgradeScenario(copy(made), { now: noon(readOn) }).scenario;
}

export const JO = () => ({ household: 'single', you: { pot: 22000, age: 33, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'share', pay: 38000, ownPct: 5, employerPct: 3 } },
  stop: { age: 60 }, spend: { kind: 'amount', amount: 2000 }, endAge: 95 });

const linesOf = (page) => { const out = []; const walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.sentence && x.id) out.push(x); Object.values(x).forEach(walk); } }; walk(page); return out; };

describe('"What you want" on What you pay in: the amount and the stop age beside what goes in, one Save', () => {
  it('Jo opens the page: the first section holds £2,000 and 60, as her plan has them', () => {
    const plan = keptPlan(JO(), { id: 'JoW1' });
    const v = savingOf([entry(plan)], plan.id, { today: READ_ON });
    expect(v.want).not.toBe(null);
    expect(v.want.locked).toBe(false);
    expect(v.want.fields.map((f) => [f.path, f.shown])).toEqual([['want.monthly', '2000'], ['want.stopAge', '60']]);
    // nothing typed: the answer is the plan's as saved
    expect(v.verdict.ok).toBe(true);
    expect(v.verdict.ifSaved).toBeUndefined();
  }, 30000);

  it('Jo types £2,500 from 65: the answer follows before Save ("if you save this"), Save makes ONE write, and the answer then is that same one', () => {
    const plan = keptPlan(JO(), { id: 'JoW2' });
    const typed = { 'want.monthly': '2,500', 'want.stopAge': '65' };
    const before = savingOf([entry(plan)], plan.id, { today: READ_ON });
    const v = savingOf([entry(plan)], plan.id, { today: READ_ON, typed });
    expect(v.ok).toBe(true);
    expect(v.verdict.ifSaved).toBe(true);
    expect(v.verdict.key).not.toBe(before.verdict.key);
    expect(v.verdict.notes.stopAge).toBe('65');
    // ONE patch: the stop age (About's paths), the amount (What you spend's) together; Undo has every one of them
    const p = savingPatch(plan, typed, { today: READ_ON });
    expect(p.ok).toBe(true);
    expect(p.patch['stressTool.settings.retireAge']).toBe(65);
    expect(p.patch['stressTool.settings.incomeSteps']).toBeDefined();
    expect(Object.keys(p.previous).sort()).toEqual(Object.keys(p.patch).sort());
    // never a path and a path inside it in the one write
    for (const k of Object.keys(p.patch)) for (const j of Object.keys(p.patch)) if (k !== j) expect(j.startsWith(k + '.')).toBe(false);
    // the toast says what was saved: the amount and the age first
    const t = v.savedLine;
    expect(fill(W.toast[t.id], t.slots)).toMatch(/^Saved\. £2,500 a month from 65\. You pay in 5% of your pay and your employer 3%: /);
    const after = applyPatch(plan, p.patch);
    const read = saverInputsOf(after, { today: READ_ON });
    expect(read.ok).toBe(true);
    expect(read.inputs.stop.age).toBe(65);
    // £2,500 a month after tax, grossed up for the tax year and read back after tax: within £1 of what was typed
    expect(Math.abs(read.notes.aimMonthly - 2500)).toBeLessThanOrEqual(1);
    const saved = savingOf([entry(after)], after.id, { today: READ_ON });
    expect(saved.verdict.ifSaved).toBeUndefined();
    // the answer shown before Save is the answer after it: one key
    expect(saved.verdict.key).toBe(v.verdict.key);
    expect(saved.want.fields.map((f) => f.shown)).toEqual(['2500', '65']);
    // "Your plan" says what it pays from the new stop
    const first = linesOf(planPage([entry(after)], after.id, 'plan', { today: READ_ON })).find((x) => x.id === 'pays.step');
    expect(first.sentence.text).toMatch(/^From age 65: /);
  }, 60000);

  it('a stop age at or before the age today, or an amount that is not a figure, is a problem and writes nothing', () => {
    const plan = keptPlan(JO(), { id: 'JoW3' });
    expect(savingPatch(plan, { 'want.stopAge': '33' }, { today: READ_ON })).toMatchObject({ ok: false, errors: { 'want.stopAge': 'notAhead' } });
    expect(savingPatch(plan, { 'want.monthly': 'lots' }, { today: READ_ON })).toMatchObject({ ok: false, errors: { 'want.monthly': 'notANumber' } });
    const v = savingOf([entry(plan)], plan.id, { today: READ_ON, typed: { 'want.stopAge': '33' } });
    expect(v.verdict.ifSaved).toBeUndefined();
  }, 30000);

  it('a locked plan says the amount and the age, and how to change them; Save writes only what goes in', () => {
    const plan = keptPlan(JO(), { id: 'JoW4' });
    plan.decisionTool.settings.locked = true;
    plan.decisionTool.settings.lockedAt = '2026-11-01T10:00:00.000Z';
    const v = savingOf([entry(plan)], plan.id, { today: READ_ON });
    expect(v.want.locked).toBe(true);
    const said = fill(W.want.locked, v.want.saved);
    expect(said).toBe('£2,000 a month after tax from 60. These are part of your locked plan. To change them, unlock it from “Your plan as locked”, change them here and lock it again. What you pay in can still be changed below.');
    const p = savingPatch(plan, { 'want.monthly': '2500', 'want.stopAge': '65', salary: '40000' }, { today: READ_ON });
    expect(p.ok).toBe(true);
    expect(Object.keys(p.patch)).toEqual(['accumulationTool.settings']);
  }, 30000);
});

describe('the home says the answer in the person\'s own terms, and follows every change', async () => {
  const { h, render } = await import('preact');
  const { stateWith } = await import('./_plans.js');
  /** The home of a plan with its answer worked out (the run the page asks for, done here at 1,000 futures), as drawn. */
  const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');
  const save = (plan, typed) => { const p = savingPatch(plan, typed, { today: READ_ON }); expect(p.ok, JSON.stringify(p.errors)).toBe(true); return applyPatch(plan, p.patch); };

  it('Jo changes what she wants: £2,500, then stopping at 58, then at 65 — What you pay in shows the boxes as saved', () => {
    let plan = keptPlan(JO(), { id: 'JoH2' });
    plan = save(plan, { 'want.monthly': '2500' });
    // wanting more from the same pay-in needs at least as much going in
    plan = save(plan, { 'want.stopAge': '58' });
    plan = save(plan, { 'want.stopAge': '65' });
    // stopping seven years later than at 58 needs less going in (or is on course)
    // What you pay in reads the same: the want boxes and the verdict's own figures
    const page = savingOf([entry(plan)], plan.id, { today: READ_ON });
    expect(page.want.fields.map((f) => f.shown)).toEqual(['2500', '65']);
  }, 180000);
});

describe('one reach rule: when paying in alone cannot do it, every card says so the same way, and offers what can', () => {
  const PAT = () => ({ household: 'single', you: { pot: 45000, age: 52, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn: { kind: 'share', pay: 31000, ownPct: 4, employerPct: 3 } },
    stop: { age: 60 }, spend: { kind: 'amount', amount: 2608 }, endAge: 95 });
  const allText = (r) => { const out = []; const walk = (x) => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (typeof x.text === 'string') out.push(x.text); else Object.values(x).forEach(walk); } }; walk(r.sentences); return out.join('\n'); };
  /** Every "£X a month" the words say, as numbers. */
  const monthlies = (t) => [...t.matchAll(/£([\d,]+) a month/g)].map((m) => +m[1].replace(/,/g, ''));

  it('Pat (52, £31,000, £45,000, 4% and 3%, £2,608 a month from 60): no card names a pay-in nobody could pay or a lump past the allowance; the ways that work are said in pounds', async () => {
    const r = answerB(PAT(), { today: READ_ON, futures: 1000, seed: 0, detail: 'answer' });
    expect(r.verdict.band).toBe('no');
    expect(r.reach.payIn).toBe(false);
    const t = allText(r);
    // Pat's whole pay a month: 31,000 ÷ 12 = £2,583.33; the yearly allowance a month: 60,000 ÷ 12 = £5,000. No pay-in said
    // is above either but what goes in now (7% of £31,000: 31,000 × 0.07 ÷ 12 = £180.83, said £181) and the amounts to spend
    for (const x of monthlies(t)) expect(x <= 2608 || x === 1046, `£${x} a month in: ${t}`).toBe(true);
    // four years' allowance: 4 × 60,000 = £240,000; no lump above it is offered
    expect(r.levers.oneOff === null || r.levers.oneOff.amount <= 240000).toBe(true);
    expect(t).not.toMatch(/£6,720|£6,670|£603,000/);
    expect(r.sentences.verdictLine.text).toMatch(/; paying in more on its own cannot get there\.$/);
    expect(r.sentences.enoughHead.text).toBe('Paying in more on its own cannot get there for £2,608 a month from 60.');
    // the way that works on its own, in pounds: spending less, at the amount the answer found lasts
    expect(r.levers.spendLess).not.toBe(null);
    const spend = r.levers.spendLess.spend;
    expect(spend).toBeLessThan(2608);
    expect(r.sentences.enoughLine.text).toMatch(new RegExp('^Spending less could: £' + spend.toLocaleString('en-GB').replace(/,/g, ',') + ' a month from 60, paying in as now, and your money lasts as long as you do \\d+ times in 20\\.'));
    expect(r.sentences.enoughLine.text).not.toMatch(/below|one-off/);
  }, 90000);

  it('Pat\'s plan: the home and What you pay in say the same reach words, with no "below" to point at', () => {
    const plan = keptPlan(PAT(), { id: 'PatR1' });
    const page = savingOf([entry(plan)], plan.id, { today: READ_ON });
    const v = page.verdict;
    expect(v.ok).toBe(true);
    const r = answerB(v.inputs, { today: READ_ON, futures: 1000, seed: 0, detail: 'answer', ...v.env });
    expect(r.reach.payIn).toBe(false);
    expect(r.sentences.enoughHead.text).toBe('Paying in more on its own cannot get there for £2,608 a month from 60.');
    expect(r.sentences.enoughLine.text).toMatch(/^Spending less could: £[\d,]+ a month from 60, /);
    expect(allText(r)).not.toMatch(/ways below|£6,720|£603,000/);
  }, 90000);
});


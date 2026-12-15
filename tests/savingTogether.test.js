/**
 * Saving together (7.24.0): the Household tab's section for two linked plans while one or both still save.
 *   - the section's reading (answers/plan/savingTogether.js): shown for two linked plans while one still saves, hidden when
 *     both draw, nothing with no partner; the years table's ages are the household's own year-by-year ages;
 *   - the runs (answers/plan/savingTogetherRun.js): together is the Household tab's own household figure (householdLastsOf);
 *     each alone is the plan's own Saving tab answer (question B on its figures) or its own "Does it last?"; every change
 *     that adds money or spends less never lowers how sure; what would be enough is the least that reaches the level;
 *     nothing is written, the same press gives the same figures;
 *   - one flat future worked by hand: two savers last together exactly when their money added up does;
 *   - every handler the section draws is one the page's grammar reads, and the words keep the site's rules.
 * The households are made up (Alex, Sam, Jo, Pat, Kim, Lee; round figures).
 */
import { describe, it, expect } from 'vitest';
import { answerB as answerOnEnv } from '../src/answers/b/answer.js';
import { answerD as answerDOnEnv } from '../src/answers/d/answer.js';
import * as planPath from '../src/answers/keep/planPath.js';
import { keptPlansOf } from '../src/answers/keep/keptPlan.js';
import { savingTogetherOf, yearsOf, personOf } from '../src/answers/plan/savingTogether.js';
import { savingTogetherJob, payInCaseOf, togetherWithPayIn } from '../src/answers/plan/savingTogetherRun.js';
import { householdLastsOf } from '../src/answers/plan/householdRun.js';
import { saverVerdictOf } from '../src/answers/plan/saving.js';
import { lastsOf } from '../src/answers/plan/lastsRun.js';
import { SAVER_RUN } from '../src/reading/runs.js';
import { householdIncomeTimeline } from '../src/services/HouseholdService.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { sectionHtml, figuresHtml, changesHtml, enoughHtml, savingTabLineHtml, aloneLineWords, basisWords, assumesWords } from '../src/ui/savingTogetherView.js';
import { installSavingTogether } from '../src/ui/savingTogetherUi.js';
import { handlersOf } from './helpers/handlers.js';
import { JSDOM } from 'jsdom';

const TODAY = '2026-12-14';
const NOW = new Date(2026, 11, 14, 12, 0, 0);
const ENV = { today: TODAY, futures: 40, seed: 0, trace: false, detail: 'answer', planPath };
const answerB = (inputs, env) => answerOnEnv(inputs, { ...env, planPath });
const deps = { answerB, planPath };
const saver = (id, name, { age, pot, payIn, stop, spend, savings = 0, sp = { kind: 'full' } }) => {
  const p = keptPlansOf('b', answerOnEnv({ household: 'single', endAge: 95, savings, you: { age, pot, payIn: { kind: 'total', total: payIn }, statePension: sp, finalSalary: { has: false } }, stop: { kind: 'age', age: stop }, spend: { kind: 'amount', amount: spend } }, ENV), ENV).yours;
  return { ...p, id, name, planDetails: { ...(p.planDetails || {}), name } };
};
const drawer = (id, name, { age, pot, spend, savings = 0 }) => {
  const p = keptPlansOf('d', answerDOnEnv({ household: 'single', endAge: 95, savings, you: { age, pot, taxFreeTaken: 'no', statePension: { kind: 'full' } }, spend: { kind: 'amount', amount: spend } }, ENV), ENV).yours;
  return { ...p, id, name, planDetails: { ...(p.planDetails || {}), name } };
};
const link = (a, b) => [{ ...a, household: { ...(a.household || {}), partnerScenarioId: b.id } }, b];
const entries = (...plans) => plans.map((plan) => ({ plan }));
const job = (a, b, kind) => savingTogetherJob({ plan: a, partner: b, plans: [a, b], today: TODAY, kind }, deps);
const lock = (p) => ({ ...p, decisionTool: { ...(p.decisionTool || {}), settings: { ...((p.decisionTool || {}).settings || {}), locked: true } } });

// two savers stopping in the same tax year; two five years apart; one saving and one drawing; two drawing
const [ALEX, SAM] = link(saver('tgAlex', 'Alex', { age: 55, pot: 180000, payIn: 600, stop: 62, spend: 1500 }), saver('tgSam', 'Sam', { age: 54, pot: 120000, payIn: 400, stop: 61, spend: 1100 }));
const [PAT, KIM] = link(saver('tgPat', 'Pat', { age: 52, pot: 150000, payIn: 700, stop: 60, spend: 1400 }), saver('tgKim', 'Kim', { age: 47, pot: 90000, payIn: 500, stop: 60, spend: 1000 }));
const [JO, LEE] = link(saver('tgJo', 'Jo', { age: 58, pot: 160000, payIn: 500, stop: 63, spend: 1300 }), drawer('tgLee', 'Lee', { age: 63, pot: 220000, savings: 15000, spend: 1400 }));
const [DRAW1, DRAW2] = link(drawer('tgD1', 'Kim', { age: 66, pot: 250000, spend: 1500 }), drawer('tgD2', 'Lee', { age: 64, pot: 200000, spend: 1200 }));

describe('the section\'s reading: shown while one of two linked plans still saves', () => {
  it('two savers: shown from either plan, the partner found, both saving, the first to stop said', () => {
    const v = savingTogetherOf(entries(ALEX, SAM), 'tgAlex', { today: TODAY });
    expect(v.show).toBe(true);
    expect(v.partnerId).toBe('tgSam');
    expect(v.people.a.saving && v.people.b.saving).toBe(true);
    expect(savingTogetherOf(entries(ALEX, SAM), 'tgSam', { today: TODAY }).partnerId).toBe('tgAlex');
    // Alex stops at 62, Sam at 61 a year younger: the same tax year
    expect(v.firstStop).toBe('same');
    expect(savingTogetherOf(entries(PAT, KIM), 'tgPat', { today: TODAY }).firstStop).toBe('a');
  });
  it('one saving, one drawing: shown; both drawing: hidden; no partner: nothing', () => {
    const v = savingTogetherOf(entries(JO, LEE), 'tgJo', { today: TODAY });
    expect(v.show).toBe(true);
    expect(v.people.b.saving).toBe(false);
    expect(v.firstStop).toBe('b');
    expect(savingTogetherOf(entries(DRAW1, DRAW2), 'tgD1', { today: TODAY })).toMatchObject({ show: false, why: 'bothDrawing' });
    const alone = { ...ALEX, household: {} };
    expect(savingTogetherOf(entries(alone), 'tgAlex', { today: TODAY })).toBe(null);
  });
  it('the years: from this tax year, each stop, each pension opening and State Pension, each plan\'s last year, both ages as the household counts them', () => {
    const v = savingTogetherOf(entries(PAT, KIM), 'tgPat', { today: TODAY });
    expect(v.years[0].now).toBe(true);
    const kinds = new Set(v.years.flatMap((y) => y.events.map((e) => e.who + '.' + e.kind)));
    for (const k of ['a.stop', 'b.stop', 'a.statePension', 'b.statePension', 'a.end', 'b.end']) expect(kinds.has(k), k).toBe(true);
    // every year in order, every age the household's own year-by-year table's (HouseholdService.householdIncomeTimeline)
    const Y = v.years.map((y) => y.Y);
    expect([...Y].sort((a, b) => a - b)).toEqual(Y);
    const sA = effectiveStressSettings(PAT, { now: NOW }), sB = effectiveStressSettings(KIM, { now: NOW });
    const byYear = new Map(householdIncomeTimeline(sA, sB, null, NOW).map((r) => [r.taxYear, r]));
    let compared = 0;
    for (const y of v.years) {
      const r = byYear.get(y.Y);
      if (!r) continue;
      expect(y.ages.a, String(y.Y)).toBe(r.ageA);
      expect(y.ages.b, String(y.Y)).toBe(r.ageB);
      compared++;
    }
    expect(compared).toBeGreaterThan(5);
    // an event's age is that person's age in its year
    for (const y of v.years) for (const e of y.events) expect(e.age, y.label + ' ' + e.kind).toBe(y.ages[e.who]);
    expect(yearsOf({ plan: PAT, ...personOf(PAT, NOW) }, { plan: KIM, ...personOf(KIM, NOW) }, NOW)).toEqual(v.years);
  });
});

describe('the figures: each alone is its own tab\'s, together is the Household tab\'s', () => {
  const res = job(ALEX, SAM, 'figures');
  it('together is the household figure the Household tab states (householdLastsOf, no amount kept for the two)', () => {
    const h = householdLastsOf(ALEX, SAM, { today: TODAY });
    expect(res.together).toMatchObject({ lasted: h.lasted, n: h.n, verdict: h.verdict, floorAge: h.floorAge, worstAge: h.worstAge, planToAge: h.planToAge, level: h.level });
    expect(res.together.weighted).toBeCloseTo(h.weighted, 12);
    expect(res.together.left).toEqual(h.left);
    // read from either plan, the same
    expect(job(SAM, ALEX, 'figures').together.lasted).toBe(h.lasted);
  });
  it('each saver alone is the Saving tab\'s answer: question B on the plan\'s figures, at the planner\'s run', () => {
    for (const [plan, k] of [[ALEX, 'a'], [SAM, 'b']]) {
      const v = saverVerdictOf(entries(ALEX, SAM), plan.id, { today: TODAY });
      const b = answerB(v.inputs, { today: TODAY, ...SAVER_RUN, ...(v.env || {}) });
      expect(res.alone[k].chance).toBe(b.chance.weighted);
      expect(res.alone[k].onCourse).toBe(!!b.onCourse);
      expect(res.alone[k].payInNeeded).toBe(b.levels[v.inputs.confidence].payIn);
      expect(res.alone[k].level).toBe(v.inputs.confidence);
    }
  });
  it('someone drawing alone is their own "Does it last?"', () => {
    const r = job(JO, LEE, 'figures');
    const { a } = lastsOf(LEE, { today: TODAY, futures: 1000 });
    expect(r.alone.b.kind).toBe('drawing');
    expect(r.alone.b.chance).toBe(typeof a.weighted === 'number' ? a.weighted : a.fixedAge);
    expect(r.together.reason).toBeUndefined();
  });
  it('no partner: nothing is run, and the household of one is the plan\'s own figure', () => {
    expect(savingTogetherJob({ plan: ALEX, partner: null, today: TODAY }, deps)).toMatchObject({ ok: false, why: 'noPartner' });
    const one = planPath.householdReadingOf({ ...ALEX, household: {} }, null, { today: TODAY, futures: 40 });
    const two = planPath.householdReadingOf({ ...ALEX, household: {} }, null, { today: TODAY, futures: 40 });
    expect(one.joint).toBe(false);
    expect(one).toEqual(two);
  });
});

describe('what would change it, and what would be enough', () => {
  const ch = job(PAT, KIM, 'changes');
  it('only the rows that apply, and none that adds money or spends less lowers how sure', () => {
    expect(ch.ok).toBe(true);
    expect(ch.rows.map((r) => r.id + (r.who ? '.' + r.who : ''))).toEqual(['stopLater.a', 'stopLater.b', 'payMore.a', 'payMore.b', 'spendLess']);
    for (const r of ch.rows) { expect(r.failed, r.id).toBeUndefined(); expect(r.chance, r.id + r.who).toBeGreaterThanOrEqual(ch.base.chance - 1e-12); }
    // the as-is row is the figures' together
    expect(ch.base.lasted).toBe(job(PAT, KIM, 'figures').together.lasted);
    // someone drawing has no stop and no pay-in row
    expect(job(JO, LEE, 'changes').rows.map((r) => r.id + (r.who ? '.' + r.who : ''))).toEqual(['stopLater.a', 'payMore.a', 'spendLess']);
  });
  it('the same press twice gives the same figures', () => {
    expect(job(PAT, KIM, 'changes')).toEqual(ch);
  });
  it('£0 more is the plans as they are; more going in never lowers how sure', () => {
    const pc = payInCaseOf(PAT, KIM, TODAY, deps);
    expect(togetherWithPayIn(pc, [0, 0]).lasted).toBe(ch.base.lasted);
    let last = -1;
    for (const x of [0, 100, 300, 1000]) { const r = togetherWithPayIn(pc, [x, x]); expect(r.chance).toBeGreaterThanOrEqual(last - 1e-12); last = r.chance; }
  });
  it('a household short of its level: the least more a month (shared as paid in now) reaches it, £10 less does not; the first to stop has an earliest stop at the level', () => {
    // Alex and Jo, both saving, spending well beyond their pots
    const [A, J] = link(saver('tgLgAlex', 'Alex', { age: 54, pot: 900000, payIn: 2500, stop: 60, spend: 4500, savings: 150000 }), saver('tgLgJo', 'Jo', { age: 52, pot: 600000, payIn: 2000, stop: 60, spend: 3000 }));
    const e = job(A, J, 'enough');
    expect(e.ok).toBe(true);
    expect(e.base.verdict).not.toBe('yes');
    const pc = payInCaseOf(A, J, TODAY, deps);
    const paid = pc.sls.map((sl) => sl.core.totalMonthly);
    const all = paid[0] + paid[1];
    expect(e.payIn.extra % 10).toBe(0);
    expect(togetherWithPayIn(pc, paid.map((v) => (e.payIn.extra * v) / all)).verdict).toBe('yes');
    expect(togetherWithPayIn(pc, paid.map((v) => ((e.payIn.extra - 10) * v) / all)).verdict).not.toBe('yes');
    expect(e.payIn.parts.map((x) => x.who)).toEqual(['a', 'b']);
    // Jo is the first to stop (60 two years younger is two tax years later for Alex): the earliest stop is later than planned
    expect(e.stops.length).toBe(1);
    const s = e.stops[0];
    expect(s.earliest).toBeGreaterThan(s.stopAge);
    expect(s.verdict).toBe('yes');
  });
  it('a ladder or a floor: together is not worked out, each alone is', () => {
    const ladder = { ...LEE, stressTool: { ...LEE.stressTool, settings: { ...LEE.stressTool.settings, strategyId: 'floor-and-flex' } } };
    const r = job(JO, ladder, 'figures');
    expect(r.together.reason).toBe('notPotsAndValves');
    expect(r.alone.a.kind).toBe('saver');
    expect(job(JO, ladder, 'changes')).toMatchObject({ ok: false, reason: 'notPotsAndValves' });
    const view = savingTogetherOf(entries(JO, ladder), 'tgJo', { today: TODAY });
    const html = figuresHtml(view, r);
    expect(html).toContain('Floor &amp; Flex');
    expect(sectionHtml(view, {})).not.toContain('workSavingTogetherChanges');
  });
});

describe('nothing is written: both stored plans are byte for byte the same after every press', () => {
  for (const [name, a, b] of [['open plans', PAT, KIM], ['a locked plan', lock(PAT), KIM], ['one drawing, locked', lock(JO), lock(LEE)]]) {
    it(name, () => {
      const before = [JSON.stringify(a), JSON.stringify(b)];
      for (const kind of ['figures', 'changes', 'enough']) {
        job(a, b, kind);
        expect([JSON.stringify(a), JSON.stringify(b)], kind).toEqual(before);
      }
    });
  }
});

describe('one flat future worked by hand: two savers last together exactly when the sum does', () => {
  // The flat world: shares and prices flat (no return, no inflation), every pot held as cash (which earns nothing when prices
  // are flat), no charge, no State Pension, and £500 a month each — £12,000 a year for the two, under one personal
  // allowance even when one pot pays both, so no tax. Every pound at the stop pays a pound of spending.
  // By hand: Alex and Sam, both 60, both stop at 62, spend £6,000 a year each to 95. One plan lasts to 95 when its money at
  // the stop covers its own years of spending: call that T (the run finds it below, to £10). The two together spend £12,000
  // a year over the same years, so they last when their money added up covers 2T, wherever it sits: £60,000 with Alex and
  // 2T − £60,000 with Sam lasts (Alex's money runs out at 72; Sam's then pays Alex's part), and £10 less with Sam does not.
  // And when the money falls short it runs out at the same age wherever it sits: £60,000 + £140,000 runs out when two plans
  // of £100,000 each do, though £60,000 alone runs out years earlier.
  const flat = () => ({ equity: {}, inflation: {} });
  const opts = { today: TODAY, futures: 1, weighted: false, futureReturns: flat };
  const person = (id, name, pot) => {
    const p = saver(id, name, { age: 60, pot, payIn: 0, stop: 62, spend: 500, sp: { kind: 'none' } });
    return { ...p, stressTool: { ...p.stressTool, settings: { ...p.stressTool.settings, chargesPct: 0, equityMin: 0, bondMin: 0, cashTarget: 5000000 } } };
  };
  const lasts = (a, b) => planPath.householdReadingOf(a, b, opts).lasted === 1;
  it('the threshold, by halves to £10, for one plan; the two together at twice it', () => {
    let lo = 100000, hi = 400000;
    expect(lasts(person('fA', 'Alex', hi), null)).toBe(true);
    expect(lasts(person('fA', 'Alex', lo), null)).toBe(false);
    while (hi - lo > 10) { const m = Math.round((lo + hi) / 2); if (lasts(person('fA', 'Alex', m), null)) hi = m; else lo = m; }
    const T = hi;
    // T is about 33 years × £6,000 (the months from the first draw to the plan-to month)
    expect(T).toBeGreaterThan(30 * 6000);
    expect(T).toBeLessThan(34 * 6000);
    expect(lasts(person('fA', 'Alex', 60000), person('fS', 'Sam', 2 * T - 60000 + 10))).toBe(true);
    expect(lasts(person('fA', 'Alex', 60000), person('fS', 'Sam', 2 * T - 60000 - 20))).toBe(false);
    expect(lasts(person('fA', 'Alex', 60000), null)).toBe(false);
  });
  it('£60,000 and £140,000 run out together at the age two plans of £100,000 each do', () => {
    const uneven = planPath.householdReadingOf(person('fA', 'Alex', 60000), person('fS', 'Sam', 140000), opts);
    const even = planPath.householdReadingOf(person('fA', 'Alex', 100000), person('fS', 'Sam', 100000), opts);
    const alone = planPath.householdReadingOf(person('fA', 'Alex', 60000), null, opts);
    expect(uneven.floorAge).toBe(even.floorAge);
    expect(alone.floorAge).toBeLessThan(uneven.floorAge);
  });
});

describe('the page: handlers the grammar reads, words that keep the rules', () => {
  const view = savingTogetherOf(entries(ALEX, SAM), 'tgAlex', { today: TODAY });
  const fig = job(ALEX, SAM, 'figures');
  const html = sectionHtml(view, { figures: fig, changes: job(ALEX, SAM, 'changes'), enough: job(ALEX, SAM, 'enough') });
  it('every data-on-* the section and the Saving tab line draw parses, and calls a handler the section installs', () => {
    expect([...handlersOf(html)].sort()).toEqual(['workSavingTogether', 'workSavingTogetherChanges', 'workSavingTogetherEnough']);
    expect([...handlersOf(savingTabLineHtml())]).toEqual(['openSavingTogether']);
    const win = {};
    const d = new JSDOM('<div id="hhTogether"></div>').window.document;
    const ui = installSavingTogether(win, d, { listScenariosAsync: async () => [ALEX, SAM], getActiveScenarioId: async () => 'tgAlex', runInWorker: async () => fig });
    for (const n of ['workSavingTogether', 'workSavingTogetherChanges', 'workSavingTogetherEnough', 'openSavingTogether', 'loadSavingTogether']) expect(typeof win[n], n).toBe('function');
    ui.paint(entries(ALEX, SAM), 'tgAlex', NOW);
    expect(d.getElementById('hhTogetherSection')).not.toBe(null);
    ui.paint(entries(DRAW1, DRAW2), 'tgD1', NOW);
    expect(d.getElementById('hhTogether').innerHTML).toBe('');
  });
  it('a press paints its result and keeps it while the page is open; nothing is worked before a press', async () => {
    const win = {};
    const d = new JSDOM('<div id="hhTogether"></div>').window.document;
    let calls = 0;
    const ui = installSavingTogether(win, d, { listScenariosAsync: async () => [ALEX, SAM], getActiveScenarioId: async () => 'tgAlex', runInWorker: async (type, payload) => { calls++; expect(type).toBe('savingTogether'); return job(payload.plan, payload.partner, payload.kind); } });
    ui.paint(entries(ALEX, SAM), 'tgAlex', NOW);
    expect(calls).toBe(0);
    await win.workSavingTogether();
    expect(calls).toBe(1);
    expect(d.querySelector('[data-testid="hhTogetherFigure"]')).not.toBe(null);
    ui.paint(entries(ALEX, SAM), 'tgAlex', NOW);
    expect(d.querySelector('[data-testid="hhTogetherFigure"]'), 'kept').not.toBe(null);
  });
  it('the words: no instruction, no "fails", none of the banned words, people as the plans name them', () => {
    const text = new JSDOM(html + savingTabLineHtml()).window.document.body.textContent;
    for (const re of [/\byou should\b/i, /\bfail(s|ed|ing)?\b/i, /run-up/i, /\bbridge\b/i, /\b(husband|wife|he|she|his|her)\b/i, /\bNaN\b|undefined|null/]) expect(re.test(text), String(re)).toBe(false);
    expect(text).toContain('Alex');
    expect(text).toContain('Sam');
    expect(text).toMatch(/futures of 20/);
    expect(aloneLineWords(view, fig.alone.a, 'a')).toMatch(/^Alex, saving to 62, alone/);
    // what the together run assumes is said, and the same figure as the tab's is named
    expect(text).toMatch(/How the two are read together/);
    expect(changesHtml(view, job(ALEX, SAM, 'changes'))).toContain('As the plans are');
    expect(enoughHtml(view, { ok: false })).toContain('could not be worked out');
  });
  it('figures not counted alike are said so, only then; and why together can be lower than each alone is said', () => {
    const t = { chance: 0.95, weighted: 0.95, lasted: 950, n: 1000, planToAge: 95, level: 'balanced', verdict: 'yes' };
    const fixed = { kind: 'saver', status: 'ok', chance: 0.88, weighted: false, planToAge: 95, level: 'balanced', stopAge: 62 };
    const lived = { kind: 'saver', status: 'ok', chance: 0.99, weighted: true, planToAge: 95, level: 'balanced', stopAge: 61 };
    expect(basisWords(view, { alone: { a: fixed, b: lived }, together: t })).toBe('These are not counted alike: Alex’s own figure counts every future to 95, as that plan’s own test does, while together counts how long either of you lives.');
    expect(basisWords(view, { alone: { a: fixed, b: fixed }, together: t })).toMatch(/Alex’s own figure counts every future to 95 and Sam’s own figure counts every future to 95, as each plan’s own test does/);
    expect(basisWords(view, { alone: { a: lived, b: lived }, together: t })).toBe('');
    expect(basisWords(view, { alone: { a: fixed, b: lived }, together: { reason: 'notPotsAndValves' } })).toBe('');
    // the page carries the line exactly when the run's own figures differ in how they are counted
    const said = basisWords(view, fig);
    const body = new JSDOM(figuresHtml(view, fig)).window.document.body;
    expect(!!body.querySelector('[data-testid="hhTogetherBasis"]')).toBe(!!said);
    if (said) expect(body.querySelector('[data-testid="hhTogetherBasis"]').textContent).toBe(said);
    expect(assumesWords(view).join(' ')).toContain('Both plans’ spending is counted for as long as either of you lives');
  });
});

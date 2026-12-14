/**
 * "Your mix: speed and risk" (7.22.0, the Saving tab): the plan with only its mix while saving changed, on the same futures.
 * Fictional plans only: the committed test corpus's savers (05, the couple's second plan, 19), and Alex on one flat future.
 *
 *  - the row for the plan's own mix and path is the four numbers' own answer for that plan, figure for figure;
 *  - a level's row is the plan with that saving level chosen (its own write, Phases 'saving.level'), to the digit;
 *  - each path is the Moving tab's three paths' own case where both show it (mixPathCompare.js);
 *  - on one flat future, every class given the same return (nothing grows), every row's pots are the same;
 *  - working the table leaves the stored plan byte for byte, open or locked; the same plan worked twice gives the same figures;
 *  - every control the page draws speaks the page's handler grammar (src/ui/inlineHandlers.js).
 */
import { describe, it, expect } from 'vitest';
import { fourNumbersJob } from '../src/answers/plan/fourNumbersRun.js';
import { answerA } from '../src/answers/a/answer.js';
import { answerB } from '../src/answers/b/answer.js';
import * as PLAN_PATH from '../src/answers/keep/planPath.js';
import { ownMixOf, rowsOf, pathsOf, mixSpeedJobsOf, rowFigures, MIX_ROWS, sameMix } from '../src/answers/plan/mixSpeedRisk.js';
import { pathCompareJobsOf, withWindow } from '../src/answers/plan/mixPathCompare.js';
import { phasesPatch } from '../src/services/Phases.js';
import { savingPlan, savingYearsByLife } from '../src/answers/shared/saving.js';
import { livesList } from '../src/answers/shared/lives.js';
import { mixSpeedTableHtml, pathChoiceHtml, mixWords, MIX_SPEED_WORDS, installMixSpeedRisk, mixReadingWords } from '../src/ui/mixSpeedRiskUi.js';
import { parse } from '../src/ui/inlineHandlers.js';
import { entriesAt } from './v7/plan/_plans.js';

const DAY = '2026-12-14';
const FUTURES = 100;
const deps = { answerA, answerB, planPath: PLAN_PATH };
const entries = entriesAt(DAY);
const plans = entries.map((e) => e.plan);
const savers = plans.filter((p) => ownMixOf(p, { today: DAY, plans }).ok);
const few = (job) => ({ ...job, futures: FUTURES });
const run = (job) => fourNumbersJob(few(job), deps);
const figuresOf = (res) => rowFigures(res.answer);

describe('the rows and the paths', () => {
  it('there are savers in the corpus, and each has the three levels, all in shares and its own mix marked', () => {
    expect(savers.length).toBeGreaterThanOrEqual(3);
    for (const p of savers) {
      const own = ownMixOf(p, { today: DAY, plans });
      const rows = rowsOf(own);
      expect(rows.slice(0, 4).map((r) => r.id)).toEqual(['cautious', 'balanced', 'adventurous', 'allShares']);
      expect(rows.filter((r) => r.own).length).toBe(1);
      const mine = rows.find((r) => r.own);
      expect(sameMix(mine.mix, own.mix)).toBe(true);
    }
  });
  it('a plan whose mix is a level\'s marks that row, and adds none of its own', () => {
    const rows = rowsOf({ mix: { ...MIX_ROWS[0].mix } });
    expect(rows.length).toBe(4);
    expect(rows[0].own).toBe(true);
  });
  it('a plan that never chose when to start moving is read as the saving years read it, ten years (Phases.moveYearsOf), not the review window\'s three', () => {
    const p = savers.find((x) => !ownMixOf(x, { today: DAY, plans }).chosen);
    expect(p).toBeTruthy();
    expect(ownMixOf(p, { today: DAY, plans }).moveYears).toBe(10);
    expect(ownMixOf(withWindow(p, 3), { today: DAY, plans }).moveYears).toBe(3);
  });
  it('the paths: none, 5, 10, 15 and the plan\'s own when it is another, marked', () => {
    expect(pathsOf({ moveYears: 10 }).map((p) => [p.years, p.own])).toEqual([[0, false], [5, false], [10, true], [15, false]]);
    expect(pathsOf({ moveYears: 3 }).map((p) => [p.years, p.own])).toEqual([[0, false], [3, true], [5, false], [10, false], [15, false]]);
  });
});

describe('the row for the plan\'s own mix and path is the Saving tab\'s own answer, figure for figure', () => {
  it('each saver: the pension when you stop (poor, middle, good) and how sure, as the four numbers\' "What are my chances?" gives them', () => {
    for (const p of savers) {
      const jobs = mixSpeedJobsOf({ plan: p, plans, today: DAY });
      const mine = jobs.find((j) => j.own);
      expect(mine.job.savingMix).toBeUndefined();
      // the four numbers' own job as the Saving tab's block sends it (fourNumbersUi.js workFourNumbers, "What are my chances?")
      const four = run({ plan: p, plans, today: DAY, ask: 'chance', set: {} });
      const row = run(mine.job);
      expect(row.answer.b.potAtStop, p.id).toEqual(four.answer.b.potAtStop);
      expect(row.answer.b.chance, p.id).toBe(four.answer.b.chance);
    }
  }, 120000);
  it('and its earliest age is the four numbers\' "When can I stop?"', () => {
    const p = savers[0];
    const mine = mixSpeedJobsOf({ plan: p, plans, today: DAY, ask: 'stop' }).find((j) => j.own);
    const four = run({ plan: p, plans, today: DAY, ask: 'stop', set: {} });
    expect(figuresOf(run(mine.job)).stop).toEqual({ age: four.answer.stop.age, chance: four.answer.stop.chance });
  }, 120000);
});

describe('a row is the plan with only its mix while saving changed', () => {
  it('the Cautious row is the plan with "While you save" set to Cautious (its own write), to the digit', () => {
    const p = savers[0];
    const cautious = mixSpeedJobsOf({ plan: p, plans, today: DAY }).find((j) => j.id === 'cautious');
    const chosen = JSON.parse(JSON.stringify(p));
    chosen.phases = phasesPatch(chosen, 'saving.level', 'cautious', { at: '2026-12-01T10:00:00.000Z' }).phases;
    expect(ownMixOf(chosen, { today: DAY, plans }).from).toBe('level');
    const a = run(cautious.job), b = run({ plan: chosen, plans: plans.map((x) => (x.id === p.id ? chosen : x)), today: DAY, ask: 'chance', set: {} });
    expect(a.answer.b.potAtStop).toEqual(b.answer.b.potAtStop);
    expect(a.answer.b.chance).toBe(b.answer.b.chance);
  }, 120000);
  it('more in shares spreads the pots at the stop wider (the good future less the poor one)', () => {
    const p = savers[0];
    const jobs = mixSpeedJobsOf({ plan: p, plans, today: DAY });
    const spread = (id) => { const f = figuresOf(run(jobs.find((j) => j.id === id).job)); return f.pots.good - f.pots.poor; };
    expect(spread('allShares')).toBeGreaterThan(spread('adventurous'));
    expect(spread('adventurous')).toBeGreaterThan(spread('cautious'));
  }, 120000);
});

describe('each path is the Moving tab\'s own case where both show it', () => {
  it('the plan\'s own mix on half its years and on none: the same pots and chance as "Three paths side by side"', () => {
    const p = withWindow(savers[0], 10);
    const theirs = pathCompareJobsOf({ plan: p, plans, today: DAY, years: 10 });
    for (const t of theirs) {
      const mine = mixSpeedJobsOf({ plan: p, plans, today: DAY, years: t.years }).find((j) => j.own);
      const a = run(mine.job), b = run(t.job);
      expect(a.answer.b.potAtStop, String(t.years)).toEqual(b.answer.b.potAtStop);
      expect(a.answer.b.chance, String(t.years)).toBe(b.answer.b.chance);
    }
  }, 120000);
});

describe('one flat future, every class given the same return: every row\'s pots are the same (worked by hand)', () => {
  // Alex (fictional), 45, £120,000 in a pension, £500 a month going in, stops at 60: 15 years, 180 months. On one future where
  // shares, bonds and cash all return 0% and prices do not move, with no charge, nothing grows and nothing is taken off, so
  // the pot at the stop is what is there plus what goes in: 120,000 + 180 × 500 = £210,000 — whatever the mix it is saved in.
  const household = { people: [{ who: 'you', age: 45, pots: { pension: 120000, isa: 0 }, saving: { payIn: { total: 500 }, savingsIn: 0 } }], chargesPct: 0, portfolio: { kind: 'risk', level: 'balanced' } };
  const flat = (i, years) => ({ equity: Object.fromEntries(Array.from({ length: years }, (_, y) => [y, 0])), inflation: Object.fromEntries(Array.from({ length: years }, (_, y) => [y, 0])) });
  const lives = livesList(1, 16, { seed: 0, futureReturns: flat }).map((l) => ({ ...l, stream: new Float64Array(16 * 12).fill(1) }));
  it('each row of the table (the three levels and all in shares, moving to the plan\'s mix over ten years or none) ends at £210,000', () => {
    for (const r of MIX_ROWS) {
      for (const slideYears of [0, 10]) {
        const plan = savingPlan(household, 60, { mix: MIX_ROWS[1].mix, savingMix: r.mix, slideYears, today: DAY });
        const out = savingYearsByLife(plan, 0, lives, {});
        expect(out.S).toBe(15);
        expect(Math.round(out.pension[out.S]), r.id + ' ' + slideYears).toBe(210000);
      }
    }
  });
});

describe('working the table changes nothing stored, and gives the same figures every time', () => {
  it('open and locked plans are byte for byte as they were; two runs give the same rows', () => {
    const p = savers[0];
    const locked = JSON.parse(JSON.stringify(p));
    locked.decisionTool = { ...(locked.decisionTool || {}), settings: { ...((locked.decisionTool || {}).settings || {}), locked: true } };
    for (const plan of [p, locked]) {
      const before = JSON.stringify(plan);
      const list = plans.map((x) => (x.id === plan.id ? plan : x));
      const listBefore = JSON.stringify(list);
      const jobs = mixSpeedJobsOf({ plan, plans: list, today: DAY, years: 5 });
      const one = jobs.slice(0, 2).map((j) => figuresOf(run(j.job)));
      const two = mixSpeedJobsOf({ plan, plans: list, today: DAY, years: 5 }).slice(0, 2).map((j) => figuresOf(run(j.job)));
      expect(two).toEqual(one);
      expect(JSON.stringify(plan)).toBe(before);
      expect(JSON.stringify(list)).toBe(listBefore);
    }
  }, 120000);
});

describe('the page', () => {
  it('a row not yet worked says so; a worked row says its figures in words, the plan\'s own marked in words too', () => {
    const own = ownMixOf(savers[0], { today: DAY, plans });
    const rows = rowsOf(own);
    const empty = mixSpeedTableHtml({ rows, figures: {}, level: 'balanced' });
    expect((empty.match(/Not worked out yet/g) || []).length).toBe(rows.length * 3);
    const figures = { [rows[0].id]: { chance: { ok: true, chance: 0.9, pots: { poor: 100000, middle: 150000, good: 220000 } }, stop: { ok: true, stop: { age: 61 } } } };
    const h = mixSpeedTableHtml({ rows, figures, level: 'balanced' });
    expect(h).toContain('Poor £100,000');
    expect(h).toContain('in 18 futures of 20');
    expect(h).toContain('<strong>61</strong>');
    expect(h).toContain('(your plan)');
    expect(mixWords({ equity: 1, bond: 0, cash: 0 })).toBe('100% shares');
  });
  it('every control drawn on opening speaks the handler grammar, and opening runs nothing', async () => {
    const holders = { mixSpeedBody: { innerHTML: '' }, msTable: { innerHTML: '' } };
    const doc = { getElementById: (id) => holders[id] || null, querySelector: () => null };
    const win = {};
    installMixSpeedRisk(win, doc, { runInWorker: async () => { throw new Error('nothing runs on opening'); }, readPlan: async () => ({ plan: savers[0], plans, today: DAY }) });
    await win.loadMixSpeedRisk();
    const handlers = [...holders.mixSpeedBody.innerHTML.matchAll(/data-on-[a-z]+="([^"]*)"/g)].map((m) => m[1]);
    expect(handlers).toEqual(['workMixSpeedRisk()', 'setMixSpeedPath(this.value)']);
    for (const h of handlers) expect(() => parse(h), h).not.toThrow();
    expect(holders.msTable.innerHTML).toContain('Not worked out yet');
    expect(pathChoiceHtml(pathsOf({ moveYears: 3 }), 3)).toContain('data-on-change="setMixSpeedPath(this.value)"');
  });
  it('the earliest age\'s heading says how sure without a level\'s name (no "Balanced" over a row called Balanced)', () => {
    const h = mixSpeedTableHtml({ rows: rowsOf(ownMixOf(savers[0], { today: DAY, plans })), figures: {}, level: 'balanced' });
    expect(h).toContain('sure in 18 futures of 20');
    expect(h).not.toMatch(/at Balanced/);
  });
  it('the sentence under the table reads the figures from the fewest shares to the most; how sure the same in every row is said once', () => {
    const rows = rowsOf({ mix: { ...MIX_ROWS[1].mix } });
    const fig = (poor, middle, chance, age) => ({ chance: { ok: true, chance, pots: { poor, middle, good: middle * 1.5 } }, stop: { ok: true, stop: age ? { age } : null } });
    const figures = { cautious: fig(110000, 150000, 0.007, 68), balanced: fig(113000, 162000, 0.007, 68), adventurous: fig(113000, 176000, 0.007, 67), allShares: fig(113000, 197000, 0.007, 66) };
    expect(mixReadingWords({ rows, figures })).toBe('From Cautious (30% in shares) to All in shares (100% in shares): the middle pot goes from £150,000 to £197,000; the poor pot goes from £110,000 to £113,000; the earliest age goes from 68 to 66. How sure your whole plan is stays the same in every row, in fewer than 1 future of 20 (0.7%): in the futures tried it does not move with the mix you save in.');
    figures.allShares = fig(100000, 197000, 0.4, null);
    expect(mixReadingWords({ rows, figures })).toBe('From Cautious (30% in shares) to All in shares (100% in shares): the middle pot goes from £150,000 to £197,000; the poor pot goes from £110,000 to £100,000; the earliest age goes from 68 to none up to 75. How sure goes from fewer than 1 future of 20 (0.7%) to 8 futures of 20 (40%).');
    const close = { cautious: fig(110000, 150000, 0.96, 60), balanced: fig(112000, 162000, 0.967, 60), adventurous: fig(113000, 176000, 0.968, 59), allShares: fig(114000, 197000, 0.968, 59) };
    expect(mixReadingWords({ rows, figures: close })).toMatch(/How sure stays at 19 futures of 20 in every row: 96% with the fewest shares, 96\.8% with the most\.$/);
    expect(mixReadingWords({ rows, figures: {} })).toBe('');
  });
  it('"Save in this mix" on the level rows writes the one key by the simple view\'s own choice; "Go back" puts the phases back as they were', async () => {
    const plan = JSON.parse(JSON.stringify(savers[0]));
    const own = ownMixOf(plan, { today: DAY, plans });
    expect(own.from).not.toBe('level');
    const holders = { mixSpeedBody: { innerHTML: '' }, msTable: { innerHTML: '' }, msReading: { textContent: '' }, msStatus: { textContent: '' } };
    const doc = { getElementById: (id) => holders[id] || null, querySelector: () => null };
    const win = {};
    const writes = [];
    let stored = plan;
    let repainted = 0;
    installMixSpeedRisk(win, doc, { runInWorker: async () => { throw new Error('nothing runs'); }, readPlan: async () => ({ plan: stored, plans: plans.map((x) => (x.id === stored.id ? stored : x)), today: DAY }),
      scenario: async () => JSON.parse(JSON.stringify(stored)), persistPhases: async (ph) => { writes.push(JSON.parse(JSON.stringify(ph))); stored = { ...stored, phases: ph }; },
      afterSave: async () => { repainted += 1; await win.loadMixSpeedRisk(); }, toast: () => {}, today: () => DAY, nowIso: () => '2026-12-14T10:00:00.000Z' });
    await win.loadMixSpeedRisk();
    const table = holders.msTable.innerHTML;
    const buttons = [...table.matchAll(/data-on-click="([^"]*)"/g)].map((m) => m[1].replace(/&#39;/g, "'"));
    expect(buttons).toEqual(["saveMixLevel('cautious')", "saveMixLevel('balanced')", "saveMixLevel('adventurous')"]);   // not all in shares, not the plan's own mix
    for (const h of buttons) expect(() => parse(h), h).not.toThrow();
    const before = JSON.stringify(plan);
    await win.saveMixLevel('cautious');
    expect(writes.length).toBe(1);
    expect(writes[0].saving.strategy.level).toBe('cautious');
    // nothing else in the phases moves (the writer stamps whose plan they are, `of`, as it does for every choice)
    const { saving, history, of, ...rest } = writes[0];
    const { saving: s0, history: h0, of: of0, ...rest0 } = plan.phases || {};
    expect(rest).toEqual(rest0);
    expect(of).toBe(plan.createdAt);
    expect(history.slice(-1)[0]).toMatchObject({ what: 'saving.level', to: 'cautious' });
    expect(repainted).toBe(1);
    expect(holders.msTable.innerHTML).toMatch(/data-row="cautious" data-own="1"/);   // the row marked as the plan's is the one chosen
    expect(holders.msTable.innerHTML).not.toContain("saveMixLevel('cautious')");
    expect(holders.mixSpeedBody.innerHTML).toContain('data-on-click="undoMixLevel()"');
    expect(holders.mixSpeedBody.innerHTML).toContain(MIX_SPEED_WORDS.back);
    expect(holders.mixSpeedBody.innerHTML).not.toMatch(/simple view/);
    await win.undoMixLevel();
    expect(writes.length).toBe(2);
    expect(JSON.stringify(writes[1])).toBe(JSON.stringify(plan.phases === undefined ? {} : plan.phases));
    expect(JSON.stringify(plan)).toBe(before);
    expect(holders.mixSpeedBody.innerHTML).not.toContain('undoMixLevel()');
  });
  it('"Go back" is offered only while the plan\'s choices are as the press left them: whatever order they come back in, and not after another choice', async () => {
    const plan = JSON.parse(JSON.stringify(savers[0]));
    const holders = { mixSpeedBody: { innerHTML: '' }, msTable: { innerHTML: '' }, msReading: { textContent: '' }, msStatus: { textContent: '' } };
    const doc = { getElementById: (id) => holders[id] || null, querySelector: () => null };
    const win = {};
    const writes = [];
    const said = [];
    let stored = plan;
    const backwards = (v) => (Array.isArray(v) ? v.map(backwards) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, backwards(v[k])])) : v);
    installMixSpeedRisk(win, doc, { runInWorker: async () => { throw new Error('nothing runs'); }, readPlan: async () => ({ plan: stored, plans: plans.map((x) => (x.id === stored.id ? stored : x)), today: DAY }),
      scenario: async () => backwards(JSON.parse(JSON.stringify(stored))), persistPhases: async (ph) => { writes.push(JSON.parse(JSON.stringify(ph))); stored = { ...stored, phases: ph }; return ph; },
      afterSave: async () => { await win.loadMixSpeedRisk(); }, toast: (t) => { said.push(t); }, today: () => DAY, nowIso: () => '2026-12-14T10:00:00.000Z' });
    await win.loadMixSpeedRisk();
    await win.saveMixLevel('cautious');
    expect(writes.length).toBe(1);
    // the stored plan read back with its keys in another order (a signed-in plan's come back sorted): still offered
    expect(holders.mixSpeedBody.innerHTML).toContain('undoMixLevel()');
    // another choice written since (when to start moving): the offer ends, and a press left over from before writes nothing
    stored = { ...stored, phases: { ...stored.phases, moving: { ...(stored.phases.moving || {}), window: 5 } } };
    await win.undoMixLevel();
    expect(writes.length).toBe(1);
    expect(said.slice(-1)[0]).toBe(MIX_SPEED_WORDS.backGone);
    expect(stored.phases.moving.window).toBe(5);
    expect(stored.phases.saving.strategy.level).toBe('cautious');
    expect(holders.mixSpeedBody.innerHTML).not.toContain('undoMixLevel()');
    // and on opening the tab again after such a choice, it is not drawn at all
    await win.saveMixLevel('adventurous');
    expect(holders.mixSpeedBody.innerHTML).toContain('undoMixLevel()');
    stored = { ...stored, phases: { ...stored.phases, moving: { ...(stored.phases.moving || {}), window: 3 } } };
    await win.loadMixSpeedRisk();
    expect(holders.mixSpeedBody.innerHTML).not.toContain('undoMixLevel()');
    expect(writes.length).toBe(2);
  });
  it('a plan the simple view would not take a level on (the example plan) has no button, and one sentence says why', async () => {
    const plan = JSON.parse(JSON.stringify(savers[0]));
    const holders = { mixSpeedBody: { innerHTML: '' }, msTable: { innerHTML: '' }, msReading: { textContent: '' } };
    const doc = { getElementById: (id) => holders[id] || null, querySelector: () => null };
    const win = {};
    installMixSpeedRisk(win, doc, { runInWorker: async () => null, readPlan: async () => ({ plan, plans, today: DAY }), scenario: async () => ({ ...plan, closedAt: '2026-11-01T00:00:00.000Z' }), persistPhases: async () => { throw new Error('no write'); }, today: () => DAY });
    await win.loadMixSpeedRisk();
    expect(holders.msTable.innerHTML).not.toContain('saveMixLevel');
    expect(holders.mixSpeedBody.innerHTML).toContain('A mix cannot be saved on this plan here:');
  });
  it('the words tell, never instruct, and never say "fails"', () => {
    const words = JSON.stringify(Object.values(MIX_SPEED_WORDS).map((v) => (typeof v === 'string' ? v : Object.values(v))));
    expect(words).not.toMatch(/\bfails?\b|you should|run-up|bridge/i);
  });
});

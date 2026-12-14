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
import { mixSpeedTableHtml, pathChoiceHtml, mixWords, MIX_SPEED_WORDS, installMixSpeedRisk } from '../src/ui/mixSpeedRiskUi.js';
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
  it('the words tell, never instruct, and never say "fails"', () => {
    const words = JSON.stringify(Object.values(MIX_SPEED_WORDS).map((v) => (typeof v === 'string' ? v : Object.values(v))));
    expect(words).not.toMatch(/\bfails?\b|you should|run-up|bridge/i);
  });
});

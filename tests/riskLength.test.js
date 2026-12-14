/**
 * "How much risk for how long" (7.22.0): the plan's own test run again with only the share in shares while drawing and the
 * years drawn changed. Fictional plans only: the committed test corpus (05 a saver, 04 drawing in buckets, 03 a locked
 * ladder) brought up to date in memory.
 *
 *  - the plan's own share and length is its own test, to the digit: the count the full view's "Will it last?" says under its
 *    opening (countAgeHtml), the same age and the same futures;
 *  - longer never lasts more often, along each row (the same share), on a saver and a plan drawing;
 *  - a re-split keeps the pot and the plan's own bonds-to-cash ratio (worked by hand); the plan's own share is never re-split;
 *  - a ladder way has one row (its own), and the page says why in one sentence; lengths past 105 are left out;
 *  - working the grid leaves the stored plan byte for byte, open or locked; the same plan worked twice gives the same figures;
 *  - every control the page draws speaks the page's handler grammar (src/ui/inlineHandlers.js).
 *
 * (Every class given the same flat return cannot be set on the one test: it runs the engine's own futures and histories,
 * with no hook for made-up ones — the re-split is checked by hand instead.)
 */
import { describe, it, expect } from 'vitest';
import { gridFor, runRiskLength } from '../src/answers/plan/riskLengthRun.js';
import { gridOf, cellSettings, shareOf, SHARES, LENGTHS, MOST_AGE } from '../src/answers/plan/riskLength.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { planFor } from '../src/answers/plan/lastsRun.js';
import { contextFor } from '../src/reading/context.js';
import { countAgeHtml } from '../src/ui/oneAnswerView.js';
import { riskGridHtml, riskOwnWords, RISK_LENGTH_WORDS, installRiskLength } from '../src/ui/riskLengthUi.js';
import { parse } from '../src/ui/inlineHandlers.js';
import { corpus, entryOf } from './v7/plan/_plans.js';

const DAY = '2026-12-14';
const raw = corpus();
const planOf = (k) => entryOf(raw[k], DAY).plan;
const saver = planOf('05-saver-committed');
const drawing = planOf('04-buckets-running');
const ladder = planOf('03-gilt-ladder-locked');

/** The full view's own run of the plan (the one test) and the fixed-age line it says under "Will it last?". */
function ownLine(plan) {
  const now = contextFor(plan, { today: DAY }).now;
  const s = effectiveStressSettings(plan, { now });
  const p = planFor(s, now);
  const r = stressTestStrategy(s.strategyId || 'pots-and-valves', p);
  return countAgeHtml(r, p).replace(/<[^>]+>/g, '').trim();
}
const lineOfCell = (x) => 'If you live to ' + x.toAge;

describe('the grid\'s shape', () => {
  it('a saver and a plan drawing: the five shares and the plan\'s own, the three lengths and the plan\'s own, each marked once', () => {
    for (const plan of [saver, drawing]) {
      const g = gridFor(plan, { today: DAY });
      expect(g.mixReads).toBe(true);
      expect(g.rows.filter((r) => r.own).length).toBe(1);
      expect(g.cols.filter((c) => c.own).length).toBe(1);
      for (const s of SHARES) expect(g.rows.some((r) => Math.round(r.share * 100) === Math.round(s * 100))).toBe(true);
      for (const c of g.cols) expect(c.own || g.startAge + c.years <= MOST_AGE).toBe(true);
    }
    expect(gridFor(saver, { today: DAY }).retired).toBe(false);
    expect(gridFor(drawing, { today: DAY }).retired).toBe(true);
  });
  it('a ladder way: one row, its own, and lengths that end past 105 left out', () => {
    const g = gridFor(ladder, { today: DAY });
    expect(g.mixReads).toBe(false);
    expect(g.rows.length).toBe(1);
    expect(g.rows[0].own).toBe(true);
    const shape = gridOf({ strategyId: 'full-il-gilt', duration: 30, equityMin: 1, bondMin: 1, cashTarget: 1 }, { startAge: 66 });
    expect(shape.cols.map((c) => c.years)).toEqual([25, 30, 35]);   // 45 years from 66 would end at 111
    expect(LENGTHS).toEqual([25, 35, 45]);
  });
});

describe('the plan\'s own share and length is its own test, to the digit', () => {
  for (const [name, plan] of [['a saver (the joined run)', saver], ['a plan drawing', drawing], ['a locked ladder', ladder]]) {
    it(name + ': the count and the age the full view\'s "Will it last?" says', () => {
      const g = gridFor(plan, { today: DAY });
      const row = g.rows.find((r) => r.own), col = g.cols.find((c) => c.own);
      const [x] = runRiskLength(plan, { today: DAY, cells: [{ share: row.share, years: col.years, own: true }] }).cells;
      const line = ownLine(plan);
      expect(line.startsWith(lineOfCell(x)), line).toBe(true);
      const m = /in (\d+(?:\.\d+)?)%/.exec(line) || /\((\d+(?:\.\d+)?)%\)/.exec(line);
      if (m) expect(Math.round(x.chance * 1000) / 10).toBe(+m[1]);
      else expect(line).toMatch(/in (every|all)|20 of 20|of 20/);
    }, 120000);
  }
});

describe('longer never lasts more often', () => {
  for (const [name, plan] of [['a saver', saver], ['a plan drawing', drawing]]) {
    it(name + ': along the plan\'s own row and the all-shares row', () => {
      const g = gridFor(plan, { today: DAY });
      for (const row of [g.rows.find((r) => r.own), g.rows[g.rows.length - 1]]) {
        const cells = runRiskLength(plan, { today: DAY, cells: g.cols.map((c) => ({ share: row.share, years: c.years, own: row.own })) }).cells;
        for (let k = 1; k < cells.length; k++) {
          expect(cells[k].toAge).toBeGreaterThan(cells[k - 1].toAge);
          if (cells[k].affordable && cells[k - 1].affordable) expect(cells[k].chance, Math.round(row.share * 100) + '% ' + cells[k].years).toBeLessThanOrEqual(cells[k - 1].chance);
        }
      }
    }, 240000);
  }
});

describe('the share in shares, split again by hand', () => {
  // A pot of £100,000 held £50,000 in shares, £40,000 in bonds, £10,000 in cash (bonds four to one against cash), with £5,000
  // in the diversifiers sleeve. At 80% in shares: £80,000 in shares; the £20,000 left split four to one: £16,000 in bonds and
  // £4,000 in cash; the sleeve, the tent and the income untouched; the length the one asked.
  const s = { strategyId: 'pots-and-valves', equityMin: 50000, bondMin: 40000, cashTarget: 10000, diversifierStart: 5000, equityGlideEnabled: true, baseSalary: 30000, duration: 30 };
  it('80% for 35 years', () => {
    const c = cellSettings(s, 0.8, 35);
    expect([c.equityMin, c.bondMin, c.cashTarget, c.diversifierStart, c.equityGlideEnabled, c.baseSalary, c.duration]).toEqual([80000, 16000, 4000, 5000, true, 30000, 35]);
    expect(shareOf(c)).toBe(0.8);
  });
  it('with neither bonds nor cash, the rest four to one; the plan\'s own share is never split again', () => {
    const c = cellSettings({ ...s, equityMin: 100000, bondMin: 0, cashTarget: 0 }, 0.5, 25);
    expect([c.equityMin, c.bondMin, c.cashTarget]).toEqual([50000, 40000, 10000]);
    const own = cellSettings({ ...s, equityMin: 50001 }, 0.5, 25, { own: true });
    expect([own.equityMin, own.bondMin, own.cashTarget, own.duration]).toEqual([50001, 40000, 10000, 25]);
  });
});

describe('working the grid changes nothing stored, and gives the same figures every time', () => {
  it('open and locked plans are byte for byte as they were; two runs the same', () => {
    const locked = JSON.parse(JSON.stringify(drawing));
    locked.decisionTool = { ...(locked.decisionTool || {}), settings: { ...((locked.decisionTool || {}).settings || {}), locked: true } };
    for (const plan of [drawing, locked, ladder]) {
      const before = JSON.stringify(plan);
      const g = gridFor(plan, { today: DAY });
      const cells = [{ share: g.rows[0].share, years: g.cols[0].years, own: g.rows[0].own }];
      const one = runRiskLength(plan, { today: DAY, cells });
      const two = runRiskLength(plan, { today: DAY, cells });
      expect(two.cells).toEqual(one.cells);
      // each cell says whether income went unpaid in any future: a count of futures, or null
      for (const x of one.cells) expect(x.cut === null || (x.cut.n > 0 && x.cut.of >= x.cut.n)).toBe(true);
      expect(JSON.stringify(plan)).toBe(before);
    }
  }, 120000);
});

describe('the page', () => {
  const grid = { mixReads: true, startAge: 60, rows: [{ share: 0.2, own: false }, { share: 0.5, own: true }], cols: [{ years: 25, own: false }, { years: 35, own: true }] };
  const cells = { 0: { ok: true, cells: [{ affordable: true, chance: 0.95 }, { affordable: true, chance: 0.6 }] }, 1: { ok: true, cells: [{ affordable: true, chance: 0.9 }, { affordable: false, chance: null }] } };
  it('a row not yet worked says so; the plan\'s own cell is marked in words; a way that cannot be bought says so', () => {
    const empty = riskGridHtml({ grid, cells: {} });
    expect((empty.match(/Not worked out yet/g) || []).length).toBe(4);
    const h = riskGridHtml({ grid, cells });
    expect(h).toContain('Lasts in 19 futures of 20');
    expect(h).toContain('35 years (to 95)');
    expect(h).toContain('cannot be bought with your pots');
    expect(h).toMatch(/data-own="1"[^>]*>cannot be bought with your pots <em>\(your plan\)<\/em>/);
  });
  it('the sentence under it reads the plan\'s own row and column in plain words', () => {
    const s = riskOwnWords({ grid, cells });
    expect(s).toBe('Your plan holds 50% in shares while you draw and draws for 35 years, to 95: it cannot be bought with your pots. The same plan for 25 years, to 85: lasts in 18 futures of 20. Over 35 years, 20% in shares: lasts in 12 futures of 20; 50% in shares: cannot be bought with your pots.');
    expect(riskOwnWords({ grid, cells: {} })).toBe('');
  });
  it('two figures in the sentence that round to the same count of futures carry their percentages', () => {
    const g = { mixReads: true, startAge: 67, rows: [{ share: 0.2, own: false }, { share: 0.68, own: true }, { share: 1, own: false }], cols: [{ years: 29, own: true }] };
    const c = { 0: { ok: true, cells: [{ affordable: true, chance: 0.989 }] }, 1: { ok: true, cells: [{ affordable: true, chance: 0.98 }] }, 2: { ok: true, cells: [{ affordable: true, chance: 0.959 }] } };
    expect(riskOwnWords({ grid: g, cells: c })).toBe('Your plan holds 68% in shares while you draw and draws for 29 years, to 96: the money lasts in 19 futures of 20 (98%). Over 29 years, 20% in shares: lasts in 19 futures of 20 (98.9%); 100% in shares: lasts in 19 futures of 20 (95.9%).');
  });
  it('years paid short in the plan\'s own cell are said, with what the grid counts; a single future is not counted out of one', () => {
    const g = { mixReads: true, startAge: 55, rows: [{ share: 0.5, own: true }], cols: [{ years: 40, own: true }] };
    const cell = (cut) => ({ 0: { ok: true, cells: [{ affordable: true, chance: 0.75, cut }] } });
    const base = 'Your plan holds 50% in shares while you draw and draws for 40 years, to 95: the money lasts in 15 futures of 20.';
    expect(riskOwnWords({ grid: g, cells: cell(null) })).toBe(base);
    expect(riskOwnWords({ grid: g, cells: cell({ n: 1000, of: 1000 }) })).toBe(base + ' In 1,000 of the 1,000 futures tried, your plan paid less than planned in some years. This grid counts only the money running out, so a year paid short still counts as lasting.');
    expect(riskOwnWords({ grid: g, cells: cell({ n: 1, of: 1 }) })).toBe(base + ' Your plan paid less than planned in some years. This grid counts only the money running out, so a year paid short still counts as lasting.');
  });
  it('every control drawn speaks the handler grammar, in both places for a saver and a plan drawing; the words say "lasts", never "fails"', async () => {
    const drawn = [];
    for (const plan of [saver, drawing, ladder]) {
      const holders = { riskLengthSaving: { innerHTML: '' }, riskLengthStress: { innerHTML: '' } };
      const doc = { getElementById: (id) => holders[id] || null, querySelector: () => null };
      const win = { setTimeout: () => {} };
      installRiskLength(win, doc, { runInWorker: async () => { throw new Error('nothing runs on opening'); }, readPlan: async () => ({ plan, plans: [plan], today: DAY }) });
      await win.loadRiskLength('saving'); await win.loadRiskLength('stress');
      drawn.push(holders.riskLengthSaving.innerHTML + holders.riskLengthStress.innerHTML);
      const home = plan === saver ? 'saving' : 'stress';
      expect(drawn[drawn.length - 1]).toContain('data-on-click="workRiskLength(\'' + home + '\')"');
      expect(drawn[drawn.length - 1]).toContain('data-testid="riskElsewhere"');
    }
    expect(drawn[2]).toContain('data-testid="riskLadder"');
    const handlers = [...drawn.join('').matchAll(/data-on-[a-z]+="([^"]*)"/g)].map((m) => m[1]);
    expect(new Set(handlers)).toEqual(new Set(["workRiskLength('saving')", "openRiskLength('stress')", "workRiskLength('stress')", "openRiskLength('saving')"]));
    for (const h of handlers) expect(() => parse(h), h).not.toThrow();
    const all = Object.values(RISK_LENGTH_WORDS).join(" ") + riskGridHtml({ grid, cells }) + riskOwnWords({ grid, cells });
    expect(all).not.toMatch(/\bfail|you should|run-up|bridge/i);
  });
});

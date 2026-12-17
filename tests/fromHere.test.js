/**
 * "From here" (src/services/FromHere.js, src/ui/fromHereView.js, 7.13.0): the one test on the years left. Run on the plan's
 * own start, pots and full length with the plan's own steps, it IS the plan's own test (every strategy); its counts add
 * up; the bars of when futures fell short sum to the number that fell short; the ladder's five amounts. The plan is
 * fictional (Kim, 62, made-up pots drawn hard enough that some futures fall short).
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { planFromSettings, stressTestStrategy } from '../src/strategies/stressTest.js';
import { createSimulationConfigFromSettings, getStressSettings } from '../src/storage/StressRepository.js';
import { STRATEGY_IDS } from '../src/strategies/registry.js';
import { dataMeta } from '../src/strategies/ladderEngine.js';
import { fromHereSettingsOf, fromHereOf, ladderStepsOf, scaleIncomeOf } from '../src/services/FromHere.js';
import { fromHereHtml, fromHereLadderHtml, countSentenceOf, cannotOf, cannotRowWords } from '../src/ui/fromHereView.js';
import { chanceAtOf } from '../src/ui/periodRuns.js';

const KIM = { ...getStressSettings(), equityMin: 300000, bondMin: 80000, cashTarget: 20000, isaBalance: 10000, baseSalary: 30000, duration: 33, shapeAgeNow: 62, currentAge: 62, statePension: 11973, statePensionYear: 5, configured: true };
const NOW = new Date('2026-10-01T12:00:00Z');
const build = (s) => { const cfg = createSimulationConfigFromSettings({}, s); const p = planFromSettings(s, cfg, { now: NOW }); p.mcRuns = 60; p.stride = 24; return p; };
const ownBoxes = (s, p) => ({ way: s.strategyId, pot: (s.equityMin || 0) + (s.bondMin || 0) + (s.cashTarget || 0) + (s.diversifierStart || 0), isa: s.isaBalance || 0, years: p.durationYears, lived: p.yearOffset || 0, mode: 'steps' });
const figures = (r) => JSON.stringify({ ruin: r.ruin, coverage: r.coverage, terminal: r.terminal, failYear: r.futuresMc && r.futuresMc.failYear, survived: r.survivedMc, cuts: r.cuts });

describe('From here on the plan\'s own start and full length is the plan\'s own test', () => {
  for (const id of Object.values(STRATEGY_IDS)) {
    it(id, () => {
      const s = { ...KIM, strategyId: id };
      const p = build(s);
      const own = stressTestStrategy(id, p);
      const c = fromHereSettingsOf(s, ownBoxes(s, p));
      const q = build(c);
      expect(q.durationYears).toBe(p.durationYears);
      expect(q.startAge).toBe(p.startAge);
      expect(figures(stressTestStrategy(id, q))).toBe(figures(own));
    });
  }
});

describe('what From here says adds up', () => {
  const s = { ...KIM, strategyId: 'pots-and-valves' };
  const p = build(s);
  const r = stressTestStrategy('pots-and-valves', p);
  const d = fromHereOf(r, p, { meta: dataMeta() });
  it('futures that pay in full and futures that fall short add up to all of them; the chance is theirs', () => {
    expect(d.short).toBeGreaterThan(0);
    expect(d.full + d.short).toBe(d.futures);
    expect(d.futures).toBe(r.survivedMc.length);
    expect(d.short).toBe(r.survivedMc.filter((x) => !x).length);
    expect(100 * d.full / d.futures).toBeCloseTo(100 - r.ruin.mc, 9);
    const verb = (n, one, many) => n + (n === 1 ? one : many);   // one future said as one (7.35.0)
    expect(countSentenceOf(d)).toBe('Of ' + d.futures.toLocaleString('en-GB') + ' futures, ' + verb(d.full, ' pays', ' pay') + ' in full for all ' + d.years + ' years; ' + verb(d.short, ' falls', ' fall') + ' short.');
    expect(countSentenceOf({ ...d, full: d.futures - 1, short: 1 })).toMatch(/; 1 falls short\.$/);
    expect(countSentenceOf({ ...d, full: 1, short: d.futures - 1 })).toMatch(/, 1 pays in full for all /);
  });
  it('the bars of when futures fell short sum to the number that fell short; earliest and middle are among them', () => {
    expect(d.timing.byYear.length).toBe(d.years);
    expect(d.timing.byYear.reduce((a, b) => a + b, 0)).toBe(d.short);
    expect(d.timing.byYear[d.timing.earliest]).toBeGreaterThan(0);
    expect(d.timing.byYear.slice(0, d.timing.earliest).every((v) => v === 0)).toBe(true);
    expect(d.timing.byYear.slice(0, d.timing.middle + 1).reduce((a, b) => a + b, 0) * 2).toBeGreaterThanOrEqual(d.short);
  });
  it('years paid is the share funded in years; still going runs from 100 to the chance; left is the test\'s own', () => {
    expect(d.yearsPaid).toBe(Math.round(r.coverage * d.years / 10) / 10);
    expect(d.stillGoing[0]).toBe(100);
    expect(d.stillGoing[d.years]).toBeCloseTo(100 - r.ruin.mc, 9);
    expect(d.left.middle).toBeCloseTo(r.terminal.p50, 6);
  });
  it('real history: the stretches and the market data\'s own range (never typed in)', () => {
    const m = dataMeta();
    expect(d.history.stretches).toBe(r.n.hist);
    expect(d.history.short).toBe(Math.round(r.n.hist * r.ruin.hist / 100));
    expect(d.history.from).toBe(+m.start.slice(0, 4));
    expect(d.history.to).toBe(+m.end.slice(0, 4));
    const h = fromHereHtml(d);
    expect(h).toContain('market data runs from');
    expect(h).toContain('data-fh-bars');
    expect(h).not.toMatch(/undefined|NaN|\byou should\b|run-up/i);
  });
});

describe('the ladder of amounts', () => {
  it('five amounts: −20%, −10%, as asked, +10%, +20%', () => {
    expect(ladderStepsOf(30000).map((x) => x.amount)).toEqual([24000, 27000, 30000, 33000, 36000]);
    expect(ladderStepsOf(30000).map((x) => x.pc)).toEqual([-20, -10, 0, 10, 20]);
  });
  it('the plan\'s own steps scaled: every income figure × the factor, nothing else', () => {
    const c = { baseSalary: 30000, incomeSteps: [{ fromAge: 62, amount: 30000 }, { fromAge: 75, amount: 24000 }], targetSchedule: [30000, 30000, 24000], equityMin: 1 };
    expect(scaleIncomeOf(c, 0.9)).toEqual({ baseSalary: 27000, incomeSteps: [{ fromAge: 62, amount: 27000 }, { fromAge: 75, amount: 21600 }], targetSchedule: [27000, 27000, 21600], equityMin: 1 });
  });
  it('the table fills in as runs finish', () => {
    const rows = ladderStepsOf(30000).map((x, i) => ({ ...x, chance: i < 2 ? 90 : null }));
    const h = fromHereLadderHtml(rows, { done: 2 });
    expect(h).toContain('Working: 2 of 5 runs done');
    expect(h).toContain('(as asked)');
    expect((h.match(/…/g) || []).length).toBe(4);   // the working line's, and three rows still running
  });
  it('an amount whose run gave no answer says so in words, never 0%', async () => {
    expect(cannotOf({ reason: 'it costs £282,194 — £17,194 more than the pot' })).toBe('cost');
    expect(cannotOf({ reason: 'no market data' })).toBe('failed');
    expect(cannotOf(null)).toBe('failed');
    expect(cannotRowWords('cost')).toBe('Cannot be bought on these figures');
    expect(cannotRowWords('failed')).toBe('Could not be tested');
    const rows = ladderStepsOf(30000).map((x) => (x.pc > 0 ? { ...x, chance: 0, cannot: 'cost' } : { ...x, chance: 90 }));
    const h = fromHereLadderHtml(rows, { done: 5 });
    const row = (pc) => h.match(new RegExp('<tr[^>]*data-fh-row="' + pc + '"[^>]*>(.*?)</tr>'))[1].replace(/<[^>]+>/g, ' ');
    expect(row(10)).toContain('Cannot be bought on these figures');
    expect(row(20)).toContain('Cannot be bought on these figures');
    expect(row(10)).not.toMatch(/\b0(\.0)?%/);
    expect(row(-10)).not.toContain('Cannot');
    // the searches still count it as 0 (it does not pay in full); the point remembers why, for its row
    const points = [{ f: 1, chance: 90 }];
    const chanceAt = chanceAtOf(points, async () => ({ r: { reason: 'it costs £10 more than the pot' }, p: {} }), { baseSalary: 30000 });
    expect(await chanceAt(1.1)).toBe(0);
    expect(points.find((x) => x.f === 1.1)).toEqual({ f: 1.1, chance: 0, cannot: 'cost' });
    expect(points[0]).toEqual({ f: 1, chance: 90 });
  });
});

// ---- 7.13.0 fix round: three wordings -----------------------------------------------------------------------------------
import { yearsPaidWords } from '../src/ui/fromHereView.js';
import { fromHereStartWords, fromHereCannotWords } from '../src/ui/fromHereUi.js';

describe('From here says it plainly', () => {
  it('years paid: never the full length while any future fell short; "all N years" when none did', () => {
    expect(yearsPaidWords({ years: 29, short: 11, yearsPaidExact: 28.966 })).toBe('28.97 of the 29 years');
    expect(yearsPaidWords({ years: 20, short: 127, yearsPaidExact: 19.38 })).toBe('19.4 of the 20 years');
    expect(yearsPaidWords({ years: 29, short: 0, yearsPaidExact: 29 })).toBe('all 29 years');
  });
  it('when the short ones fell short: "The earliest fell short at age 88; half of them had fallen short by age 94."', () => {
    const d = { years: 35, startAge: 60, endAge: 95, futures: 100, full: 89, short: 11, chance: 89, coverage: 99.5, yearsPaid: 34.8, yearsPaidExact: 34.83,
      timing: { byYear: Array.from({ length: 35 }, (_, i) => (i === 28 ? 5 : i === 34 ? 6 : 0)), earliest: 28, middle: 34, meanLasted: 31.3, ages: { earliest: 88, middle: 94 }, early: false },
      stillGoing: Array.from({ length: 36 }, () => 100), left: null, history: null, cut: false };
    expect(fromHereHtml(d)).toContain('The earliest fell short at age 88; half of them had fallen short by age 94.');
  });
  it('the note over the boxes: a plan still saving says the pension is grown to the stop, then the years from there', () => {
    expect(fromHereStartWords({ atStop: { middle: 428000 }, startAge: 60, yearsLeft: 35 }))
      .toBe('Your pension today is grown to the day work stops, at age 60 (in the middling case, about £428,000); then the test covers the 35 years from that age, to age 95.');
    expect(fromHereStartWords({ startAge: 66, yearsLeft: 29 })).toBe('The pots start from your plan. From age 66, the plan has 29 years left, to age 95.');
  });
  it('(7.29.0) a way that cannot buy the income: the one sentence of every page — the test\'s own reason, and what can be tried', () => {
    expect(fromHereCannotWords({ reason: 'it costs £610,000 — £60,000 more than the pot', wayName: 'Gilt ladder + rotation' }))
      .toBe('Gilt ladder + rotation buys its income with the pension at the start. On these figures, it costs £610,000 — £60,000 more than the pot. So it cannot be bought, and there is no chance to show. You can try a lower income, fewer years or another way of drawing.');
    expect(fromHereCannotWords({ reason: 'buying the whole schedule costs £500,000 — £20,000 more than the pot.' }))
      .toBe('This way of drawing buys its income with the pension at the start. On these figures, buying the whole schedule costs £500,000 — £20,000 more than the pot. So it cannot be bought, and there is no chance to show. You can try a lower income, fewer years or another way of drawing.');
    expect(fromHereCannotWords({ reason: 'no ladder could be priced' })).toBe('No ladder could be priced.');
    expect(fromHereCannotWords({})).toBe('The test could not run on these figures.');
  });
  it('(7.28.1) the page opens on the plan\'s own steps: the first choice in the box, the amount box out of sight until one amount is chosen', () => {
    const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
    const sel = html.slice(html.indexOf('<select id="fhIncomeMode"'), html.indexOf('</select>', html.indexOf('<select id="fhIncomeMode"')));
    expect(sel.indexOf('value="steps"')).toBeGreaterThan(0);
    expect(sel.indexOf('value="steps"')).toBeLessThan(sel.indexOf('value="flat"'));
    expect(html).toContain('id="fhAmountWrap" style="display:none;"');
    const ui = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'fromHereUi.js'), 'utf8');
    expect(ui).toContain("$('fhIncomeMode').value = 'steps'; win.fromHereModeChanged('steps');");
    expect(ui).not.toContain("$('fhIncomeMode').value = 'flat'");
  });
});

describe('From here with one future (a way that pays fixed sums): the Review\'s words, never "1 futures"', () => {
  it('paid in full, from age to age; the ladder says paid in full or falls short', () => {
    const d = { years: 20, startAge: 70, endAge: 90, futures: 1, full: 1, short: 0, chance: 100, coverage: 100, yearsPaid: 20, yearsPaidExact: 20, timing: { byYear: [], earliest: null, middle: null, ages: {}, meanLasted: 0 }, stillGoing: [100, 100], left: { low: 136000, middle: 136000, high: 136000 }, history: null };
    const h = fromHereHtml(d);
    expect(h).toContain('From these figures the plan pays in full for all 20 years, to age 90.');
    expect(h).toContain('it is paid in full or it is not');
    expect(h).not.toMatch(/Of 1 futures|of the futures/);
    const rows = [{ pc: -10, amount: 0, chance: 100 }, { pc: 0, amount: 0, chance: 100 }, { pc: 10, amount: 0, chance: 0 }];
    const lad = fromHereLadderHtml(rows, { done: 3, total: 3, one: true });
    expect(lad).toContain('Paid in full?');
    expect(lad).toContain('Falls short');
    expect(lad).not.toMatch(/\d%<\/td>/);
  });
});

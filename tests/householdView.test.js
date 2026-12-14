/**
 * The Household tab's words and table (household-draw-split.md §4; usability audit §2.10): the headline is unmissable
 * and equals the table; the household verdict comes first; every figure is from the split or the runs; the choices and
 * the limit are there; the Budget's line when the budget is shared. HTML from data, no DOM needed beyond jsdom.
 */
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { householdDrawSplit, comparisonFigures, headlineWords, about } from '../src/services/HouseholdDraw.js';
import { combineHouseholdStrategies } from '../src/services/HouseholdService.js';
import { splitSectionHtml, splitNoneHtml, splitDismissedHtml, splitConfirmHtml, verdictSectionHtml, householdVerdictHtml, timelineSectionHtml, wealthSectionHtml, whatToDoHtml, survivorCareHtml, budgetShareHtml, budgetSharedLineHtml } from '../src/ui/householdView.js';
import { householdIncomeTimeline } from '../src/services/HouseholdService.js';
import { splitChanges } from '../src/services/HouseholdSplitApply.js';
import { splitView } from '../src/answers/plan/household.js';
import { HOUSEHOLD } from '../src/v7/copy/household.js';
import { householdWhyWords } from '../src/reading/sentenceMarks.js';
const fill = (t, x) => String(t).replace(/\{(\w+)\}/g, (m, k) => (x && x[k] != null ? String(x[k]) : m));

const NOW = new Date('2026-10-17T10:00:00Z');
const BANDS = { pa: 12570, brl: 50270, hrl: 125140 };
const stressA = { configured: true, retired: true, currentAge: 64, shapeAgeNow: 64, duration: 28, baseSalary: 64100, equityMin: 600000, bondMin: 250000, cashTarget: 60000, isaBalance: 0, other: 0, isaDrawdownStrategy: 'hold', dbAmount: 6100, dbStartYear: 0, statePension: 11973, statePensionYear: 3, accessMethod: 'drawdown', ...BANDS, strategyId: 'pots-and-valves' };
const stressB = { configured: true, retired: true, currentAge: 59, shapeAgeNow: 59, duration: 33, baseSalary: 0, equityMin: 125000, bondMin: 45000, cashTarget: 15000, isaBalance: 0, other: 0, isaDrawdownStrategy: 'hold', statePension: 11973, statePensionYear: 8, accessMethod: 'ufpls', ...BANDS, strategyId: 'pots-and-valves' };
const split = householdDrawSplit({ settings: stressA, name: 'Alex' }, { settings: stressB, name: 'Sam' }, { now: NOW });
const text = (h) => new JSDOM('<body>' + h + '</body>').window.document.body.textContent.replace(/\s+/g, ' ').trim();
const doc = (h) => new JSDOM('<body>' + h + '</body>').window.document;

/** A strategy result as the worker sends it back (compact), with a per-future read-out for the pooled verdict. */
const mk = (dur, p50start, terminal, ruin) => ({ affordable: true, ruin: { mc: ruin }, terminal: { p50: terminal, p10: terminal / 2 }, n: { mc: 1000 },
  cones: { wealth: { p50: Array.from({ length: dur + 1 }, (_, y) => Math.max(0, p50start - y * (p50start / dur))), p10: Array.from({ length: dur + 1 }, () => 0) } },
  survivedMc: Array.from({ length: 10 }, (_, i) => i % 10 >= ruin / 10), futuresMc: { terminal: Array.from({ length: 10 }, () => terminal), failYear: Array.from({ length: 10 }, (_, i) => (i % 10 >= ruin / 10 ? null : 3)) },
  samples: { wealth: Array.from({ length: 10 }, () => Array.from({ length: dur + 1 }, (_, y) => Math.max(0, p50start - y * (p50start / dur)))) } });
const runs = (() => {
  const own = { rA: mk(28, 910000, 400000, 10), rB: mk(33, 185000, 150000, 0) }, tog = { rA: mk(28, 910000, 700000, 0), rB: mk(33, 185000, 0, 30) };
  return {
    own: { ...own, combined: combineHouseholdStrategies(own.rA, own.rB, { needA: split.needs.own.a, needB: split.needs.own.b, startAgeA: 64, startAgeB: 59 }) },
    together: { ...tog, combined: combineHouseholdStrategies(tog.rA, tog.rB, { needA: split.needs.together.a, needB: split.needs.together.b, startAgeA: 64, startAgeB: 59 }) }
  };
})();
const fig = comparisonFigures(split, runs);

describe('the headline section', () => {
  const html = splitSectionHtml({ split, fig, mode: 'write' });
  const t = text(html);

  // 7.20.0: the full view says the simple view's words, from the one reading (household.js splitView): the headline is the sum
  // of the year table's last column, said over the years it saves; the sentence explaining it is the first saving year's row
  const v = splitView(split, fig, split.names, { dismissed: false, lockedNames: [] }, 'write');
  const yearRows = () => [...doc(html).querySelectorAll('#hhSplitYears tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim()));
  const money = (t) => +String(t).replace(/[£,]/g, '');

  it('leads with the tax saved over the years it saves, as the simple view says it, and why — the first saving year\'s own figures', () => {
    expect(t).toMatch(/^Who draws what /);
    expect(t).toContain(fill(HOUSEHOLD.split.headline, v.headline));
    expect(t).toContain(householdWhyWords(v.why, HOUSEHOLD.split));
    expect(t).not.toMatch(/about £/);
  });

  it('the headline equals the table: its total is the sum of the year table\'s "Tax saved" column; the first-year row is that year\'s', () => {
    const rows = yearRows();
    // (7.21.0) a folded row holds one year's figures for each of its years (data-count); the total is every year added up
    const counts = [...doc(html).querySelectorAll('#hhSplitYears tbody tr')].map((tr) => +(tr.getAttribute('data-count') || 1));
    const total = rows.find((r) => r[0] === HOUSEHOLD.split.years.total);
    const sum = rows.reduce((a, r, i) => (r[0] === HOUSEHOLD.split.years.total ? a : a + money(r[8]) * counts[i]), 0);
    expect(Math.abs(money(total[8]) - sum)).toBeLessThanOrEqual(rows.length);   // each cell rounded to the pound
    expect(t).toContain('Drawing together saves ' + total[8] + ' in tax');
    const first = [...doc(html).querySelectorAll('#hhSplitTable tbody tr')].map((tr) => [...tr.children].map((td) => td.textContent.trim())).find((r) => r[0].startsWith('Tax in '));
    expect(money(first[1]) - money(first[2])).toBeCloseTo(Math.round(split.tax.firstYear.own) - Math.round(split.tax.firstYear.together), -1);
  });

  it('the cost to the smaller pot, each pot at 67/75/90, the count of futures, left at 90, the closing line — in the simple view\'s words', () => {
    expect(t).toContain(fill(v.cost.isCost ? HOUSEHOLD.split.cost : HOUSEHOLD.split.costNone, { small: 'Sam', together: v.cost.together, own: v.cost.own, untilAge: v.untilAge }));
    expect(t).toContain(fill(HOUSEHOLD.split.rows.potA, { name: 'Alex', ages: v.ages }));
    expect(t).toContain(fill(HOUSEHOLD.split.rows.potB, { name: 'Sam', ages: v.ages }));
    const lastsRow = [...doc(html).querySelectorAll('#hhSplitTable tbody tr')].find((tr) => tr.children[0].textContent === HOUSEHOLD.split.rows.lasts);
    expect(lastsRow.children[1].textContent).toBe(v.own.lasts);
    expect(lastsRow.children[2].textContent).toBe(v.together.lasts);
    expect(t).toContain(HOUSEHOLD.split.choice);
  });

  it('the two columns are "As the two plans are written" and "Paid as a couple, tax first" (household-draw-split.md 9.1)', () => {
    const heads = [...doc(html).querySelectorAll('#hhSplitTable thead th')].map((th) => th.textContent);
    expect(heads).toEqual(['', 'As the two plans are written', 'Paid as a couple, tax first']);
    expect(t).not.toMatch(/Each for their own|Drawing together\s*$/);
  });

  it('the limit controls, the two choices, and copies when a plan is locked', () => {
    const d = doc(html);
    expect(d.querySelector('#hhLimitKind option[value="untilAge"]').textContent).toBe('Keep it until an age');   // (7.20.0) the simple view's words
    // the default limit (9.2) shows as chosen; "Draw it faster: no limit" is the fast split, its value the form's 'none' (HouseholdDraw.limitFrom)
    expect(d.querySelector('#hhLimitKind option[value="untilAge"]').selected).toBe(true);
    expect(d.querySelector('#hhLimitKind option[value="none"]').textContent).toBe('Draw it faster: no limit');
    expect(d.querySelector('#hhLimitAge').value).toBe('67');
    expect(d.querySelector('[data-on-click="rerunHouseholdSplit()"]')).toBeTruthy();
    expect(d.querySelector('#hhUseSplit').textContent).toBe('Use this split');
    expect(d.querySelector('#hhKeepAsIs').textContent).toBe('Keep things as they are');
    const copies = text(splitSectionHtml({ split, fig, mode: 'copies', locked: ['Alex'] }));
    expect(copies).toContain('Make copies of both plans with this split');
    expect(copies).toContain('Alex is a locked plan: a locked plan is never changed.');
    expect(text(splitDismissedHtml())).toContain('You chose to keep things as they are');
    expect(doc(splitDismissedHtml()).querySelector('[data-on-click="showHouseholdSplitAgain()"]')).toBeTruthy();
  });

  it('before the runs are in, the headline stands on the split and the table says the figures are coming', () => {
    const early = text(splitSectionHtml({ split, fig: null, mode: 'write', running: true }));
    expect(early).toContain(fill(HOUSEHOLD.split.headline, v.headline));
    expect(early).toContain(HOUSEHOLD.verdict.working);
    expect(early).toContain('…');
  });

  it('the 2028 note and the ladder note appear when they apply', () => {
    const with2028 = householdDrawSplit({ settings: stressA, name: 'Alex' }, { settings: { ...stressB, currentAge: 55, shapeAgeNow: 55, statePensionYear: 12 }, name: 'Sam' }, { now: NOW });
    expect(text(splitSectionHtml({ split: with2028, fig: null }))).toContain('Sam will be 56 on 6 April 2028: take the months up to the 57th birthday in one go before then (or check whether the scheme gives a protected pension age).');
    const ladder = householdDrawSplit({ settings: { ...stressA, strategyId: 'full-il-gilt', strategyParams: { sippTotal: 900000 } }, name: 'Alex' }, { settings: stressB, name: 'Sam' }, { now: NOW });
    expect(text(splitSectionHtml({ split: ladder, fig: null }))).toContain('Alex’s plan is a gilt ladder: the comparison sizes the ladder to the lower draw, as if the rungs not needed were sold today.');
  });

  it('the confirm lists what changes', () => {
    const own = { stressTool: { settings: stressA } }, partner = { stressTool: { settings: stressB } };
    const h = splitConfirmHtml(splitChanges(split, own, partner), 'write');
    expect(text(h)).toContain('Write the split into both plans as their income shape? You can undo this straight afterwards.');
    expect(text(h)).toContain('Alex: £64,100 a year → £32,930 a year from 64');   // Alex below the top of the band, Sam's £23,125 paying the rest
    expect(text(splitConfirmHtml([], 'copies'))).toContain('Your plans stay exactly as they are');
  });

  it('plain English: no "scenario", no "undefined", no "NaN"', () => {
    for (const h of [html, splitDismissedHtml(), verdictSectionHtml({ r: runs.own.combined, ownName: 'Alex', pName: 'Sam' })]) expect(text(h)).not.toMatch(/scenario|undefined|NaN|null/i);
  });
});

describe('the verdict: the household first, each pot second', () => {
  it('says the pooled chance first, then each plan on its own and both as separate plans', () => {
    const r = runs.own.combined;
    const h = verdictSectionHtml({ r, ownName: 'Alex', pName: 'Sam', startsNote: 'Sam\'s plan begins later.' });
    const d = doc(h);
    expect(d.querySelector('#hhHouseholdVerdict').textContent).toContain('The household’s money lasts in');
    expect(d.querySelector('#hhHouseholdVerdict').textContent).toContain('When one plan falls short, the other pays that share; the household falls short only when both have.');
    const rows = [...d.querySelectorAll('tbody tr')].map((tr) => tr.children[0].textContent);
    expect(rows[0]).toContain('The household together');
    expect(rows[1]).toBe('Alex’s plan on its own');   // the simple view's row words (step F6)
    expect(rows[3]).toBe('Both plans, each lasting on its own');
    expect(d.querySelector('#hhStartsNote').textContent).toBe('Sam\'s plan begins later.');
    expect(householdVerdictHtml({ jointSuccess: 0.95, pooled: null })).toContain('On course');
    expect(householdVerdictHtml({ jointSuccess: 0.5, pooled: null })).toContain('At risk');
  });
  it('the other sections render from their data', () => {
    const rows = householdIncomeTimeline(stressA, stressB, null, NOW);
    expect(text(timelineSectionHtml(rows, 'Alex', 'Sam', 2026))).toContain('Where the money comes from, year by year');
    expect(text(wealthSectionHtml(runs.own.combined.potFan, 2026))).toContain('What you would have left, combined');
    expect(whatToDoHtml({ jointSuccess: 0.95, successA: 0.95, successB: 0.99, pooled: { success: 0.95 } }, 'Alex', 'Sam')).toBe('');
    expect(text(whatToDoHtml({ jointSuccess: 0.5, successA: 0.5, successB: 0.99, pooled: null }, 'Alex', 'Sam'))).toContain('The weaker side is Alex');
    const sc = doc(survivorCareHtml('Alex', 'Sam'));
    // (7.21.0) the survivor's boxes are the simple view's, in ages and in its words
    expect(sc.querySelector('#hhSurvWho option[value="b"]').textContent).toBe('Sam');
    expect(sc.querySelector('#hhSurvAtAge').closest('label').textContent).toContain(HOUSEHOLD.fields['survivor.atAge'].label);
    expect(sc.querySelector('#hhSurvSpPassed').value).toBe('');
    expect(sc.querySelector('[data-on-click="runSurvivorUI()"]')).toBeTruthy();
    expect(sc.querySelector('[data-on-click="runCareUI()"]')).toBeTruthy();
  });
});

describe('one budget for the household', () => {
  it('the Household tab says which plan\'s budget is the household\'s and offers the share', () => {
    expect(text(budgetShareHtml({ ownName: 'Alex', pName: 'Sam', sharedFrom: false, sharedTo: false }))).toContain('share this plan\'s budget and Sam\'s plan reads the same lines');
    expect(doc(budgetShareHtml({ ownName: 'Alex', pName: 'Sam' })).querySelector('[data-on-click="shareHouseholdBudget()"]').textContent).toBe('Share this plan\'s budget with Sam');
    expect(text(budgetShareHtml({ ownName: 'Alex', pName: 'Sam', sharedTo: true }))).toContain('This plan\'s budget is the household\'s: Sam\'s plan reads the same budget lines');
    expect(text(budgetShareHtml({ ownName: 'Alex', pName: 'Sam', sharedFrom: true }))).toContain('The household\'s budget is Sam\'s: this plan reads the same budget lines');
  });
  it('the Budget page\'s line', () => {
    expect(text(budgetSharedLineHtml({ sharedFromName: 'Alex' }))).toBe('This is your household\'s budget, shared with Alex: the lines are the same on both plans; your share of who pays is this plan\'s own.');
    expect(text(budgetSharedLineHtml({ sharedToNames: ['Sam'] }))).toContain('shared with Sam');
    expect(budgetSharedLineHtml({})).toBe('');
  });
});

describe('the full view\'s year table for Kim and Sam (7.12.0; 7.20.0: tax years, with each person\'s age): the pots second, a plan that has ended', async () => {
  const { kimSettings, samSettings } = await import('./fixtures/kimAndSam.js');
  const rows = householdIncomeTimeline(kimSettings(), samSettings(), null, new Date(2026, 10, 16, 12));
  const d = doc(timelineSectionHtml(rows, 'Kim', 'Sam', 2026));
  it('the waiting note names the real year; the columns put what the pots find second', () => {
    expect(d.querySelector('#hhWaitingNote').textContent).toBe('To the end of the 2031/32 tax year at least one of you is still waiting for a State Pension: those are the years when the pots do the most work.');
    expect([...d.querySelectorAll('#hhTimeline th')].map((th) => th.textContent)).toEqual(['Tax year', 'Ages', 'From the pots', 'Kim needs', 'Sam needs', 'State Pensions', 'Other income that comes anyway']);
  });
  it('every year is a tax year; 2056/57 reads £4,498 from the pots, Kim\'s plan ended, Sam £16,000, one State Pension £11,502, nothing else', () => {
    for (const tr of d.querySelectorAll('#hhTimeline tbody tr')) expect(tr.firstChild.textContent).toMatch(/^20\d\d\/\d\d$/);
    const r = [...d.querySelector('#hhTimeline tr[data-year="2056/57"]').children].map((td) => td.textContent);
    expect(r).toEqual(['2056/57', '96 / 91', '£4,498', 'plan ended', '£16,000', '£11,502', '£0']);
    expect(d.body.textContent).toContain('After a plan reaches its last age, nothing of that person’s is counted');
  });
});

describe('the full view\'s verdict says the simple view\'s sentences (7.12.0)', async () => {
  const { kimSettings, samSettings } = await import('./fixtures/kimAndSam.js');
  const r = { runs: 1000, jointSuccess: 0.93, successA: 0.97, successB: 0.949, pooled: { success: 0.96, coveredByA: 37, coveredByB: 0, shortA: { n: 0, median: null, earliest: null }, shortB: { n: 37, median: 93, earliest: 87 } } };
  const d = doc(verdictSectionHtml({ r, ownName: 'Kim', pName: 'Sam', setA: kimSettings(), setB: samSettings() }));
  it('until when, whose plan fell short in whose ages, and the figure beside its words', () => {
    expect(d.querySelector('#hhHouseholdVerdict').textContent).toBe('On course together. The household’s money lasts in more than 9 futures out of 10. Each plan is tested until its owner is 95. '
      + 'When one plan falls short, the other pays that share; the household falls short only when both have. In 37 of 1,000 futures Sam’s plan fell short and what Kim’s plan had left paid for it, typically from when Sam is 93 (87 at the earliest).');
    const cells = [...d.querySelectorAll('tbody tr')].map((tr) => [tr.children[0].textContent, tr.children[1].textContent]);
    // (7.20.0) each plan alone is counted to its last age, as its own page counts it; the sentence above says the age and whose
    expect(cells).toEqual([['The household together', 'more than 9 futures out of 10'], ['Kim’s plan on its own, to its last age', 'more than 9 futures out of 10 (97%)'], ['Sam’s plan on its own, to its last age', '9 futures out of 10 (94.9%)'], ['Both plans, each lasting on its own', '9 futures out of 10 (93%)']]);
  });
});

describe('who draws what when nothing would move (7.12.0): said once, in plain words, with no nudge', () => {
  it('a split that does not apply, nothing moved and no faster split: the sentence, and no limit box', () => {
    const none = { names: { a: 'Kim', b: 'Sam' }, smaller: 'b', applies: false, unchanged: true, limitDefaulted: true, fast: null, saving: { year: 0, until: 0 }, untilAge: 67 };
    const h = splitNoneHtml({ split: none });
    expect(text(h)).toContain('As the two plans are written, moving drawing from one pension to the other would not cut the tax you pay between you.');
    expect(h).not.toContain('<select');
  });
});

/**
 * 7.30.0: what you take from your pension, a stated fact beside the plan; and a sale after a fall, as a try. The rules, one by
 * one (the runs through the real engine are tests/whatYouTake.slow.test.js; nothing new where nothing is said is
 * tests/whatYouTake.identity.slow.test.js):
 *   1. the statement made whole and checked (services/TakingNow.js): in force, malformed, past its last tax year, typed
 *   2. where it may be written: the one key and nothing with it, on a locked plan too; never on a closed one; the tab and the
 *      store refuse the same writes (services/LockedPlanGuard.js)
 *   3. carried or dropped: a copy, close-and-carry-on, a download, an opened file, the upgrade
 *   4. the block's words (src/ui/reviewView.js): the form, its refusals, the kept line, the rows, the sentences, how it was
 *      counted, the try; every data-on-* parsed; In short
 *   5. the engine worker lays `pensionDraw` on the engine's plan as it lays `held`
 * Every person and figure here is made up.
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
vi.mock('../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { takingShapeOf, takingNowOf, takingCheckOf, takingPatchOf, takingRemovePatch, takingCarriedOf, takingYearsOf, taxYearOfDay, pensionDrawOf, levelBuysOf, TAKING_ROOT } from '../src/services/TakingNow.js';
import { takingWriteRefusal, takingTabRefusal, lockedPlanWriteRefusal, writeNeedsGuard } from '../src/services/LockedPlanGuard.js';
import { FROZEN_WHEN_CLOSED } from '../src/services/PlanClosed.js';
import { successorOf, closeWrite } from '../src/services/PlanClose.js';
import { copyOf } from '../src/services/PlanCopy.js';
import { planExportJson } from '../src/services/PlanExport.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateWhole } from '../src/storage/upToDate.js';
import { applyPatch } from '../src/answers/plan/about.js';
import { SCHEMA_VERSION } from '../src/storage/schema.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { takeDrawOf, blockOf, heldSideOf, tryYearsOf, TRY_YEARS } from '../src/ui/heldTest.js';
import { takeFormHtml, tryFormHtml, heldTestHtml, takeShortLine, takeCountSentence, fallCountSentence, takeBesideSentence, fallDoesSentence, takeCountedLines, takeAmountWords, takeRowLabel, heldTitleOf, sectionsOf,
  TAKE_LINE, TAKE_PROBLEMS, TAKE_BUTTONS, TAKE_TITLE, FALL_TITLE, FALL_LINE, FALL_RULE_LINE, COUNTED_HEAD, HELD_COUNTED_HEAD, HELD_REST_SENTENCE, TAKE_REST_SENTENCE, takeKeptNote } from '../src/ui/reviewView.js';
import { handlersOf } from './helpers/handlers.js';

const KEPT = { monthly: 3000, rises: 'prices', untilTaxYear: 2029, saidOn: '2026-09-30', writtenAt: '2026-09-30T11:00:00.000Z' };
const YEARS = { thisTaxYear: 2026, lastTaxYear: 2052 };

describe('1. the statement made whole and checked', () => {
  it('in force from the day it is kept to the end of its last tax year; malformed reads as nothing said, never repaired', () => {
    expect(takingShapeOf(KEPT)).toEqual(KEPT);
    for (const bad of [{ ...KEPT, monthly: '3000' }, { ...KEPT, monthly: 0 }, { ...KEPT, monthly: -5 }, { ...KEPT, monthly: NaN }, { ...KEPT, rises: 'cpi' }, { ...KEPT, untilTaxYear: 2029.5 },
      { ...KEPT, untilTaxYear: '2029' }, { ...KEPT, saidOn: '30/09/2026' }, null, [], 'x']) expect(takingShapeOf(bad), JSON.stringify(bad)).toBe(null);
    const plan = { [TAKING_ROOT]: KEPT };
    expect(takingNowOf(plan, { today: '2026-09-30' })).toEqual(KEPT);
    expect(takingNowOf(plan, { today: '2030-04-05' })).toEqual(KEPT);   // the last day of 2029/30
    expect(takingNowOf(plan, { today: '2030-04-06' })).toBe(null);      // past its last tax year
    expect(takingNowOf({ takingNow: null }, { today: '2026-09-30' })).toBe(null);
    expect(takingNowOf({}, { today: '2026-09-30' })).toBe(null);
    expect(takingNowOf({ takingNow: { ...KEPT, rises: 'sometimes' } }, { today: '2026-09-30' })).toBe(null);
    expect(taxYearOfDay('2027-04-05')).toBe(2026); expect(taxYearOfDay('2027-04-06')).toBe(2027);
  });
  it('what is typed: refused beside the box in plain words (empty, zero, a year outside the plan), else made whole', () => {
    expect(takingCheckOf({ monthly: '', untilTaxYear: 2029 }, YEARS)).toEqual({ ok: false, problems: { monthly: 'empty' } });
    expect(takingCheckOf({ monthly: 'abc', untilTaxYear: 2029 }, YEARS)).toEqual({ ok: false, problems: { monthly: 'empty' } });
    expect(takingCheckOf({ monthly: '0', untilTaxYear: 2029 }, YEARS)).toEqual({ ok: false, problems: { monthly: 'zero' } });
    expect(takingCheckOf({ monthly: '3000', untilTaxYear: 2053 }, YEARS)).toEqual({ ok: false, problems: { until: 'outside' } });
    expect(takingCheckOf({ monthly: '3000', untilTaxYear: 2025 }, YEARS)).toEqual({ ok: false, problems: { until: 'outside' } });
    expect(takingCheckOf({ monthly: '£3,000', rises: 'none', untilTaxYear: '2029' }, YEARS)).toEqual({ ok: true, said: { monthly: 3000, rises: 'none', untilTaxYear: 2029 } });
    expect(takingCheckOf({ monthly: 2388.5, untilTaxYear: 2026 }, YEARS).said).toEqual({ monthly: 2388.5, rises: 'prices', untilTaxYear: 2026 });
    expect(takingYearsOf(YEARS)).toHaveLength(27);
    for (const k of Object.values(TAKE_PROBLEMS)) expect(k).not.toMatch(/should|must/i);
  });
  it('the patch to keep it writes the one key, dated by the planner\'s day; the patch to remove it writes null', () => {
    const P = takingPatchOf({ monthly: '3000', rises: 'prices', untilTaxYear: 2029 }, { today: '2026-09-30', now: new Date('2026-09-30T11:00:00.000Z'), ...YEARS });
    expect(P).toEqual({ ok: true, patch: { takingNow: KEPT } });
    expect(takingPatchOf({ monthly: '0', untilTaxYear: 2029 }, { today: '2026-09-30', now: new Date(), ...YEARS }).ok).toBe(false);
    expect(() => takingPatchOf({ monthly: 1, untilTaxYear: 2029 }, { now: new Date(), ...YEARS })).toThrow();
    expect(takingRemovePatch()).toEqual({ takingNow: null });
    expect(pensionDrawOf(KEPT)).toEqual({ monthly: 3000, rises: 'prices', untilTaxYear: 2029 });
  });
  it('kept the same in pounds: 2.5% less each year (the ladder engines\' figure); in the plan\'s money: ÷ prices since its first year', () => {
    expect(Math.round(levelBuysOf(3000, 3))).toBe(2786);
    expect(takeDrawOf(KEPT, 1.0816).monthly).toBeCloseTo(3000 / 1.0816, 9);
    expect(takeDrawOf(KEPT, 1)).toEqual({ monthly: 3000, rises: 'prices', untilTaxYear: 2029 });
  });
  it('neither the saved-plan version nor the engine version moves', () => {
    expect(SCHEMA_VERSION).toBe(4);
    expect(ENGINE_VERSION).toBe('6.53.0');   // 6.43.0 came with 7.34.0 (src/strategies/version.js), not with this change
  });
});

// a made-up locked plan with recorded months, brought up to date, and the close of it
const DAY = new Date(2026, 11, 15, 12);
const running = () => { const raw = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'stored', 'v0', 'locked-with-months.json'), 'utf8')); return { id: raw.id, ...upToDateWhole(raw, { now: DAY }).whole }; };

describe('2. where it may be written', () => {
  it('the one key, with nothing but the stamp; on a locked plan too, tab and store alike', () => {
    const plan = running();
    expect(plan.decisionTool.settings.locked).toBe(true);
    const writes = [
      [{ takingNow: KEPT }, null], [{ takingNow: KEPT, lastModified: 'x' }, null], [{ takingNow: null }, null],
      [{ takingNow: KEPT, holdings: [] }, ['holdings']], [{ takingNow: KEPT, 'stressTool.settings.baseSalary': 1 }, ['stressTool.settings.baseSalary']],
      [{ 'takingNow.monthly': 1, heldNow: null }, ['heldNow', 'takingNow.monthly']],   // only whole: a part of it is refused too
      [{ 'takingNow.monthly': 1 }, ['takingNow.monthly']]
    ];
    for (const [data, bad] of writes) {
      expect(takingWriteRefusal(data), JSON.stringify(data)).toEqual(bad);
      const tab = takingTabRefusal(plan, data), store = lockedPlanWriteRefusal(plan, data, {});
      expect(!!tab, 'tab ' + JSON.stringify(data)).toBe(!!bad);
      expect(!!store, 'store ' + JSON.stringify(data)).toBe(!!bad);
      expect(writeNeedsGuard(plan, data)).toBe(true);
    }
    expect(takingWriteRefusal({ holdings: [] })).toBe(null);   // a write without it is not this rule's
  });
  it('a closed plan keeps it as it was: the tab and the store refuse a change, and agree', () => {
    expect(FROZEN_WHEN_CLOSED).toContain('takingNow');
    const plan = running();
    const closed = applyPatch(plan, closeWrite(plan, { month: '2026-11', nextPlanId: 'NextJo001', now: DAY }));
    for (const data of [{ takingNow: KEPT }, { takingNow: { ...KEPT, monthly: 2000 } }]) {
      expect(takingTabRefusal(closed, data)).toEqual(['takingNow']);
      expect(lockedPlanWriteRefusal(closed, data, {})).toEqual(['takingNow']);
    }
    const said = { ...closed, takingNow: KEPT };
    expect(takingTabRefusal(said, { takingNow: null })).toEqual(['takingNow']);
    expect(lockedPlanWriteRefusal(said, { takingNow: null }, {})).toEqual(['takingNow']);
    expect(takingTabRefusal(said, { takingNow: KEPT })).toBe(null);   // the same statement again changes nothing
  });
});

describe('3. carried or dropped', () => {
  const said = () => ({ ...running(), takingNow: KEPT });
  it('a copy, a download, an opened file (a copy by the copy\'s rules) and the upgrade carry it as it is', () => {
    const p = said();
    expect(copyOf(p, 'Jo — a copy', { now: DAY }).takingNow).toEqual(KEPT);
    expect(copyOf(p, 'Jo (opened)', { carryHistory: true, now: DAY }).takingNow).toEqual(KEPT);
    expect(JSON.parse(planExportJson(p)).takingNow).toEqual(KEPT);
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'stored', 'v0', 'locked-with-months.json'), 'utf8'));
    expect(upgradeScenario({ ...raw, takingNow: KEPT }, { now: DAY }).scenario.takingNow).toEqual(KEPT);
    expect(upToDateWhole({ ...raw, takingNow: KEPT }, { now: DAY }).whole.takingNow).toEqual(KEPT);
    // an absent key means nothing said: no plan without it is changed by the upgrade
    expect('takingNow' in upgradeScenario(raw, { now: DAY }).scenario).toBe(false);
    expect('takingNow' in upToDateWhole(raw, { now: DAY }).whole).toBe(false);
  });
  it('close and carry on: carried when its last tax year is not before the new plan\'s first, else dropped', () => {
    expect(takingCarriedOf(KEPT, 2029)).toEqual(KEPT);
    expect(takingCarriedOf(KEPT, 2030)).toBe(null);
    expect(takingCarriedOf({ ...KEPT, rises: 'x' }, 2026)).toBe(null);
    const p = said();
    const next = successorOf(p, { month: '2026-11', name: 'Jo — carried on', now: DAY });
    expect(next.takingNow).toEqual(KEPT);   // its first tax year is 2026/27, the statement runs to 2029/30
    const early = successorOf({ ...p, takingNow: { ...KEPT, untilTaxYear: 2025 } }, { month: '2026-11', name: 'Jo — carried on', now: DAY });
    expect('takingNow' in early).toBe(false);
    expect('takingNow' in successorOf(running(), { month: '2026-11', name: 'Jo — carried on', now: DAY })).toBe(false);
  });
});

// the block's words, on made-up sides
const side = (o) => ({ futures: 1000, full: 1000, short: 0, chance: 100, one: false, left: { low: 1, middle: 118000, high: 3 }, endAge: 95, failYears: [], ...o });
const PLAN_SIDE = side({});
const TAKE_SIDE = side({ full: 976, short: 24, chance: 97.6, left: { middle: 361000 }, failYears: [{ taxYear: 2044, n: 10 }, { taxYear: 2048, n: 14 }] });
const FALL_SIDE = side({ full: 987, short: 13, chance: 98.7, left: { middle: 361000 } });
const K = (o = {}) => ({ side: TAKE_SIDE, said: { monthly: 3000, rises: 'prices', untilTaxYear: 2029 }, planMonthly: 2388.5, differs: false, assumes: ['ladderPricedAsWay', 'cashHoldsValue', 'drawnMonthly', 'drawInPounds'], factor: 1.0816, firstTaxYear: 2024, levelYears: 3, ...o });
const FA = (o = {}) => ({ side: FALL_SIDE, sale: { from: 'high', fall: 30, lastYears: 5 }, rotation: true, soldTaxYears: [2048, 2049, 2050, 2051, 2052], triggered: 0.713, over: 'take', assumes: ['saleOnFall'], ...o });
const T = (o = {}) => ({ state: 'done', otherAs: null, hasOther: false, plan: PLAN_SIDE, held: null, said: [], assumes: ['ladderPricedAsWay', 'cashHoldsValue'], ladderShare: null, cashYears: false, outside: { cash: 100000 }, take: K(), fall: null, ...o });

describe('4. the block\'s words', () => {
  it('the form: the quiet line, the boxes, the two buttons; refusals beside the box; every data-on-* parsed', () => {
    const rv = { take: { years: [2026, 2027, 2028, 2029], kept: null, mode: 'form', open: false, draft: { monthly: '2389', rises: 'prices', until: '2026' }, problems: null } };
    const h = takeFormHtml(rv);
    expect(h).toContain('<summary>' + TAKE_LINE + '</summary>');
    expect(h).toContain('value="2389"');
    expect(h).not.toContain(' open');
    expect([...handlersOf(h)].sort()).toEqual(['reviewTakeKeep', 'reviewTakeTest']);
    expect(h).toContain(TAKE_BUTTONS.test); expect(h).toContain(TAKE_BUTTONS.keep);
    expect(h).not.toMatch(/you should/i);
    const bad = takeFormHtml({ take: { ...rv.take, problems: { monthly: 'zero', until: 'outside' } } });
    expect(bad).toContain(TAKE_PROBLEMS.zero); expect(bad).toContain(TAKE_PROBLEMS.outside);
    expect(bad).toContain('aria-invalid="true"');
  });
  it('kept: what is kept, the day, Change and Stop using this', () => {
    const h = takeFormHtml({ take: { years: [2026], kept: KEPT, mode: 'kept', open: true, draft: {} } });
    expect(h).toContain('You take £3,000 a month before tax from your pension, rising with prices each year, until the end of tax year 2029/30.');
    expect(h).toContain(takeKeptNote('2026-09-30'));
    expect(takeKeptNote('2026-12-16')).toBe('Kept on 16 December 2026. It is tested each time you open this page.');
    expect([...handlersOf(h)].sort()).toEqual(['reviewTakeChange', 'reviewTakeStop']);
    expect(h).toContain(' open');
  });
  it('the try: only the years the plan can sell; its one handler', () => {
    const rv = { tryFall: { years: [2, 5], falls: [20, 30, 40], from: ['high', 'start'], draft: null, open: false } };
    const h = tryFormHtml(rv);
    expect(h).toContain('<summary>' + FALL_LINE + '</summary>');
    expect([...handlersOf(h)]).toEqual(['reviewTryFall']);
    expect(h).toContain('<option value="5" selected>5</option>');
    expect(h).not.toContain('value="10"');
    expect(tryFormHtml({ tryFall: { ...rv.tryFall, years: [] } })).toBe('');
    const plan = { plan: { years: [{ Y: 2026, from: 'cash', need: 1 }, { Y: 2027, from: 'cash', need: 1 }, { Y: 2028, from: 'r', need: 1 }, { Y: 2029, from: 'r', need: 1 }, { Y: 2030, from: 'none', need: 0 }, { Y: 2031, from: 'r', need: 1 }] } };
    expect(tryYearsOf(plan, null, 2026)).toBe(3);
    expect(tryYearsOf(plan, [{ year: 2028, pays: 5 }], 2026)).toBe(1);
    expect(TRY_YEARS.filter((n) => n <= tryYearsOf(plan, null, 2026))).toEqual([2]);
  });
  it('the rows: the plan\'s, the take row (as the plan holds it, or as you hold it), the fall row; the sentences', () => {
    const t = T({ fall: FA() });
    const h = heldTestHtml(t);
    expect(h).toContain('As your plan holds it, taking £3,000 a month until 2029/30');
    expect(takeRowLabel(K({ differs: true }))).toBe('As you hold it and take it: £3,000 a month until 2029/30');
    expect(takeAmountWords({ monthly: 3000, rises: 'none', untilTaxYear: 2029 })).toBe('£3,000 a month, the same in pounds, until 2029/30');
    expect(h).toContain('976 of 1,000 (97.6%)');
    // (7.32.0) the take row is set beside the page's answer: as your plan holds it here (no held row), taking what it sets out
    expect(takeCountSentence(t, 1000)).toBe('Taking £3,000 a month until 2029/30, 24 more futures in 1,000 fall short than as your plan holds it, taking what your plan sets out.');
    expect(takeCountSentence(T({ take: K({ differs: true }) }), 1000)).toMatch(/^Taking £3,000 a month until 2029\/30, 24 more futures in 1,000 fall short than as your plan holds it/);
    expect(h).toContain('Of the 24 futures that fall short taking it, the earliest first falls short in 2044/45, and half have fallen short by 2048/49.');
    expect(takeBesideSentence(K())).toBe('Your plan sets out £2,389 a month before tax from your pension this tax year; this row takes £3,000 a month until 2029/30, then your plan’s amounts.');
    expect(takeBesideSentence(K({ planMonthly: null }))).toBe('This row takes £3,000 a month until 2029/30, then your plan’s amounts.');
    expect(fallCountSentence(t, 1000)).toBe('After a fall, with the sale, 11 fewer futures in 1,000 fall short than without the sale.');
    expect(fallDoesSentence(FA(), 1000)).toBe('If shares fall 30% from their high, the rungs that pay 2048/49 to 2052/53 are sold and the money put in shares: after the sale those years are paid from shares. The sale is never bought back. In 713 of 1,000 futures shares fall that far.');
    expect(fallDoesSentence(FA({ soldTaxYears: [] }), 1000)).toMatch(/^None of your ladder’s years can be sold this way/);
    expect(h).toContain(FALL_RULE_LINE);
    expect(heldTestHtml(T({ fall: FA({ rotation: false }) }))).not.toContain(FALL_RULE_LINE);
    expect(h).toContain('<h3 class="rv-sub">' + COUNTED_HEAD + '</h3>');
    // (7.32.0) the rest sentence says the page is on what you hold; a page not tested on what is held has no such sentence
    expect(h).not.toContain(HELD_REST_SENTENCE); expect(h).toContain(TAKE_REST_SENTENCE);
    expect(heldTestHtml({ ...t, onHeld: true })).toContain(HELD_REST_SENTENCE);
    expect([...handlersOf(h)]).toEqual([]);
    expect(h).not.toMatch(/you should|undefined|NaN/i);
  });
  it('how it was counted: from the runs\' own assumes, worded for a person; kept the same in pounds in one figure', () => {
    const lines = takeCountedLines(T({ take: K({ assumes: ['ladderPricedAsWay', 'cashHoldsValue', 'drawInPounds', 'drawLevelAt2_5', 'rungSurplusToCash'], said: { monthly: 3000, rises: 'none', untilTaxYear: 2029 } }), fall: FA() }));
    const by = Object.fromEntries(lines.map((l) => [l.k, l.text]));
    expect(by.drawInPounds).toBe('For the tax years you name, your pension pays what you take, whatever your plan’s steps say; after 2029/30, your plan’s own amounts.');
    expect(by.drawOnTop).toMatch(/State Pension and any other income are counted on top/);
    expect(by.drawLevel).toBe('Kept the same in pounds, it is counted as buying 2.5% less each year: by 2029/30, £3,000 a month buys what £2,786 does today.');
    expect(by.drawMoney).toBe('Your plan counts in the prices of its first tax year (2024/25), so £3,000 a month in today’s money is counted as £2,774 a month in those prices.');
    expect(by.rungSurplusToCash).toBeTruthy();
    expect(by.saleOnFall).toBeTruthy();
    expect(takeCountedLines(T({ take: K({ factor: 1 }) })).map((l) => l.k)).not.toContain('drawMoney');
  });
  it('7.28.0\'s block is unchanged where nothing is taken and nothing tried (its heading too)', () => {
    const held = side({ full: 987, short: 13 });
    const t = { state: 'done', otherAs: 'gold', hasOther: false, plan: PLAN_SIDE, held, said: ['giltsAsPlanLadder'], assumes: ['ladderPricedAsWay'], ladderShare: null, cashYears: false, outside: { cash: 1 } };
    const h = heldTestHtml(t);
    expect(h).toContain(HELD_COUNTED_HEAD); expect(h).not.toContain(COUNTED_HEAD + '<');
    expect(h).not.toContain(TAKE_REST_SENTENCE);
    expect(blockOf({ heldT: t, lasts: null, firstTaxYear: 2026 })).toEqual(t);
  });
  it('an amount kept is the answer: every sentence says the two counts the right way round, and the try sits under the answer', () => {
    // the page's own count is on the amount kept (932 short); the take row is the plan's own amounts (889 short)
    const answer = side({ full: 68, short: 932, chance: 6.8, failYears: [{ taxYear: 2028, n: 500 }, { taxYear: 2029, n: 432 }] });
    const setOut = side({ full: 111, short: 889, chance: 11.1, failYears: [{ taxYear: 2029, n: 889 }] });
    const kept = K({ side: setOut, planAmounts: true, said: { monthly: 1900, rises: 'none', untilTaxYear: 2029 } });
    const t = T({ plan: answer, onHeld: true, take: kept });
    expect(takeShortLine(t)).toBe('Taking £1,900 a month, the same in pounds, until 2029/30, your plan pays in full in 68 of 1,000 futures; taking what it sets out, 111.');
    expect(takeCountSentence(t, 1000)).toBe('If you took what your plan sets out, 43 fewer futures in 1,000 fall short than taking £1,900 a month, the same in pounds, until 2029/30.');
    const h = heldTestHtml(t);
    expect(h).toContain('Of the 889 futures that fall short taking what your plan sets out, half or more first fall short in 2029/30, the earliest year any does.');
    expect(h).not.toContain('fall short taking it');
    // the try was run on the amount kept: its sentence is against the answer, and its row is the answer's next row
    const fall = side({ full: 60, short: 940, chance: 6 });
    const tf = T({ plan: answer, onHeld: true, take: kept, fall: FA({ side: fall }) });
    expect(fallCountSentence(tf, 1000)).toBe('After a fall, with the sale, 8 more futures in 1,000 fall short than without the sale.');
    const rows = [...heldTestHtml(tf).matchAll(/data-rv-held-test-row="([a-z]+)"/g)].map((m) => m[1]);
    expect(rows).toEqual(['plan', 'fall', 'take']);
    // a typed amount, tested and not kept, reads as before
    expect([...heldTestHtml(T({ fall: FA() })).matchAll(/data-rv-held-test-row="([a-z]+)"/g)].map((m) => m[1])).toEqual(['plan', 'take', 'fall']);
  });
  it('In short gains the take row\'s count when it differs from the plan\'s; the section is titled by what it tests', () => {
    expect(takeShortLine(T())).toBe('Taking £3,000 a month until 2029/30, your plan pays in full in 976 of 1,000 futures; taking what it sets out, 1,000.');
    expect(takeShortLine(T({ take: K({ side: PLAN_SIDE }) }))).toBe(null);
    expect(heldTitleOf({ heldTest: T() })).toBe(TAKE_TITLE);
    expect(heldTitleOf({ heldTest: T({ take: null, fall: FA({ over: 'plan' }) }) })).toBe(FALL_TITLE);
    expect(heldTitleOf({ heldVsPlan: { differs: true }, heldTest: T() })).toBe('What you hold and what your plan holds');
    const rv = { today: '2026-09-30', phase: 'drawing', heldTest: T(), lasts: { futures: 1000, full: 1000, short: 0, chance: 100, endAge: 95, startAge: 63, years: 32, timing: { byYear: [] } } };
    const short = sectionsOf(rv).find((x) => x.id === 'short');
    expect(short && short.html).toContain('data-rv-s="take"');
    expect(sectionsOf(rv).find((x) => x.id === 'held').title).toBe(TAKE_TITLE);
  });
  it('a side with one future counts as every future of the others (the full ladder, with a try that moves with markets)', () => {
    const one = side({ futures: 1, full: 1, one: true });
    const h = heldTestHtml(T({ plan: one, take: K({ side: one }), fall: FA({ side: side({ full: 1000 }), over: 'take' }) }));
    expect(h).toContain('1,000 of 1,000 (100%)');
    expect(blockOf({ lasts: null, take: { run: { r: { assumes: ['drawInPounds'] }, lasts: null }, said: KEPT, planMonthly: null }, firstTaxYear: 2026 }).take.levelYears).toBe(3);
    expect(heldSideOf(null)).toBe(null);
  });
});

describe('5. the engine worker lays what is taken on the engine\'s plan, as it lays what is held', () => {
  let handle;
  const posted = [];
  beforeAll(async () => {
    globalThis.self = { postMessage: (m) => posted.push(m) };
    await import('../src/workers/engineWorker.js');
    handle = globalThis.self.onmessage;
  });
  it('with `pensionDraw` the run says it drew in pounds; without, the run is the plan\'s own', async () => {
    const plan = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', '13-stopped-drawing-since.json'), 'utf8'));
    const settings = { ...plan.stressTool.settings, strategyId: 'full-il-gilt', mcRuns: 20 };
    const now = '2026-09-30T11:00:00.000Z';
    posted.length = 0;
    await handle({ data: { id: 1, type: 'strategy', payload: { settings, strategyId: 'full-il-gilt', now, pensionDraw: { monthly: 2000, rises: 'prices', untilTaxYear: 2027 } } } });
    await handle({ data: { id: 2, type: 'strategy', payload: { settings, strategyId: 'full-il-gilt', now } } });
    const a = posted.find((m) => m.id === 1), b = posted.find((m) => m.id === 2);
    expect(a.error).toBeUndefined(); expect(b.error).toBeUndefined();
    expect(a.result.r.assumes).toEqual(expect.arrayContaining(['drawInPounds']));
    expect(b.result.r.assumes).toBeUndefined();
    expect(a.result.p.pensionDraw).toBeUndefined();   // the plan handed back is the plan's own
  });
});

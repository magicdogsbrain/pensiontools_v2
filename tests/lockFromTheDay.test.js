/**
 * A lock priced from the day it is made (7.32.0, src/reading/lockFromToday.js). Kim (made up: tests/helpers/kimLock.js) is in her
 * plan's first tax year, 2026/27, on the full index-linked gilt ladder, with April to November recorded; she locks on 14 December
 * 2026, when four payments of the year are left. The lock prices her plan on the copy every page tests it on that day, writes down
 * what it priced, and changes nothing she will be paid. A ladder that today's figures cannot buy is refused in the one sentence
 * every page says it in. Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { at } from './helpers/joOneAnswer.js';
import { kimBeforeLock, kimDraft, lockKim, kimMonth, KIM_LOCK } from './helpers/kimLock.js';
import { asRead } from './helpers/joOneAnswer.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { lockedShortOf } from '../src/services/PlanCommit.js';
import { pricedWords, pricedTableWords, lockRunSettingsOf } from '../src/reading/lockFromToday.js';
import { lockRefusalWords, lockCannotWords, LOCK_NOT_LOCKED, installLockFromStress } from '../src/ui/lockFromStressUi.js';
import { lockFitWords } from '../src/ui/plannerWords.js';
import { fromHereCannotWords } from '../src/ui/fromHereUi.js';
import { testTodayAnswerOf } from '../src/ui/testTodayView.js';
import { planDocumentHtml, lockedShortTodayHtml } from '../src/ui/components/PlanDocumentView.js';
import { lockFitOf } from '../src/services/PlanCommit.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { SCHEMA_VERSION } from '../src/storage/schema.js';

const MC = 80, STRIDE = 24;
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** What every page tests on the day: the test today's copy, run once at this file's futures. */
function today(plan, now = KIM_LOCK) {
  return at(now, () => {
    const T = testTodayOf(plan, contextFor(plan, { now }));
    const p = enginePlanOf({ settings: T.settings, now: now.toISOString() }); p.mcRuns = MC; p.stride = STRIDE;
    const one = plainRun({ p, r: stressTestStrategy(T.settings.strategyId, p) });
    return { T, one, a: testTodayAnswerOf(T, one, { wayName: '' }) };
  });
}

const KIM = kimBeforeLock();
const BEFORE = today(KIM);
const L = lockKim(KIM);
const DOC = L.plan.planDocument;

describe('Kim locks in December, part-way through her first tax year', () => {
  it('she is in her drawing years: the lock is priced from the day, on the copy every page tests', () => {
    expect(BEFORE.T.drawing).toBe(true);
    expect(L.run.basis.fromToday).toBe(true);
    const R = at(KIM_LOCK, () => lockRunSettingsOf(KIM, { now: KIM_LOCK }));
    expect(R.fromToday).toBe(true);
    expect(JSON.stringify(R.settings)).toBe(JSON.stringify(BEFORE.T.settings));
  });
  it('not refused; the document\'s price is the from-today price to the pound; no "cost more than its pots" line', () => {
    expect(L.P.ok).toBe(true);
    expect(lockFitOf(L.run)).toBeNull();
    expect(Math.round(DOC.strategy.r.plan.total)).toBe(Math.round(BEFORE.one.r.plan.total));
    expect(DOC.strategy.p.pot).toBe(BEFORE.one.p.pot);
    expect(DOC.strategy.p.year0Months).toBe(4);
    expect(DOC.strategy.p.durationYears).toBe(BEFORE.one.p.durationYears);
    expect(lockedShortOf(DOC)).toBeNull();
    expect(lockedShortTodayHtml(DOC, BEFORE.a)).toBe('');
    expect(text(planDocumentHtml(DOC, {}))).not.toMatch(/cost .* more than its pots/);
  });
  it('the document says what it priced, and its year-by-year table accounts for the first year as part of a year', () => {
    expect(DOC.priced).toEqual({ on: '2026-12-14', taxYear: 2026, from: '2026-12', months: 4, yearsAfter: 27, cadence: 'monthly', taken: { months: 8, amount: 16000 } });
    // (the lock on what is held) she said what she holds that morning, so her plan was tested on it and the document records it
    // (`heldAtLock`): it was tested that day, nothing was priced as bought (tests/lockOnWhatIsHeld.test.js)
    expect(DOC.heldAtLock).toBeTruthy();
    expect(pricedWords(DOC)).toBe('Tested on 14 December 2026 for the 4 payments left in 2026/27 and the 27 years after.');
    expect(pricedTableWords(DOC)).toBe('The first row is part of 2026/27: the 4 months from December 2026 to March 2027. Before then, your records show £16,000 taken from your pension before tax in 2026/27, in the 8 months recorded.');
    const html = text(planDocumentHtml(DOC, {}));
    expect(html).toContain(pricedWords(DOC));
    expect(html).toContain(pricedTableWords(DOC));
    expect(DOC.timeline[0]).toMatchObject({ y: 0, taxYear: '2026/27', gross: 8000, contract: 8000, cashYear: true });
    expect(DOC.timeline[1]).toMatchObject({ y: 1, taxYear: '2027/28', gross: 24000 });
  });
  it('every page\'s answer after the lock equals the answer before it: the lock changed nothing she will be paid', () => {
    const AFTER = today(L.plan);
    expect(AFTER.T.drawing).toBe(true);
    expect(AFTER.one.p.pot).toBe(BEFORE.one.p.pot);
    expect(AFTER.one.p.year0Months).toBe(BEFORE.one.p.year0Months);
    expect(AFTER.one.p.durationYears).toBe(BEFORE.one.p.durationYears);
    expect(Math.round(AFTER.one.r.plan.total)).toBe(Math.round(BEFORE.one.r.plan.total));
    expect(AFTER.one.r.ruin).toEqual(BEFORE.one.r.ruin);
    expect(AFTER.a.sentence).toBe(BEFORE.a.sentence);
    // where the figures come from, said truly on both sides: what she said she holds that morning (never "your record")
    expect(BEFORE.a.hint).toContain('on what you hold, from what you said you hold on 14 December 2026');
    // the lock keeps her statement's classes (HeldToday: a lock priced on a statement reads its classes), so the plan is still
    // tested on what she holds and says so in the same words
    expect(AFTER.T.held && AFTER.T.held.V.held.amounts).toEqual(BEFORE.T.held.V.held.amounts);
    expect(AFTER.a.hint).toBe(BEFORE.a.hint);
  });
  it('a month recorded after the lock agrees with the document: what the plan pays, the payments left, the cash years', () => {
    const M = kimMonth(L.plan, { total: 540000, cash: 22000, isa: 0 }, { now: new Date(2026, 11, 20, 12), month: '2026-12' });
    const perMonth = DOC.timeline[0].gross / DOC.priced.months;
    expect(M.record.sipp).toBe(perMonth);
    expect(M.decision.strategyOverlay.floorMonthly).toBe(perMonth);
    const note = M.decision.strategyOverlay.note;
    expect(note).toContain('The plan pays £2,000 a month before tax from your pension (£24,000 a year)');
    expect(note).toContain('In 2026/27 that is 4 payments, December 2026 to March 2027: £8,000.');
    // the cash years: the document's first rung is 2028/29 (its rows 0 and 1 are cash years); the month says the same
    const firstRung = DOC.timeline.find((x) => !x.cashYear);
    expect(firstRung.taxYear).toBe('2028/29');
    expect(note).toContain('The plan\'s cash years pay until the ladder\'s first gilt, from 2028/29.');
    // the plan of record's first row is the same part of a year
    expect(L.plan.decisionTool.planOfRecord.drawdown[0].months).toBe(DOC.priced.months);
  });
});

describe('a ladder today\'s figures cannot buy is still refused, in the one shared sentence', () => {
  // (the lock on what is held) nothing said about what she holds: her plan before any lock, months unrecorded. A plan whose
  // holdings are said by kind is tested on them and is not refused for what its ladder costs (tests/lockOnWhatIsHeld.test.js)
  const POOR = asRead(kimDraft({ pension: { bond: 500000, cash: 20000 } }), KIM_LOCK);
  const B = today(POOR);
  const R = lockKim(POOR);
  it('refused: nothing written; the words say the cost as every page does, what is missing and where to enter it', () => {
    expect(B.T.drawing).toBe(true);
    expect(B.one.r.affordable).toBe(false);
    expect(R.P.ok).toBe(false);
    expect(R.P.errors.plan).toBe('unaffordable');
    expect(R.plan).toBe(POOR);
    expect(R.run.r.reason).toBe(B.one.r.reason);
    const W = lockRefusalWords(R.run, R.P.fit);
    expect(W).toBe(LOCK_NOT_LOCKED + ' ' + lockCannotWords({ reason: R.run.r.reason }));
    // (F1b) the cost in the words every page says it in; then what is missing and where each figure is entered; no "chance"
    const cost = fromHereCannotWords({ reason: R.run.r.reason }).split('. So it cannot be bought')[0];
    expect(W.startsWith(LOCK_NOT_LOCKED + ' ' + cost + '. ')).toBe(true);
    const short = /(£[\d,]+) more than/.exec(R.run.r.reason)[1];
    expect(W).toContain('The pension is ' + short + ' short of it.');
    expect(W).toContain('under Settings, Your pot');
    expect(W).toContain('under Your income shape');
    expect(W).toContain('under Income strategy');
    expect(W).not.toMatch(/chance/);
  });
  it('the button on Stress settings says it, and nothing is committed', async () => {
    const asked = [], committed = [];
    const w = {};
    installLockFromStress(w, {
      isLoggedIn: () => true, planIsLocked: async () => false, settle: async () => true, runPlan: async () => R.run,
      appConfirm: async (m) => { asked.push(m.html); return asked.length === 1; },
      commitPlanLock: async (...a) => { committed.push(a); return true; }, showToast: () => {}, openPlanDocument: () => {}
    });
    await w.lockPlanFromStress();
    expect(committed).toHaveLength(0);
    expect(text(asked[1])).toBe(LOCK_NOT_LOCKED + ' ' + lockCannotWords({ reason: R.run.r.reason }));
  });
  it('a plan not in its drawing years is refused in the words it always was', () => {
    const fit = { ladder: true, cost: 600000, pots: 500000, short: 100000, isa: false, reason: null, stopped: false };
    expect(lockRefusalWords({ basis: { today: '2026-12-14' } }, fit)).toBe(lockFitWords(fit));
  });
});

describe('nothing else moves', () => {
  it('the engine and the stored shape keep their versions; an absent `priced` reads as nothing said', () => {
    expect(ENGINE_VERSION).toBe(DOC.engineVersion);
    expect(SCHEMA_VERSION).toBe(4);
    expect(pricedWords({ ...DOC, priced: undefined })).toBe('');
    expect(pricedTableWords({})).toBe('');
  });
});

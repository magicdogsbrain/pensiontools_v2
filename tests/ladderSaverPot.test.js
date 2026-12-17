/**
 * 7.26.2: a plan still saving on a way that buys its income is bought from the pot it will have.
 *
 * The life (made up from scratch): Jo, 55, three years from stopping at 58, not locked, typed the Settings pots once at 25
 * (£8,000 in all) and has recorded the pension on the Saving tab every month since (£684,526 in December 2057). Every page
 * reads the pension today from those records and works out the pots when Jo stops from it: £798,110 in the middling case.
 * On 10 December 2057 Jo chooses "Gilt ladder + rotation", which saves the pension today with the way (£684,526).
 *
 * Before 7.26.2 that saved total was multiplied by the pots at the stop over the Settings pots (its pot at the stop over 8,000): the ladder was
 * bought from £70,206,356, every future lasted, and "Are you paying in enough?" could not be worked out. Now the total follows
 * the pension today and the pots are laid on the same footing (PlanReading.withSaverTotals), so every reader buys the way from
 * the pots at the stop every page names: the engine's plan, the Stress tester's header and result, Strategies (the same engine
 * plan), Moving, the Review, "Does it last?", "Are you paying in enough?", the household check, the lock's fit and its document.
 *
 * Covered here: the day before the way is chosen (Pots & Valves), the day it is chosen, a month later with a newer record (the
 * total has followed), the lock writing the pots it was priced on, a plan locked so before (the same figures as locked with),
 * one count on the Stress tester, the Review and "Does it last?", and the words for futures whose pots cannot buy the way.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { sippTodayOf } from '../src/services/PotsAtRetirement.js';
import { setEquityOverride } from '../src/services/EquityIndex.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { headlineChanceOf } from '../src/services/FutureTiming.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { potAtStop } from '../src/reading/atStop.js';
import { pensionToday, pensionBoxOf } from '../src/reading/money.js';
import { ladderPotsOf, startSummaryHtml } from '../src/ui/startingPotsWords.js';
import { boughtForMoving } from '../src/services/MovingInputs.js';
import { reviewRunsOf } from '../src/ui/periodRuns.js';
import { tryStartOf } from '../src/answers/plan/lasts.js';
import { lastsOf, runForDocument } from '../src/answers/plan/lastsRun.js';
import { saverVerdictOf } from '../src/answers/plan/saving.js';
import { answerFor } from '../src/answers/index.js';
import { personProfile } from '../src/services/HouseholdDraw.js';
import { lockFitOf } from '../src/services/PlanCommit.js';
import { lockPatch, applyPatch } from '../src/answers/plan/lock.js';
import { LOCK_AS_READ_WRITES } from '../src/answers/plan/schema.js';
import { withoutPotsAsOf } from '../src/services/PlanFromToday.js';
import { shortTimingWords } from '../src/ui/fromHereView.js';
import { lockFitWords } from '../src/ui/plannerWords.js';
import { RELEASES } from '../src/releases.js';
import { whyShortHtml } from '../src/ui/stressResultView.js';
import { sectionsOf } from '../src/ui/reviewView.js';

const EQUITY = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', 'market', 'equity.json'), 'utf8'));
const DAY = '2057-12-10';
const NOW = new Date(2057, 11, 10, 12);
const LATER_DAY = '2058-01-10';
const LATER = new Date(2058, 0, 10, 12);
const N = 200;   // futures for the counts here (the browser test reads the planner's own 1,000)
// (F2) Jo's stop is not a whole number of years from this day: the pot at the stop counts the months left (it was £820,496
// when the last part year was counted as a whole one, tests/savingAndMovingTrue.test.js item 3)
const POT_AT_STOP = 798110;
const text = (html) => String(html || '').replace(/<[^>]*>/g, '').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
const at = (now, fn) => { vi.useFakeTimers({ toFake: ['Date'], now }); try { return fn(); } finally { vi.useRealTimers(); } };

/** Jo on the ladder, as the browser kept the plan on the day the way was chosen (e2e/fixtures/ladder-saver/jo.json). */
const raw = () => JSON.parse(readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'ladder-saver', 'jo.json'), 'utf8'));
const asRead = (p, now = NOW) => upgradeScenario(JSON.parse(JSON.stringify(p)), { now }).scenario;
/** The day before: the same plan on Pots & Valves, no way chosen yet. */
function dayBefore() {
  const p = raw();
  const s = p.stressTool.settings;
  delete s.strategyId; delete s.strategyParams; delete s.ladderYieldFrom; delete s.strategyState;
  p.strategy = { ...p.strategy, id: 'pots-and-valves', params: {} };
  return p;
}
/** A month later: one more Saving record, nothing else changed. */
function monthLater() {
  const p = raw();
  p.accumulationTool.history.push({ date: '2058-01', sipp: 691200, isa: null, gia: 0, total: 691200, recordedAt: '2058-01-10T10:00:00.000Z' });
  return p;
}
const ctxOf = (plan, now) => contextFor(plan, { now, plans: [plan] });

beforeAll(() => { setEquityOverride(EQUITY); });
afterAll(() => { setEquityOverride(null); vi.useRealTimers(); });

/** The pot at the stop each reader buys the way from (or scales the pots to), on `now`. */
function readersOf(plan, now, day) {
  const ss = effectiveStressSettings(plan, { now });
  const ctx = ctxOf(plan, now);
  const p = enginePlanOf({ settings: ss, now: now.toISOString() });
  const input = lastsInputOf(plan, ctx).settings;
  const pIn = enginePlanOf({ settings: input, now: now.toISOString() });
  const { settings: c } = reviewRunsOf(input, tryStartOf(plan, { today: day }), (x) => enginePlanOf({ settings: x, now: now.toISOString() }));
  const pReview = enginePlanOf({ settings: c, now: now.toISOString() });
  const L = lastsOf(plan, { today: day, futures: N, histories: false });
  const run = at(now, () => runForDocument(plan, { today: day }));
  const bought = ss.strategyId ? boughtForMoving(ss.strategyId, p, { saving: true }).bought : null;
  return {
    settings: Math.round(potAtStop(plan, { ...ctx, now }).middle),   // "Pots when you stop" (Settings, Saving)
    engine: Math.round(p.pot),                                       // the Stress tester's run, and Strategies' (the same engine plan)
    stressHeader: ss.strategyId ? Math.round(ladderPotsOf(ss).pension) : Math.round(p.pot),
    lastsInput: Math.round(pIn.pot),                                 // the settings "Does it last?" and the Review read
    review: Math.round(pReview.pot),                                 // the Review's drawing years on their own
    lasts: Math.round(L.p.pot),                                      // "Does it last?"
    moving: bought ? Math.round(bought.pot) : Math.round(p.pot),     // Moving: "out of the £… pot your plan projects"
    household: Math.round(personProfile(ss, { now }).pot),          // the household check
    lockRun: Math.round(run.p.pot)                                   // the lock's run: its fit and its document
  };
}
const allEqual = (o, v) => { for (const [k, x] of Object.entries(o)) expect(x, k).toBe(v); };

describe('the one pot at the stop, on every reader', () => {
  it('the day before the way is chosen (Pots & Valves): £798,110 everywhere, as it always was', () => {
    allEqual(readersOf(asRead(dayBefore()), NOW, DAY), POT_AT_STOP);
  }, 120000);

  it('the day the ladder is chosen: the same £798,110 everywhere (it was £68,290,881 before 7.26.2)', () => {
    const plan = asRead(raw());
    const ss = effectiveStressSettings(plan, { now: NOW });
    // the total saved with the way follows the pension today, and the pots are laid on the same footing, split as stored
    expect(ss.strategyParams.sippTotal).toBe(684526);
    expect(sippTodayOf(ss)).toBe(684526);
    expect([ss.equityMin, ss.bondMin, ss.cashTarget]).toEqual([479168, 171132, 34226]);
    expect(pensionToday(plan, { now: NOW }).value).toBe(684526);
    expect(pensionBoxOf(plan, { now: NOW })).toMatchObject({ value: 684526, today: true, pots: { equityMin: 479168, bondMin: 171132, cashTarget: 34226 } });
    allEqual(readersOf(plan, NOW, DAY), POT_AT_STOP);
    // the stored plan is never written by reading it
    expect(withoutPotsAsOf(ss)).not.toHaveProperty('potsLaid');
    expect(raw().stressTool.settings.equityMin).toBe(5600);
  }, 120000);

  it('a month later, with a newer Saving record: the saved total has followed it, one pot again', () => {
    const plan = asRead(monthLater(), LATER);
    const ss = effectiveStressSettings(plan, { now: LATER });
    expect(ss.strategyParams.sippTotal).toBe(691200);
    expect(sippTodayOf(ss)).toBe(691200);
    const r = readersOf(plan, LATER, LATER_DAY);
    expect(r.settings).toBeGreaterThan(POT_AT_STOP - 50000);
    expect(r.settings).toBeLessThan(POT_AT_STOP + 50000);
    allEqual(r, r.settings);
  }, 120000);

  it('the Stress tester\'s header says that pot', () => {
    const plan = asRead(raw());
    const ss = effectiveStressSettings(plan, { now: NOW });
    const said = text(startSummaryHtml(ss, { locked: false, now: NOW, atStop: potAtStop(plan, { ...ctxOf(plan, NOW), now: NOW }) }));
    expect(said).toContain('every run buys the ladder when you stop, from £798,000 — your pension, £798,000 in the middling case');
    expect(said).toContain('Worked out from your pension today (£684,526)');
  });
});

describe('one count', () => {
  it('the Stress tester, the Review\'s drawing years on their own and "Does it last?" count the same futures', () => {
    const plan = asRead(raw());
    const ss = effectiveStressSettings(plan, { now: NOW });
    const ctx = ctxOf(plan, NOW);
    const p = enginePlanOf({ settings: ss, now: NOW.toISOString() }); p.mcRuns = N;
    const stress = stressTestStrategy(ss.strategyId, p);
    const input = lastsInputOf(plan, ctx).settings;
    const { settings: c } = reviewRunsOf(input, tryStartOf(plan, { today: DAY }), (x) => enginePlanOf({ settings: x, now: NOW.toISOString() }));
    const pr = enginePlanOf({ settings: c, now: NOW.toISOString() }); pr.mcRuns = N;
    const review = fromHereOf(stressTestStrategy(c.strategyId, pr), pr);
    const { a } = lastsOf(plan, { today: DAY, futures: N, histories: false });
    expect(headlineChanceOf(stress)).toBeLessThan(100);   // no longer every future (a pot many times too big)
    expect(review.chance).toBe(headlineChanceOf(stress));
    expect(a.chancePct).toBe(headlineChanceOf(stress));
    expect(Math.round(a.fixedAge * N)).toBe(review.full);
  }, 120000);

  it('"Are you paying in enough?" now has an answer (it threw before: "could not be worked out"), on the plan\'s own drawing years', async () => {
    const plan = { ...asRead(raw()), id: 'jo' };
    const v = saverVerdictOf([{ plan }], plan.id, { today: DAY });
    expect(v.ok).toBe(true);
    const b = await answerFor('b', v.inputs, { today: DAY, futures: 40, seed: 0, trace: false, detail: 'answer', ...(v.env || {}) });
    expect(b.status).toBe('ok');
    expect(b.chance.fails).toBeGreaterThan(0);
    // with what goes in raised with prices, as the answer reads it, the answer's count is the plan's own test's to the future
    // (Jo's plan raises it by 0%: the answer says so, and its saving years then differ a little: see the release note's limits)
    const rising = { ...plan, accumulationTool: { ...plan.accumulationTool, settings: { ...plan.accumulationTool.settings, escalationPct: 2.5 } } };
    const v2 = saverVerdictOf([{ plan: rising }], rising.id, { today: DAY });
    const b2 = await answerFor('b', v2.inputs, { today: DAY, futures: 40, seed: 0, trace: false, detail: 'answer', ...(v2.env || {}) });
    const { a } = lastsOf(rising, { today: DAY, futures: 40, histories: false });
    // (F2) the plan's own test now counts Jo's months to the stop; the answer still counts whole years to it, so the two
    // counts may part by a future or so on a stop that is not a whole number of years away (a known gap, said in the notes)
    expect(Math.abs((40 - b2.chance.fails) - Math.round(a.fixedAge * 40))).toBeLessThanOrEqual(2);
  }, 120000);
});

describe('futures whose pots when work stops cannot buy the way', () => {
  const plan = asRead(raw());
  const ss = effectiveStressSettings(plan, { now: NOW });
  const p = enginePlanOf({ settings: ss, now: NOW.toISOString() }); p.mcRuns = N;
  const r = stressTestStrategy(ss.strategyId, p);
  const d = fromHereOf(r, p);
  it('are said apart from those that bought it and fell short later: never "lasted 0 years", never in "half of them"', () => {
    const b = d.timing.bought;
    expect(b.cannot).toBe(r.lives.cannotBuy);
    expect(b.cannot).toBeGreaterThan(0);
    expect(b.cannot + b.short).toBe(d.short);
    expect(b.byYear[0]).toBe(0);
    const w = shortTimingWords(d, { review: true });
    expect(w).toMatch(new RegExp('^When they fall short: in ' + b.cannot + ' of them, the pots when work stops are not enough to buy this way of drawing, so nothing is bought and they count as short from the start, at 58\\.'));
    if (b.short > 0) {
      expect(w).toContain('The other ' + b.short + ' bought it and fell short later: the earliest at age ' + b.ages.earliest + '; half of them had fallen short by age ' + b.ages.middle + '.');
      expect(b.ages.earliest).toBeGreaterThan(58);
      expect(b.meanLasted).toBeGreaterThan(20);
    }
    expect(shortTimingWords(d)).toMatch(new RegExp('^In ' + b.cannot + ' of the futures that fell short, the pots when work stops'));
    const why = text(whyShortHtml(r, p));
    expect(why).toContain('In ' + b.cannot + ' of them the pots when work stops are not enough to buy this way of drawing');
    expect(why).not.toMatch(/a fall in markets in the early years, while the money was being drawn/);
  });
  it('the years paid in full are counted as the chance is: a future that cannot buy the way pays none of its years', () => {
    const b = d.timing.bought;
    const buys = (N - b.cannot) / N;
    // never more than the share of futures that buy the way, so the page cannot say nearly every year is paid beside them
    expect(r.coverage).toBeLessThanOrEqual(100 * buys + 1e-9);
    expect(d.yearsPaidExact).toBeLessThanOrEqual(d.years * buys + 1e-9);
    // and never less than the share that pay in full to the end
    expect(r.coverage).toBeGreaterThanOrEqual(headlineChanceOf(r) - 1e-9);
    // the middle pot's own test, with every future buying it, is what the futures that buy it fund
    const { stopLives, ...alone } = p;
    const mid = stressTestStrategy(ss.strategyId, alone);
    expect(mid.lives).toBeUndefined();
    expect(r.coverage).toBeCloseTo(mid.coverage * buys, 9);
  });
  it('a plan whose futures all buy their way reads as before', () => {
    const d0 = { ...d, timing: { ...d.timing, bought: undefined } };
    expect(shortTimingWords(d0, { review: true })).toBe('When they fall short: the earliest at age ' + d.timing.ages.earliest + '; half of them had fallen short by age ' + d.timing.ages.middle + '. The futures that fell short lasted ' + (Math.round(d.timing.meanLasted * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 }) + ' years on average.');
  });
  it('the Review says "the test above is" only when a test above was given', () => {
    const rv = { phase: 'saving', today: DAY, lasts: d, lastsState: 'done', lastsStart: { total: POT_AT_STOP, lives: true }, saverWanted: true, saverTest: null };
    const html = text(lastsHtmlOf(rv));
    expect(html).toContain('This count is not weighted by how long people live.');
    expect(html).not.toContain('the test above is');
    const withTest = text(lastsHtmlOf({ ...rv, saverTest: { chance: 94.0, band: 'yes', aim: 2900, age: 58 } }));
    expect(withTest).toContain('This count is not weighted by how long people live; the test above is.');
  });
});

/** The Review's "Will it last?" section alone, as the page draws it. */
function lastsHtmlOf(rv) {
  const s = sectionsOf(rv).find((x) => x.id === 'lasts');
  return s ? s.html : '';
}

describe('the lock', () => {
  it('prices the plan on £798,110 and writes down the pots it was priced on; locked, it reads the same', () => {
    const plan = asRead(raw());
    const ss = effectiveStressSettings(plan, { now: NOW });
    const run = at(NOW, () => runForDocument(plan, { today: DAY }));
    expect(Math.round(run.p.pot)).toBe(POT_AT_STOP);
    expect(lockFitOf(run)).toBeNull();
    const P = lockPatch(plan, { now: NOW, run, entries: [{ plan }] });
    expect(P.ok).toBe(true);
    expect(P.patch.planDocument.pots).toMatchObject({ sipp: 684526, potAtRetirement: { sipp: POT_AT_STOP } });
    expect(Math.round(P.patch.planDocument.strategy.r.plan.spare)).toBe(Math.round(POT_AT_STOP - P.patch.planDocument.strategy.r.plan.total));
    for (const k of ['equityMin', 'bondMin', 'cashTarget']) {
      expect(P.patch['stressTool.settings.' + k]).toBe(ss[k]);
      expect(LOCK_AS_READ_WRITES).toContain('stressTool.settings.' + k);
      expect(P.previous).not.toHaveProperty('stressTool.settings.' + k);
    }
    const locked = applyPatch(plan, P.patch);
    const ls = effectiveStressSettings(locked, { now: NOW });
    expect(Math.round(enginePlanOf({ settings: ls, now: NOW.toISOString() }).pot)).toBe(POT_AT_STOP);
    // a year on, the locked plan still reads the figures it was locked with
    const YEAR_ON = new Date(2058, 11, 10, 12);
    expect(effectiveStressSettings(locked, { now: YEAR_ON }).strategyParams.sippTotal).toBe(684526);
  }, 120000);

  it('a plan locked so before 7.26.2 keeps the figures it was locked with (its settings were never written); unlocking reprices it', () => {
    const plan = asRead(raw());
    // as the lock wrote it before: the document's pots at the stop, the typed pots and the saved total left as stored
    const run = at(NOW, () => runForDocument(plan, { today: DAY }));
    const P = lockPatch(plan, { now: NOW, run, entries: [{ plan }] });
    const old = applyPatch(plan, Object.fromEntries(Object.entries(P.patch).filter(([k]) => !/^stressTool\.settings\.(equityMin|bondMin|cashTarget)$/.test(k))));
    const ls = effectiveStressSettings(old, { now: NOW });
    expect([ls.equityMin, ls.bondMin, ls.cashTarget]).toEqual([5600, 2000, 400]);
    expect(Math.round(enginePlanOf({ settings: ls, now: NOW.toISOString() }).pot)).toBe(Math.round(684526 * POT_AT_STOP / 8000));
  }, 120000);
});

describe('the lock\'s refusal, in words', () => {
  const fit = { ladder: true, cost: 600000, pots: 520000, short: 80000 };
  it('before the stop: "when you stop", and "comes to" for the pension alone', () => {
    expect(lockFitWords(fit)).toBe('This plan cannot be locked as it is. Its gilt ladder costs £600,000. Your pension when you stop comes to £520,000: £80,000 short. You can lower the income, or choose another way of drawing, and lock it then.');
    expect(lockFitWords({ ...fit, isa: 20000 })).toContain('Your pension and ISA when you stop come to £520,000: £80,000 short.');
  });
  it('after the stop (a plan that draws from now): never "when you stop"', () => {
    expect(lockFitWords({ ...fit, stopped: true })).toContain('Your pension comes to £520,000: £80,000 short.');
    expect(lockFitWords({ ...fit, stopped: true, isa: 20000 })).toContain('Your pension and ISA come to £520,000: £80,000 short.');
    expect(lockFitWords({ ...fit, stopped: true })).not.toContain('when you stop');
  });
  it('the lock\'s fit says which: a plan still saving is not stopped; one drawing from now is', () => {
    const r = { affordable: false, shortfall: 80000, plan: { total: 600000 } };
    const p = { pot: 520000, isa: 0, isaHold: false };
    expect(lockFitOf({ p: { ...p, timingMode: 'future' }, r })).not.toHaveProperty('stopped');
    expect(lockFitOf({ p: { ...p, timingMode: 'now' }, r })).toMatchObject({ ladder: true, stopped: true });
  });
});

describe('the release note says which plans it touches', () => {
  const R = RELEASES.find((r) => r.version === '7.26.2');
  it('Jo, still saving on the ladder with a total apart from the Settings pots: one line; a plan whose total is its Settings pots, or any shape: none', () => {
    expect(R.affects(raw())).toHaveLength(1);
    expect(R.affects(dayBefore())).toEqual([]);
    const same = raw(); same.stressTool.settings.strategyParams.sippTotal = 8000;
    expect(R.affects(same)).toEqual([]);
    expect(R.affects({})).toEqual([]);
    expect(R.affects(null)).toEqual([]);
  });
  it('locked so before 7.26.2: says unlocking and locking again reprices it; locked by 7.26.2: nothing', () => {
    const plan = asRead(raw());
    const run = at(NOW, () => runForDocument(plan, { today: DAY }));
    const P = lockPatch(plan, { now: NOW, run, entries: [{ plan }] });
    const now = applyPatch(plan, P.patch);
    expect(R.affects(now)).toEqual([]);
    const old = applyPatch(plan, Object.fromEntries(Object.entries(P.patch).filter(([k]) => !/^stressTool\.settings\.(equityMin|bondMin|cashTarget)$/.test(k))));
    const said = R.affects(old);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('unlocking it and locking it again');
  }, 120000);
});

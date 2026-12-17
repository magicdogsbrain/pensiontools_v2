/**
 * A lock records and tests what is held (src/reading/heldAtLock.js). Every person and figure is made up.
 *
 * Since 7.32.0 every page tests a gilt ladder plan in its drawing years with a dated reading of the pension by kind on what is
 * held (src/reading/testToday.js `held`). The lock now does too: it runs the one test on what is held beside the run as the plan
 * holds, the document records what was held and both counts and leads with the held one, its list of gilts is the plan's ladder
 * with what was held against it, and a lock is not refused for what the plan's ladder costs when what is held can be counted.
 *
 *   (a) Lee (tests/helpers/leeHeld.js): the full ladder, locked in September, October and November recorded, November holding
 *       gilts, cash and shares; unlocked and locked again on 11 December. The document's held count is the Review's, the Stress
 *       tester's and From here's, that day, before and after the lock; its list of gilts says what was held against the plan's
 *       ladder; nothing says bought.
 *   (b) Kim (tests/helpers/kimLock.js) says she holds more in gilts than her plan's ladder for the years left is worth at the
 *       day's prices, but less than it costs at her plan's own yield (gilt prices have fallen since her first lock): not refused.
 *   (c) Lee whose November record holds no gilts at all: not refused; the document says none of the ladder was held, both counts.
 *   (d) nothing said about what is held: as main, the refusal included.
 *   (e) a saver's lock: as main.
 *   (f) the document holds no functions and no samples; reading it saves nothing.
 */
import { describe, it, expect } from 'vitest';
import { at, asRead } from './helpers/joOneAnswer.js';
import { leePlan, leeWithNovember } from './helpers/leeHeld.js';
import { kimBeforeLock, kimDraft, lockKim, kimMonth, KIM_LOCK } from './helpers/kimLock.js';
import { unlockPatch, applyPatch } from '../src/answers/plan/lock.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { fromHereOf, fromHereSettingsOf } from '../src/services/FromHere.js';
import { runStressRow } from '../src/answers/plan/stressPanelRun.js';
import { countSentenceOf } from '../src/ui/fromHereView.js';
import { planDocumentHtml } from '../src/ui/components/PlanDocumentView.js';
import { heldCountSentence, planCountSentence, heldShareSentence, heldCardWords, heldGuaranteeSaid, heldUnaffordableWords } from '../src/ui/heldAtLockView.js';
import { atLockOf } from '../src/ui/periodRuns.js';
import { lockFitOf, lockedShortOf } from '../src/services/PlanCommit.js';
import { documentLadder } from '../src/services/LadderPosition.js';
import { pricedWords } from '../src/reading/lockFromToday.js';
import { lockRefusalWords, lockCannotWords, LOCK_NOT_LOCKED } from '../src/ui/lockFromStressUi.js';
import { readFileSync } from 'node:fs';

const LEE_DAY = new Date(2026, 11, 11, 12, 0, 0);
const LEE_UNLOCK = new Date(2026, 11, 11, 9, 0, 0);
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const dayOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');

/** What the pages give on the day: the Review's run and From here's (the box as filled), on what is held; the Stress tester's As planned. */
function pages(plan, now) {
  return at(now, () => {
    const T = testTodayOf(plan, contextFor(plan, { now }));
    const run = (s) => { const p = enginePlanOf({ settings: s, now: now.toISOString() }); return fromHereOf(stressTestStrategy(s.strategyId, { ...p, held: T.held.held }), p); };
    const st = runStressRow(plan, { today: dayOf(now), row: 'asPlanned', fromToday: true, weighted: false });
    return { T, review: run(T.run), fromHere: run(fromHereSettingsOf(T.base, T.box)), stress: st.a };
  });
}

/** Lee on 11 December, unlocked that morning, with November's record holding `gilts` beside the cash and shares. */
function leeUnlocked(gilts) {
  let L = asRead(leeWithNovember(leePlan(), { gilts }), LEE_DAY);
  const U = at(LEE_UNLOCK, () => unlockPatch(L, { now: LEE_UNLOCK }));
  if (!U.ok) throw new Error('Lee could not be unlocked');
  return asRead(applyPatch(L, U.patch), LEE_DAY);
}

// the one sentence that says nothing was bought is the truth this checks for; every other "bought", "buys" or "priced on" is not
const NOTHING_BOUGHT = 'Nothing was bought by locking the plan.';
const saysBought = (t) => /\bbought\b|\bbuys\b|Priced on|priced on/.test(t.split(NOTHING_BOUGHT).join(''));

describe('(a) Lee locks again on the day: the document leads with the count every page gives', () => {
  const PLAN = leeUnlocked(100000);
  const BEFORE = pages(PLAN, LEE_DAY);
  const L = lockKim(PLAN, LEE_DAY);
  const DOC = L.plan.planDocument || {};   // (on main this lock was refused: no document)
  const B = DOC.heldAtLock || {};
  const AFTER = pages(L.plan, LEE_DAY);

  it('the pages test what is held that day; the lock runs it too and records it', () => {
    expect(BEFORE.T.drawing).toBe(true);
    expect(BEFORE.T.held.said).toContain('giltsShareOfLadder');
    expect(L.P.ok).toBe(true);
    expect(B.on).toBe('2026-12-11');
    expect(B.reading).toEqual({ from: 'record', asOf: '2026-11' });
    expect(B.byKind).toEqual({ shares: 18000, bonds: 100000, cash: 22000, other: 0 });
    expect(B.counted.said).toEqual(BEFORE.T.held.said);
    expect(B.ladder.gilts).toEqual({ held: 100000, plan: Math.round(BEFORE.T.held.gilts.plan), at: 'day', asOf: BEFORE.T.held.gilts.asOf });
    expect(B.ladder.share).toBeCloseTo(BEFORE.T.held.ladderShare, 9);
    expect(B.ladder.toHoldAll).toBe(Math.round(BEFORE.T.held.gilts.plan) - 100000);
  });
  it('the document\'s held count is the Review\'s, the Stress tester\'s and From here\'s, before the lock and after it', () => {
    for (const P of [BEFORE, AFTER]) {
      expect(B.result.futures).toBe(P.review.futures);
      expect(B.result.full).toBe(P.review.full);
      expect(B.result.chance).toBe(P.review.chance);
      expect(B.result.full).toBe(P.fromHere.full);
      expect(B.result.chance).toBe(P.fromHere.chance);
      expect(B.result.futures).toBe(P.stress.futures);
      expect(B.result.chance).toBeCloseTo(P.stress.chancePct, 9);
    }
    expect(B.result.short).toBeGreaterThan(0);   // what is held falls short in some futures: the risk is shown
    // the Review's "When the plan was locked" row reads the same count
    expect(atLockOf(DOC)).toEqual({ chance: B.result.chance, on: '2026-12-11', one: false });
  });
  it('the document says the held count first, in the pages\' own words, then the count if you held what your plan holds', () => {
    const h = text(planDocumentHtml(DOC, {}));
    const held = heldCountSentence(DOC), plan = planCountSentence(DOC);
    expect(held).toBe('Tested on what you held on 11 December 2026, to age 92: ' + countSentenceOf(BEFORE.review).replace(/^Of/, 'of'));
    expect(plan.startsWith('If you held what your plan holds')).toBe(true);
    expect(h).toContain(held);
    expect(h).toContain(plan);
    expect(h.indexOf(held)).toBeLessThan(h.indexOf(plan));
    // the plan's own run is the document's, as it always was
    expect(DOC.strategy.r.plan.years.length).toBeGreaterThan(0);
    expect(documentLadder(DOC, 'full-il-gilt')).toBe(DOC.strategy.r.plan);
  });
  it('its list of gilts is the plan\'s ladder, with what was held against it; nothing says bought', () => {
    const h = text(planDocumentHtml(DOC, {}));
    expect(h).toContain('Your plan’s ladder, year by year');
    expect(h).toContain('What your plan’s ladder costs at your plan’s yield, worked out on 11 December 2026. Nothing was bought by locking the plan.');
    expect(h).toContain('What you held against it');
    expect(h).toContain('On 11 December 2026 your pension held £100,000 in gilts and bonds, from your record for November 2026.');
    expect(h).toContain('Your gilts, £100,000, were set against what your plan’s ladder for the years left is worth at the latest gilt prices we hold');
    expect(heldShareSentence(DOC)).toBe('That is 75% of your plan’s ladder, so each of its years was counted as paying 75%; holding all of it would take about £' + B.ladder.toHoldAll.toLocaleString('en-GB') + ' more in gilts, at those prices.');
    expect(h).toContain(heldShareSentence(DOC));
    expect(h).toContain('Tested on £');
    expect(h).toContain('Pots the plan was tested on');
    expect(pricedWords(DOC)).toMatch(/^Tested on 11 December 2026/);
    expect(saysBought(h)).toBe(false);
    // the card the planner draws in the document opens with the plan's ladder as what the plan holds
    // (the card's own head, as index.html strategyResultCard writes it for a gilt ladder, made up here with made-up figures)
    const card = '<strong>Every year of your income is bought today</strong> — £8,000 in cash (2026/27), then 26 index-linked gilts (£120,000), each maturing before the April it pays for; 2 of them pay for two or more years. Total £128,000, leaving £0. Nothing rides the market.<br><strong>The only rule:</strong> a standing monthly withdrawal.';
    const head = text(heldCardWords(card));
    expect(head).toBe('If you held what your plan holds, every year of your income would be paid by its ladder : £8,000 in cash (2026/27), then 26 index-linked gilts (£120,000 at your plan’s yield), each maturing before the April it pays for; 2 of them pay for two or more years. Total £128,000, leaving £0. Nothing rides the market. Nothing was bought by locking the plan. The only rule: a standing monthly withdrawal.');
    const rot = '<strong>The full ladder, plus one pre-agreed escape.</strong> Every year is bought today (£150,000); the 8 rungs funding the years above 80 (£40,000 today, covering £60,000 of income) double as dry powder. ';
    expect(text(heldCardWords(rot))).toBe('The full ladder, plus one pre-agreed escape. If you held what your plan holds, every year would be paid by its ladder (£150,000 at your plan’s yield); the 8 rungs funding the years above 80 (£40,000 at your plan’s yield, covering £60,000 of income) double as dry powder. Nothing was bought by locking the plan.');
    expect(heldCardWords('<strong>Ran out of money in 3% of futures</strong>')).toBe('<strong>Ran out of money in 3% of futures</strong>');
    expect(saysBought(head)).toBe(false);
    expect(head).toContain(NOTHING_BOUGHT);
    expect(heldGuaranteeSaid('92 by contract (every year bought today)')).toBe('92 by contract, if you held all of your plan’s ladder');
  });
});

describe('(a) Lee, holding his plan\'s ladder: both counts are counts', () => {
  const PLAN = leeUnlocked(133500);
  const L = lockKim(PLAN, LEE_DAY);
  const DOC = L.plan.planDocument || {};   // (on main this lock was refused: no document)
  it('the held count first, then the plan\'s own, each in the pages\' words', () => {
    expect(L.P.ok).toBe(true);
    expect(DOC.heldAtLock.ladder.share).toBe(1);
    expect(DOC.heldAtLock.planResult).toMatchObject({ futures: 1, short: 0 });
    expect(heldCountSentence(DOC)).toBe('Tested on what you held on 11 December 2026, to age 92: of 1,000 futures, every one pays in full for all 29 years.');
    expect(planCountSentence(DOC)).toBe('If you held what your plan holds, the plan would pay in full for all 29 years, to age 92.');
    expect(heldShareSentence(DOC)).toBe('That is all of your plan’s ladder.');
  });
});

describe('(b) Kim holds the ladder, but gilt prices have fallen since her first lock: not refused', () => {
  const KIM = kimBeforeLock({ pension: { bonds: 500000, cash: 20000 } });
  const R = lockKim(KIM);
  const DOC = R.plan.planDocument || {};   // (on main this lock was refused: no document)
  it('main refused this lock: the ladder at her plan\'s yield costs more than her pension', () => {
    expect(R.run.r.affordable).toBe(false);
    expect(lockFitOf({ p: R.run.p, r: R.run.r })).not.toBeNull();   // the reading without what is held, as main read it
  });
  it('what she holds counts as the whole ladder at the day\'s prices; the lock is written and says so', () => {
    expect(R.P.ok).toBe(true);
    expect(lockFitOf(R.run)).toBeNull();
    expect(DOC.heldAtLock.ladder.share).toBe(1);
    expect(DOC.heldAtLock.ladder.gilts.held).toBeGreaterThanOrEqual(DOC.heldAtLock.ladder.gilts.plan);
    expect(DOC.heldAtLock.result).toMatchObject({ futures: 1, short: 0 });
    expect(heldShareSentence(DOC)).toBe('That is all of your plan’s ladder.');
    expect(lockedShortOf(DOC)).toBeNull();   // no "locked when its gilt ladder cost more than its pots"
    expect(planCountSentence(DOC)).toMatch(/^If you held what your plan holds: at your plan’s yield its ladder costs £[\d,]+, £[\d,]+ more than the £520,000 it was tested on/);
    expect(heldUnaffordableWords(DOC.strategy.r)).not.toMatch(/Trim|lower the floor/);
    const h = text(planDocumentHtml(DOC, {}));
    expect(h).not.toMatch(/cost .* more than its pots/);
    expect(saysBought(h)).toBe(false);
  });
  it('the document\'s ladder and months read as they always did', () => {
    expect(documentLadder(DOC, 'full-il-gilt')).toBe(DOC.strategy.r.plan);
    const M = kimMonth(R.plan, { total: 518000, cash: 18000, isa: 0 }, { now: new Date(2026, 11, 20, 12), month: '2026-12' });
    expect(M.record.sipp).toBe(DOC.timeline[0].gross / DOC.priced.months);
    expect(M.decision.strategyOverlay.floorMonthly).toBe(M.record.sipp);
  });
});

describe('(c) Lee\'s November record holds no gilts at all', () => {
  const PLAN = leeUnlocked(0);
  const L = lockKim(PLAN, LEE_DAY);
  const DOC = L.plan.planDocument || {};   // (on main this lock was refused: no document)
  it('not refused; none of the ladder held; both counts said', () => {
    expect(L.run.r.affordable).toBe(false);
    expect(L.P.ok).toBe(true);
    expect(DOC.heldAtLock.ladder.share).toBe(0);
    const toHold = DOC.heldAtLock.ladder.gilts.plan;
    expect(heldShareSentence(DOC)).toBe('You held no gilts, so none of your plan’s ladder was held; holding all of it would take about £' + toHold.toLocaleString('en-GB') + ' in gilts, at those prices.');
    const h = text(planDocumentHtml(DOC, {}));
    expect(h).toContain(heldShareSentence(DOC));
    expect(h).toContain(heldCountSentence(DOC));
    expect(h).toContain(planCountSentence(DOC));
    expect(DOC.heldAtLock.result.short).toBeGreaterThan(0);
    expect(saysBought(h)).toBe(false);
  });
});

describe('(d) nothing said about what is held: as main, the refusal included', () => {
  // Kim's plan before any lock, months unrecorded and nothing said about what she holds, locked on 14 December: drawing, not
  // tested on what is held
  const raw = kimDraft({ pension: { bond: 500000, cash: 20000 } });
  const PLAN = asRead(raw, KIM_LOCK);
  const T = at(KIM_LOCK, () => testTodayOf(PLAN, contextFor(PLAN, { now: KIM_LOCK })));
  const R = lockKim(PLAN);
  it('refused in the one sentence, nothing written, no block', () => {
    expect(T.drawing).toBe(true);
    expect(T.held).toBeNull();
    expect(R.run.heldAtLock).toBeUndefined();
    expect(R.P.ok).toBe(false);
    expect(R.P.errors.plan).toBe('unaffordable');
    expect(R.plan).toBe(PLAN);
    expect(lockRefusalWords(R.run, R.P.fit)).toBe(LOCK_NOT_LOCKED + ' ' + lockCannotWords({ reason: R.run.r.reason }));
  });
  it('a plan it can buy locks with no block, and its document says "Priced on" as before', () => {
    const OK = lockKim(asRead(kimDraft(), KIM_LOCK));
    expect(OK.P.ok).toBe(true);
    expect(OK.run.heldAtLock).toBeUndefined();
    expect(OK.plan.planDocument.heldAtLock).toBeUndefined();
    expect(pricedWords(OK.plan.planDocument)).toMatch(/^Priced on 14 December 2026/);
    expect(atLockOf(OK.plan.planDocument).chance).toBe(100);
  });
});

describe('(e) a saver\'s lock: as main', () => {
  const raw = JSON.parse(readFileSync('tests/fixtures/plans/05-saver-committed.json', 'utf8'));
  for (const way of ['pots-and-valves', 'full-il-gilt']) {
    it('still saving, on ' + way + ': no test on what is held, no block', () => {
      const r2 = JSON.parse(JSON.stringify(raw));
      r2.stressTool.settings.strategyId = way;
      const PLAN = asRead(r2, KIM_LOCK);
      const R = lockKim(PLAN);
      expect(R.run.basis.fromToday).toBeUndefined();
      expect(R.run.heldAtLock).toBeUndefined();
      if (R.P.ok) expect(R.plan.planDocument.heldAtLock).toBeUndefined();
    });
  }
});

describe('(f) the document holds plain data; reading it saves nothing', () => {
  const PLAN = leeUnlocked(100000);
  const L = lockKim(PLAN, LEE_DAY);
  const DOC = L.plan.planDocument || {};   // (on main this lock was refused: no document)
  it('no functions, no samples, no per-future lists in the block', () => {
    const s = JSON.stringify(DOC.heldAtLock);
    expect(JSON.parse(s)).toEqual(DOC.heldAtLock);
    const keys = new Set();
    const walk = (v) => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.add(k); if (typeof x === 'function') throw new Error('a function at ' + k); walk(x); } };
    walk(DOC);
    for (const k of ['samples', 'futuresMc', 'histWindows', 'survivedMc']) expect(keys.has(k), k).toBe(false);
    expect(s.length).toBeLessThan(4000);
  });
  it('reading the document and the pages leaves the plan as it was', () => {
    const before = JSON.stringify(L.plan);
    planDocumentHtml(DOC, {});
    atLockOf(DOC);
    pages(L.plan, LEE_DAY);
    expect(JSON.stringify(L.plan)).toBe(before);
  });
});

/**
 * 7.27.0: shares and other left empty, nothing moves.
 *
 * Every made-up plan under tests/ (as tests/ladderSaverPot.identity.test.js gathers them: the plan corpus, the stored shapes,
 * the walks' households), on its own way and, for a plan not locked, on a gilt ladder (its total saved equal to its Settings
 * pots), read on one day through every reader this release touches:
 *   - the month as the Decision tool works it out from the platform view with only the total and the cash typed (the shares
 *     and other boxes left empty), and the record it stores;
 *   - what is held (HeldToday.heldTodayOf), the Review's sections that need no run (with the block of what is held against
 *     the plan where this release has it), Moving's reading and page, the plan document's where-am-I and its pots as
 *     recorded, and "Does it last?";
 *   - all of those again after that month is recorded.
 * tests/fixtures/ladderWhatYouHold-before.json holds what 7.26.2's code gave for each, as a digest of each reading (written by
 * this file with UPDATE_7270_BEFORE=1 on that release's tree). Each plan that moves is named in MOVED with why.
 * Every person and figure is made up.
 */
import * as F1B from './helpers/oneFigureMoves.js';
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share counted as before (tests/helpers/spShareAsBefore.js): this test
// holds what it held before; the share itself and what it moves are held to tests/oneClock.identity.test.js
// and the State Pension in a tax year as before (tests/helpers/spMoneyAsBefore.js): the one reader now gives it in the year's money
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spMoneyAsBefore.js')).spMoneyAsBefore((await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig())));
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { effectiveStressSettings, whereAmIFor, potsAsRecordedFor } from '../src/services/PlanReading.js';
import { lastsOf } from '../src/answers/plan/lastsRun.js';
import { monthInputsOf, decideMonth, recordOf } from '../src/services/MonthDecision.js';
import { splitFromPlatform, enteredBlock } from '../src/services/MonthlyEntry.js';
import { heldTodayOf } from '../src/services/HeldToday.js';
import { defaultTaxYearConfig } from '../src/models/TaxYear.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { sectionsOf } from '../src/ui/reviewView.js';
import { toldAsBefore } from './helpers/toldAsBefore.js';   // (7.36.0) the Review's new line on what its income step counts, put back
import { contextFor } from '../src/reading/context.js';
import { movingOf } from '../src/services/MovingByClass.js';
import { movingHtml } from '../src/ui/movingByClassView.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { partYearOf, onlyStopPotMoves, PART_YEAR } from './helpers/partYearMoves.js';
import { movingHtmlAsBefore } from './helpers/movingWordsBefore.js';
import { STEPS_PRICES_PLANS, STEPS_PRICES_WHY } from './helpers/stepsPricesMoves.js';

// this release's reader of what is held against the plan; absent on 7.26.2 (where the Review and Moving have no such block)
const HELD_VS_PLAN = '../src/ui/heldVsPlan.js';
const heldVsPlanMod = existsSync('src/ui/heldVsPlan.js') ? await import(/* @vite-ignore */ HELD_VS_PLAN) : null;

const NOW = new Date(2026, 11, 12, 12, 0, 0);
const TODAY = '2026-12-12';
const MONTH = '2026-12';
const N = 40;
/** The engine's plan, as the page builds it (index.html strategyPlanFor), on the test's day. */
const strategyPlanFor = (settings) => enginePlanOf({ settings, now: NOW.toISOString() });
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const plain = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const sum = (s) => (+s.equityMin || 0) + (+s.bondMin || 0) + (+s.cashTarget || 0) + (+s.diversifierStart || 0);
const CONTRACT = ['full-il-gilt', 'gilt-rotation', 'floor-the-schedule'];

export function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, raw: read(join(plans, f)) });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, raw: { id: f.replace(/\.json$/, ''), ...read(join(v4, f)) } });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, raw: p }); });
  }
  return out.map((x) => ({ ...x, plan: asRead(x.raw) }));
}

/** The plan on a gilt ladder whose total is saved equal to its Settings pots, as choosing the way saves it from them. */
function pinnedLadder(plan) {
  const s = plan.stressTool.settings;
  const params = { ...(s.strategyParams || {}), sippTotal: Math.round(sum(s)), isaTotal: Math.round(+s.isaBalance || 0) };
  return { ...plan, stressTool: { ...plan.stressTool, settings: { ...s, strategyId: 'full-il-gilt', strategyParams: params } } };
}

/** What the platform view is given: the total and the cash (a plan's last record, else its Settings pots); bonds where it asks them. */
function typedOf(plan, contract) {
  const h = plan.decisionTool && Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history.filter((r) => r && r.date) : [];
  const last = h.length ? h.reduce((a, b) => (String(b.date) > String(a.date) ? b : a)) : null;
  const s = plan.stressTool.settings || {};
  const total = last ? (+last.equity || 0) + (+last.bond || 0) + (+last.cash || 0) : sum(s);
  const cash = last ? +last.cash || 0 : +s.cashTarget || 0;
  const bonds = last ? +last.bond || 0 : +s.bondMin || 0;
  return { total: Math.round(total || 100000), cash: Math.round(cash), ...(contract ? {} : { bonds: Math.round(bonds) }) };
}

/** The month worked out with the shares and other boxes left empty, and the record it stores. */
function monthOf(plan) {
  const I = monthInputsOf(plan, { now: NOW });
  const typed = typedOf(plan, I.contract);
  const split = splitFromPlatform(typed, { contract: I.contract, hasDiversifiers: false, byKind: true });
  if (split.problem) return { problem: split.problem };
  const entered = enteredBlock('platform', typed, split);
  // a plan whose tax year is not set up yet gets the year's defaults, as the month's tax-year set-up starts from them
  const taxYears = I.taxYears && I.taxYears['26/27'] ? I.taxYears : { ...(I.taxYears || {}), '26/27': { ...defaultTaxYearConfig(), startMonth: 12 } };
  const d = decideMonth(I, MONTH, { equity: split.equity, bond: split.bond, cash: split.cash, isa: 0, diversifier: split.diversifier, gia: 0 }, { entered, taxYears, byKind: true });
  return { d, record: recordOf(d, I.settings) };
}

function withRecord(plan, record) {
  const h = plan.decisionTool && Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
  return { ...plan, decisionTool: { ...(plan.decisionTool || {}), history: [...h.filter((r) => r && r.date !== record.date), record] } };
}

/** The readings of a plan as it stands (no month added). */
function pagesOf(plan) {
  const settings = effectiveStressSettings(plan, { now: NOW });
  const out = {};
  out.held = safe(() => heldTodayOf(plan, { settings }));
  const vs = (phase, ladder) => (heldVsPlanMod ? heldVsPlanMod.heldVsPlanFor(plan, { now: NOW, settings, phase, strategyPlanFor, stressTestStrategy, ...(ladder ? { ladder } : {}) }) : null);
  out.review = safe(() => {
    const ctx = contextFor(plan, { now: NOW, plans: [plan] });
    const base = reviewBaseOf(plan, ctx, { settings });
    const V = vs(base.phase);
    return sectionsOf({ ...base, ...(V ? { heldVsPlan: V } : {}) }).map((x) => ({ id: x.id, text: toldAsBefore(text(x.html)) }));
  });
  out.moving = safe(() => {
    const M = movingOf(plan, { now: NOW, settings });
    if (M.ladderWay && M.stopped) { const V = vs(null); if (V) M.heldVsPlan = V; }
    // (F2) the words put right once work has stopped are put back, so the rest of the page is checked as it was
    return { M: { ...M, heldVsPlan: undefined }, page: text(movingHtmlAsBefore(movingHtml(M, {}), M)) };
  });
  out.where = safe(() => whereAmIFor(plan, { now: NOW }));
  out.pots = safe(() => potsAsRecordedFor(plan, { now: NOW }));
  out.lasts = safe(() => { const L = lastsOf(plan, { today: TODAY, futures: N, histories: false }); return L && L.a ? L.a : { none: true, state: L && L.state }; });
  return out;
}

function wayReadings(plan) {
  const out = { now: pagesOf(plan) };
  const m = safe(() => monthOf(plan));
  if (m && m.d) {
    out.month = { d: m.d, record: m.record };
    out.after = pagesOf(withRecord(plan, m.record));
  } else out.month = m;
  return out;
}

function readingsOf(plan) {
  const out = { own: safe(() => wayReadings(plan)) };
  if (!isLocked(plan)) out.ladder = safe(() => wayReadings(pinnedLadder(plan)));
  return plain(out);
}

const FIXTURE = 'tests/fixtures/ladderWhatYouHold-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
/** A digest per reading: own.now.held, own.now.review, …, own.month.record, own.after.review, …, ladder.… */
function digestsOf(r) {
  const out = {};
  const walk = (prefix, v, depth) => {
    if (depth < 2 && v && typeof v === 'object' && !Array.isArray(v) && !('threw' in v)) { for (const [k, x] of Object.entries(v)) walk(prefix ? prefix + '.' + k : k, x, depth + 1); return; }
    out[prefix] = sha(v);
  };
  for (const [way, v] of Object.entries(r)) walk(way, v, 0);
  return out;
}

if (process.env.UPDATE_7270_BEFORE === '1') {
  const out = {};
  for (const c of CASES) out[c.name] = digestsOf(readingsOf(c.plan));
  writeFileSync(process.env.UPDATE_7270_OUT || FIXTURE, JSON.stringify(out, null, 1) + '\n');
}

const BEFORE = read(FIXTURE);

/**
 * The plans whose readings move, with the readings and why. Every other reading of every plan is identical to 7.26.2's.
 */
const STATEMENT = 'a statement of what is held, newer than any record, holds shares';
const RECORD = 'its last record holds shares, so what is held differs from what the plan holds today';
const TAKEN = 'what was taken this tax year is said as "Income this tax year before tax", with what it is made of; the figures are the same';
const WHERE = 'where-am-I carries the parts of what was taken this tax year beside the same figures';
const PARTS = { 'own.now.where': WHERE };
const CAPPED = 'the month\'s line of what comes from the pension is the withdrawal, never more than is taken (7.32.0): here the plan\'s figure for the month is above what the month withdraws';
const AFTER = { 'own.after.review': TAKEN, 'own.after.where': WHERE };
const SETUP = 'the month this tax year was set up at says which figure is from the pension before tax and which after tax';
const TAKEN_ALL = { 'own.now.review': TAKEN, ...PARTS, ...AFTER };
const SP_DAY = 'its State Pension (an age given, no date saved) is counted from the day the plan\'s count of the person\'s age reaches it, not from 6 April';
const MOVED_BEFORE_F1B = ({
  // on a gilt ladder: the Review reads the pension by class from the newer statement and sets it beside what the plan holds;
  // Moving says the mix today is what is held; the plan document's pots say the figure is not the plan's gilts and cash alone
  'corpus 12-lumpy-db-gia.json': { 'ladder.now.review': STATEMENT, 'ladder.now.moving': STATEMENT, 'ladder.now.pots': STATEMENT },
  'corpus 18-moved-to-new-plan-next.json': { 'ladder.now.review': STATEMENT, 'ladder.now.moving': STATEMENT, 'ladder.now.pots': STATEMENT },
  'stored saved-list.json': { 'ladder.now.review': STATEMENT, 'ladder.now.moving': STATEMENT, 'ladder.now.pots': STATEMENT },
  'stored successor.json': { 'ladder.now.review': STATEMENT, 'ladder.now.moving': STATEMENT, 'ladder.now.pots': STATEMENT },
  // still saving, so Moving has no ladder page: the Review's pension by class comes from the newer statement
  'corpus 19-back-to-work-saving.json': { 'ladder.now.review': STATEMENT, 'ladder.now.pots': STATEMENT },
  // locked on the gilt ladder and drawing: the Review shows what is held beside what the plan holds today, and its ladder
  // sentence says what is held is not that ladder alone; Moving says the mix today is what is held
  'corpus 13-stopped-drawing-since.json': { 'own.now.review': RECORD, 'own.now.moving': RECORD, 'own.month.d': CAPPED, ...PARTS, ...AFTER },
  'walk households-a.json locked 0': { 'own.now.review': RECORD, 'own.now.moving': RECORD, 'own.month.d': CAPPED, ...PARTS, ...AFTER },
  'walk households-b.json ladder 1': { 'own.now.review': RECORD, 'own.now.moving': RECORD, 'own.month.d': CAPPED, ...PARTS, ...AFTER },
  // (7.32.0, the Decision tool's figures) a plan with months recorded this tax year: the Review says what was taken under
  // its one label, "Income this tax year before tax", with what it is made of; where-am-I carries those parts beside the same
  // figures (src/reading/takenThisYear.js). With the month added, every plan has a month this tax year. The record stored is
  // the same.
  'corpus 03-gilt-ladder-locked.json': TAKEN_ALL,
  'corpus 04-buckets-running.json': TAKEN_ALL,
  'corpus 18-moved-to-new-plan.json': TAKEN_ALL,
  'corpus 19-back-to-work.json': TAKEN_ALL,
  'corpus 20-locked-start-after-stop.json': TAKEN_ALL,
  'stored closed.json': TAKEN_ALL,
  'stored locked-ladder-before-kept-yield.json': TAKEN_ALL,
  'stored locked-with-months.json': TAKEN_ALL,
  // (F2) the Review's line for the month this tax year was set up at says which figure is from the pension before tax and
  // which after tax; the figures are the same
  'corpus 06-pre-6.4-no-timing.json': { 'own.now.review': SETUP, 'own.after.review': SETUP },
  'corpus 08-dotted-keys.json': { 'own.now.review': SETUP, 'own.after.review': SETUP, 'ladder.now.review': SETUP, 'ladder.after.review': SETUP },
  'stored locked-before-charges.json': { 'own.now.review': SETUP, 'own.after.review': SETUP },
  'corpus 05-saver-committed.json': { ...PARTS, ...AFTER },
  'stored saver-from-answer.json': { ...PARTS, ...AFTER },
  // (F1d, item 6) a saver whose State Pension date is in December 2054: the month's set-up read its tax year's key, '54/55',
  // as 1954 (two digits from '50' were read as the 1900s), so the month in 2026 counted the State Pension as already paid;
  // it now reads 2054 and the month counts none, so its tax and the record stored move, and the Review after it
  'walk savers.json onCourse 0': Object.fromEntries(['own.month.d', 'own.month.record', 'own.after.review', 'ladder.month.d', 'ladder.month.record', 'ladder.after.review'].map((k) => [k, 'its State Pension from 2054 is no longer counted as paid in 2026 (a key from \'50\' read as the 1900s)'])),
  // (F1c) an age the plan was given (67) and no date saved: its State Pension is counted from the day the plan's count of the person's age reaches 67, not from 6 April
  'corpus 11-guest-demo.json': Object.fromEntries(['ladder.after.lasts', 'ladder.after.review', 'ladder.now.lasts', 'ladder.now.review', 'own.after.lasts', 'own.after.review', 'own.now.lasts', 'own.now.review'].map((k) => [k, SP_DAY]))
});

// (F1b) one figure for an income step: the Review's income step names its prices; on a way that buys its income, a plan that
// takes a quarter of each payment tax-free buys the smaller withdrawal (its step before tax, its ladder and what is left);
// the plan's month on a gilt ladder is said in the tax year's money with its labels (the Decision tool's month and its record)
function movedOf() {
  const m = { ...MOVED_BEFORE_F1B };
  F1B.nameMoves(m, F1B.PRICES, ['own.now.review', 'own.after.review', 'ladder.now.review', 'ladder.after.review'], F1B.PRICES_ALL);
  F1B.nameMoves(m, F1B.TAX_FREE, ['ladder.now.review', 'ladder.after.review'], F1B.TAX_FREE_LADDER);
  F1B.nameMoves(m, F1B.TAX_FREE, ['ladder.now.lasts', 'ladder.after.lasts'], F1B.TAX_FREE_LASTS);
  F1B.nameMoves(m, F1B.MONTH, ['own.month.d', 'own.month.record'], F1B.MONTH_LOCKED);
  F1B.nameMoves(m, F1B.PAYMENTS, ['own.now.lasts', 'ladder.now.lasts'], F1B.PAYMENTS_HELD);
  for (const [name, key] of F1B.NO_REBALANCE_RECORDS) F1B.nameMoves(m, F1B.NO_REBALANCE, [key], [name]);
  for (const [name, key] of F1B.SCHEDULE_STAMP) F1B.nameMoves(m, F1B.SCHEDULE, [key], [name]);
  // (the steps' prices year) the two unlocked plans whose first tax year is behind the day: the month worked out for this tax
  // year takes the plan's figure in this tax year's prices, no longer raised by the 4% assumed for 2025/26
  F1B.nameMoves(m, STEPS_PRICES_WHY, ['own.month.d', 'own.month.record', 'ladder.month.d'], STEPS_PRICES_PLANS);
  return Object.freeze(m);
}
export const MOVED = movedOf();

describe('the corpus', () => {
  it('every plan here was read on 7.26.2 too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
  it('the corpus holds plans on a way that pays by contract, locked and not, with months recorded', () => {
    const own = CASES.filter((c) => CONTRACT.includes(c.plan.stressTool.settings.strategyId));
    expect(own.length).toBeGreaterThan(0);
    expect(own.some((c) => (c.plan.decisionTool.history || []).length > 0)).toBe(true);
  });
});

/** (F2) What moves on a plan whose months to the stop are not whole years (tests/helpers/partYearMoves.js): built on the pot at the stop. */
const PY_MOVES = ['own.now.lasts', 'own.after.lasts', 'ladder.now.lasts', 'ladder.after.lasts'];
describe('7.27.0, shares and other left empty: every reading 7.26.2 gave, on every plan, except the moves named', () => {
  for (const c of CASES) {
    const named = MOVED[c.name] || {};
    it(c.name + (Object.keys(named).length ? ' (moves: ' + Object.entries(named).map(([k, v]) => k + ', ' + v).join('; ') + ')' : ''), () => {
      const now = digestsOf(readingsOf(c.plan));
      const was = BEFORE[c.name];
      for (const k of Object.keys(named)) expect(now[k], k + ' moves').not.toBe(was[k]);
      const keep = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !(k in named)));
      // (F2) a saver whose months to the stop are not whole years: only what is built on the pot at the stop moves
      if (partYearOf(c.plan, NOW)) { onlyStopPotMoves(expect, keep(now), keep(was), PY_MOVES); return; }
      expect(keep(now)).toEqual(keep(was));
    }, 300000);
  }
});

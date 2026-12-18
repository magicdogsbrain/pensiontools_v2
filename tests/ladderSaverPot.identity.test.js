/**
 * 7.26.2: nothing moves but what was wrong.
 *
 * Every made-up plan under tests/ (as tests/heldToday.identity.test.js gathers them: the plan corpus, the stored shapes, the
 * walks' households) read on one day through every reader this release touches:
 *   - the settings as read (every key) and the engine's plan (the pots it buys from), on the plan's own way;
 *   - "Does it last?" on the plan's own way (the answer and its count: lastsRun.lastsOf);
 *   - a plan not locked: the same on a gilt ladder whose total is saved equal to its Settings pots (every bought way's
 *     fixture is saved so), so a plan still saving whose pension today is read from elsewhere is tried too;
 *   - the words for the futures that fell short (the Review and "From here", the Stress tester's "Why it might fall short")
 *     and the lock's refusal, from the plan's own test.
 * tests/fixtures/ladderSaverPot-before.json holds what 7.26.1's code gave for each, as a digest of each reading (written by
 * this file with UPDATE_7262_BEFORE=1 on that release's tree). Each plan that moves is named in MOVED with why.
 * Every person and figure is made up.
 */
import * as F1B from './helpers/oneFigureMoves.js';
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share counted as before (tests/helpers/spShareAsBefore.js): this test
// holds what it held before; the share itself and what it moves are held to tests/oneClock.identity.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { lastsOf } from '../src/answers/plan/lastsRun.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { lockFitOf } from '../src/services/PlanCommit.js';
import { lockFitWords } from '../src/ui/plannerWords.js';
import { whyShortHtml } from '../src/ui/stressResultView.js';
import * as fromHereView from '../src/ui/fromHereView.js';
import { withoutPotsAsOf } from '../src/services/PlanFromToday.js';
import { partYearOf, onlyStopPotMoves, PART_YEAR } from './helpers/partYearMoves.js';

const NOW = new Date(2026, 11, 12, 12, 0, 0);
const TODAY = '2026-12-12';
const N = 40;
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const plain = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));
const text = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const sum = (s) => (+s.equityMin || 0) + (+s.bondMin || 0) + (+s.cashTarget || 0) + (+s.diversifierStart || 0);

function corpus() {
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

/** The Review's sentence for the futures that fell short (7.26.1's own words where the shared one is not there yet). */
const d1 = (v) => (Math.round((+v || 0) * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 });
function reviewShortWords(d) {
  if (fromHereView.shortTimingWords) return fromHereView.shortTimingWords(d, { review: true });
  const t = d.timing;
  return 'When they fall short: the earliest at age ' + t.ages.earliest + '; half of them had fallen short by age ' + t.ages.middle + '. The futures that fell short lasted ' + d1(t.meanLasted) + ' years on average.';
}

/** The readings of one plan on its way. */
function wayReadings(plan) {
  const ss = effectiveStressSettings(plan, { now: NOW });
  const out = { settings: withoutPotsAsOf(ss) };
  const p = safe(() => enginePlanOf({ settings: ss, now: NOW.toISOString() }));
  out.engine = p && !p.threw ? { pot: p.pot, isa: p.isa } : p;
  out.lasts = safe(() => { const L = lastsOf(plan, { today: TODAY, futures: N, histories: false }); return L && L.a ? L.a : { none: true, state: L && L.state }; });
  if (p && !p.threw) {
    const q = { ...p, mcRuns: N };
    const r = safe(() => stressTestStrategy(ss.strategyId || 'pots-and-valves', q));
    if (r && !r.threw) {
      out.shortWords = safe(() => { const d = fromHereOf(r, q); return d && d.short ? reviewShortWords(d) : null; });
      out.why = safe(() => text(whyShortHtml(r, q)));
      out.fit = safe(() => lockFitWords(lockFitOf({ p: q, r })));
    } else out.run = r;
  }
  return out;
}

function readingsOf(plan) {
  const out = { own: safe(() => wayReadings(plan)) };
  if (!isLocked(plan)) out.ladder = safe(() => wayReadings(pinnedLadder(plan)));
  return plain(out);
}

const FIXTURE = 'tests/fixtures/ladderSaverPot-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
/** A digest per reading: own.settings, own.engine, …, ladder.settings, … */
const digestsOf = (r) => Object.fromEntries(Object.entries(r).flatMap(([way, v]) => (v && typeof v === 'object' && !v.threw ? Object.entries(v).map(([k, x]) => [way + '.' + k, sha(x)]) : [[way, sha(v)]])));

if (process.env.UPDATE_7262_BEFORE === '1') {
  const out = {};
  for (const c of CASES) out[c.name] = digestsOf(readingsOf(c.plan));
  writeFileSync(process.env.UPDATE_7262_OUT || FIXTURE, JSON.stringify(out, null, 1) + '\n');
}

const BEFORE = read(FIXTURE);

/**
 * The plans whose readings move, with the readings and why. Every other reading of every plan is identical: no plan's settings
 * as read, engine pots or "Does it last?" moved (no plan here is still saving with its own total away from its Settings pots).
 */
const FIT = 'the lock\'s refusal on a gilt ladder: the plan draws from now, so it says "Your pension (and ISA) come(s) to", not "when you stop", and "comes" for the pension alone';
const CANNOT = 'futures whose pots when work stops cannot buy the ladder: said as short from the start, apart from the rest, never as "lasted 0 years on average" or "a fall in markets in the early years"';
const BOTH = { 'ladder.shortWords': CANNOT, 'ladder.why': CANNOT };
const SP_DAY = 'its State Pension (an age given, no date saved) is counted from the day the plan\'s count of the person\'s age reaches it, not from 6 April';
const MOVED_BEFORE_F1B = ({
  'corpus 01-fresh-default.json': { 'ladder.fit': FIT },
  'walk households-a.json home 1': { 'ladder.fit': FIT },
  'walk households-a.json apart 1': BOTH,
  'walk households-a.json unmarried 1': BOTH,
  'walk households-b.json sameYear 0': BOTH,
  'walk households-b.json apart 0': BOTH,
  'walk households-b.json oneDrawing 0': BOTH,
  'walk households-b.json large 0': BOTH,
  'walk households-b.json large 1': BOTH,
  'walk savers.json large3 0': BOTH,
  // (F1c) an age the plan was given (67) and no date saved: its State Pension is counted from the day the plan's count of the person's age reaches 67, not from 6 April
  'corpus 11-guest-demo.json': { 'ladder.lasts': SP_DAY, 'own.lasts': SP_DAY }
});

// (F1b) a quarter of each payment tax-free: the ladder buys the smaller withdrawal, so it costs less and more is left over
// The Stress tester's reason box says the futures "fell short", the one count's words, where it said "ran out of money"
export const FELL_SHORT = 'the reason box says the futures "fell short before the plan ended", where it said "ran out of money"';
export const FELL_SHORT_PLANS = Object.freeze(['corpus 01-fresh-default.json', 'corpus 09-couple-a.json', 'corpus 11-guest-demo.json', 'stored linked-a.json',
  'walk households-a.json bigsmall 0', 'walk households-a.json finalsalary 0', 'walk households-a.json home 1']);
export const MOVED = Object.freeze(F1B.nameMoves(F1B.nameMoves(F1B.nameMoves({ ...MOVED_BEFORE_F1B }, F1B.TAX_FREE, ['ladder.lasts'], F1B.TAX_FREE_LASTS), F1B.PAYMENTS, ['own.lasts', 'ladder.lasts'], F1B.PAYMENTS_HELD), FELL_SHORT, ['own.why'], FELL_SHORT_PLANS));

describe('the corpus', () => {
  it('every plan here was read on 7.26.1 too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
});

/** (F2) What moves on a plan whose months to the stop are not whole years (tests/helpers/partYearMoves.js): built on the pot at the stop. */
const PY_MOVES = ['own.settings', 'own.engine', 'own.lasts', 'own.shortWords', 'own.why', 'own.fit', 'ladder.settings', 'ladder.engine', 'ladder.lasts', 'ladder.shortWords', 'ladder.why', 'ladder.fit'];
describe('7.26.2: every reading 7.26.1 gave, on every plan, except the moves named', () => {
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

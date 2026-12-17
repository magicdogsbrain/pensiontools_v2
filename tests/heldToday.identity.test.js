/**
 * What is held today (7.26.0): nothing moves where it was already right.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households) read on one day through every
 * reader 7.26.0 touches: the settings as read (every key), the pension, ISA and taxable account today, the pension and ISA
 * boxes, the mix today, the pots as last recorded, the start of a test from today, the Review's figures and lead, the Stress
 * tester's starting balances and the plan document's header. tests/fixtures/heldToday-before.json holds what 7.25.1's code
 * gave for each, as a digest of each reading (written by this file with UPDATE_HELD_BEFORE=1 on that release's tree): the
 * figures themselves stay in the fixtures they are read from.
 *
 *   - a locked plan: every reading identical;
 *   - a plan still saving: identical;
 *   - a plan that has stopped and is not locked, with no dated figure: identical;
 *   - a plan that has stopped and is not locked, with a dated figure: allowed to move, and each one that moves is named in
 *     MOVED below with why;
 *   - the two readers that now take the newest by date (the pension today, the mix today): each plan they move is named too.
 * Every person and figure is made up.
 */
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share counted as before (tests/helpers/spShareAsBefore.js): this test
// holds what it held before; the share itself and what it moves are held to tests/oneClock.identity.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { effectiveStressSettings, potsAsRecordedFor } from '../src/services/PlanReading.js';
import { mixTodayOf } from '../src/services/MovingByClass.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { tryStartOf } from '../src/answers/plan/lasts.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf } from '../src/reading/gather.js';
import { pensionToday, isaToday, giaToday, pensionBoxOf, isaBoxOf } from '../src/reading/money.js';
import { figuresLead } from '../src/ui/reviewView.js';
import { startSummaryHtml } from '../src/ui/startingPotsWords.js';
import { planDocumentHeaderHtml } from '../src/ui/components/PlanDocumentView.js';
import { partYearOf, onlyStopPotMoves, PART_YEAR } from './helpers/partYearMoves.js';

const NOW = new Date(2026, 11, 12, 12, 0, 0);
const TODAY = '2026-12-12';
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const plain = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));
const text = (html) => String(html || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/** Every made-up plan under tests/ (as tests/potsAsRecorded.test.js gathers them), locked or not. */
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

/** Every reading this release touches, for one plan, on NOW. The read-only marks a reader adds are left out of the settings. */
export function readingsOf(plan) {
  const ctx = contextFor(plan, { now: NOW, plans: [plan] });
  const ss = safe(() => effectiveStressSettings(plan, { now: NOW }));
  const settings = ss && !ss.threw ? (({ potsFrom: _mark, ...rest }) => rest)(ss) : ss;
  const base = safe(() => reviewBaseOf(plan, ctx, { settings: lastsInputOf(plan, ctx).settings }));
  const P = safe(() => potsAsRecordedFor(plan, { now: NOW }));
  const start = safe(() => tryStartOf(plan, { today: TODAY }));
  return plain({
    settings,
    pensionToday: safe(() => pensionToday(plan, ctx)), isaToday: safe(() => isaToday(plan, ctx)), giaToday: safe(() => giaToday(plan, ctx)),
    pensionBox: safe(() => { const b = pensionBoxOf(plan, ctx); return b ? { value: b.value, today: b.today, pots: b.pots } : null; }),
    isaBox: safe(() => isaBoxOf(plan, ctx)),
    mixToday: safe(() => { const m = mixTodayOf(plan, { settings: ss }); return { amounts: m.amounts, source: m.source, month: m.month }; }),
    pots: P && !P.threw ? { source: P.source, asOf: P.asOf, parts: P.parts.map((x) => ({ ...x, value: Math.round(x.value) })), missing: P.missing } : P,
    start: start && !start.threw ? { pot: start.pot, isa: start.isa } : start,
    figures: base && !base.threw ? base.figures : base,
    lead: base && !base.threw ? safe(() => figuresLead(base)) : null,
    stressWords: ss && !ss.threw ? safe(() => text(startSummaryHtml(ss, { locked: isLocked(plan), now: NOW }))) : null,
    // (7.35.0) a document of a way that holds pots, or one that records what was held, says its pots "Tested on"
    // (PlanDocument.testedNotPriced): read as the tree these digests came from said it, "Priced on"
    docHeader: plan.planDocument ? safe(() => text(planDocumentHeaderHtml(plan.planDocument)).replace(/Tested on(?=£)/g, 'Priced on')) : null
  });
}

const FIXTURE = 'tests/fixtures/heldToday-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
/** A plan's readings as the fixture keeps them: whether it has stopped (from the settings), then one digest a reading. */
export function digestsOf(r) {
  const out = { retired: r.settings && typeof r.settings === 'object' && 'retired' in r.settings ? r.settings.retired : null };
  for (const [k, v] of Object.entries(r)) out[k] = sha(v);
  return out;
}

if (process.env.UPDATE_HELD_BEFORE === '1') {
  const out = {};
  for (const c of CASES) out[c.name] = digestsOf(readingsOf(c.plan));
  writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
}

const BEFORE = read(FIXTURE);

/**
 * The plans that move, each with why: stopped, not locked, and a dated figure they now start from; or a reader that now
 * takes the newest by date. Every other plan reads exactly as 7.25.1 read it.
 */
const HELD_READINGS = ['settings', 'pensionToday', 'isaToday', 'giaToday', 'pensionBox', 'isaBox', 'start', 'figures', 'lead', 'stressWords'];
export const MOVED = Object.freeze({
  'corpus 08-dotted-keys.json': { why: 'stopped, not locked, months recorded before it was unlocked: read from its May 2026 record', readings: HELD_READINGS },
  'corpus 12-lumpy-db-gia.json': { why: 'stopped, not locked, a saved list dated 11 September 2026: read from it, its pots placed on that day', readings: HELD_READINGS },
  'stored saved-list.json': { why: 'the same plan stored at version 4, its statement of what is held: read from it, placed on that day', readings: HELD_READINGS },
  'corpus 18-moved-to-new-plan-next.json': { why: 'the plan that carries a closed one on, its list dated 5 March 2025: the same pots, said where from, run from that day (its year 0), not today', readings: HELD_READINGS },
  'stored successor.json': { why: 'the same plan stored at version 4', readings: HELD_READINGS }
});

/**
 * Item 2: the mix today takes the newest by date (MovingByClass.mixTodayOf), on any plan, locked or not: a statement of what
 * is held dated after the newest month recorded is now read over that month. Only `mixToday` may move on these.
 */
export const MIX_MOVED = Object.freeze({
  'corpus 19-back-to-work.json': 'its list (June 2025) is newer than its newest record (May 2025)',
  'corpus 18-moved-to-new-plan.json': 'the closed plan: its list (March 2025) is newer than its newest record (February 2025)',
  'stored closed.json': 'the same closed plan stored at version 4'
});

/**
 * (7.26.1) A locked plan's starting balances on the Stress tester say the pots it was locked with, and where its document
 * says they came from, in the one wording (src/reading/potsFrom.js), never "Edit them in the Settings tab": a locked plan's
 * settings cannot be edited. Only `stressWords` may move on these, each named; everything else reads as 7.25.1 read it.
 */
const LOCKED = 'a locked plan: its starting balances are the pots it was locked with';
export const LOCKED_START_WORDS = Object.freeze({
  'corpus 03-gilt-ladder-locked.json': LOCKED + ' (its ladder is bought from them)',
  'corpus 04-buckets-running.json': LOCKED,
  'corpus 06-pre-6.4-no-timing.json': LOCKED,
  'corpus 13-stopped-drawing-since.json': LOCKED,
  'corpus 18-moved-to-new-plan.json': LOCKED + ' (a closed plan)',
  'corpus 19-back-to-work.json': LOCKED,
  'corpus 20-locked-start-after-stop.json': LOCKED,
  'stored closed.json': LOCKED + ' (the closed plan stored at version 4)',
  'stored locked-before-charges.json': LOCKED,
  'stored locked-ladder-before-kept-yield.json': LOCKED + ' (its ladder is bought from them)',
  'stored locked-with-months.json': LOCKED,
  'walk households-a.json locked 0': LOCKED,
  'walk households-b.json ladder 1': LOCKED + ' (its ladder is bought from them)'
});

describe('the corpus', () => {
  it('every plan here was read on 7.25.1 too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
  it('it holds locked plans, plans still saving and plans that have stopped and are not locked', () => {
    const kinds = { locked: 0, saving: 0, stopped: 0 };
    for (const c of CASES) {
      if (isLocked(c.plan)) kinds.locked++;
      else if (BEFORE[c.name].retired === false) kinds.saving++;
      else kinds.stopped++;
    }
    expect(kinds.locked).toBeGreaterThanOrEqual(5);
    expect(kinds.saving).toBeGreaterThanOrEqual(3);
    expect(kinds.stopped).toBeGreaterThanOrEqual(3);
  });
});

describe('nothing moves where it was already right: every reading 7.25.1 gave, on every plan not named in MOVED', () => {
  for (const c of CASES) {
    it(c.name + (MOVED[c.name] ? ' (moves: ' + MOVED[c.name].why + ')' : MIX_MOVED[c.name] ? ' (the mix today moves: ' + MIX_MOVED[c.name] + ')' : '') + (LOCKED_START_WORDS[c.name] ? ' (7.26.1: ' + LOCKED_START_WORDS[c.name] + ')' : '') + (partYearOf(c.plan, NOW) ? ' (the settings move: ' + PART_YEAR + ')' : ''), () => {
      const r = readingsOf(c.plan);
      const now = digestsOf(r);
      const was = { ...BEFORE[c.name] };
      if (LOCKED_START_WORDS[c.name]) {
        expect(isLocked(c.plan)).toBe(true);
        expect(now.stressWords, 'the starting balances move').not.toBe(was.stressWords);
        expect(r.stressWords).toMatch(/the pots your plan was locked with/);
        expect(r.stressWords).not.toMatch(/Edit them/);
        was.stressWords = now.stressWords;
      }
      if (MIX_MOVED[c.name] && !MOVED[c.name]) {
        expect(now.mixToday, 'the mix today moves').not.toBe(was.mixToday);
        expect({ ...now, mixToday: null }).toEqual({ ...was, mixToday: null });
        return;
      }
      // (F2) a saver whose months to the stop are not whole years: the pot at the stop in its settings counts those months
      if (!MOVED[c.name] && partYearOf(c.plan, NOW)) { onlyStopPotMoves(expect, now, was, ['settings']); return; }
      if (!MOVED[c.name]) { expect(now).toEqual(was); return; }
      expect(isLocked(c.plan), 'a locked plan never moves').toBe(false);
      const keys = Object.keys(was).filter((k) => now[k] !== was[k]);
      expect(keys.length, 'it moves').toBeGreaterThan(0);
      for (const k of keys) expect(MOVED[c.name].readings, k + ' moved').toContain(k);
    });
  }
});

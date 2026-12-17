/**
 * Facts put right under the lock (services/FactChange.js, FactReview.js): a plan with nothing put right reads as before.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households, and the three plans made for the
 * facts: Jo, Sam, Pat) read on one day through every reader this work touches: the Review's sections with its life timeline
 * (its line of ages, "Where you are now", "Coming up", "In short"), the timeline's marks, "Coming up" as read, the income
 * page's saved figures and the State Pension as every page reads it, the plan document's where-am-I, and the list of facts
 * put right under the plan document. Stripped before the digest: the quiet links "Not right? You can put it right." (the
 * (7.32.0) the link "Not right? You can say what you hold." to the card on Settings is taken out the same way (tests/heldSay.test.js).
 * only new words on a page a plan with nothing put right can show besides the Settings card, which no reader here draws).
 * tests/fixtures/factsUnderLock-before.json holds what 7.28.1's code (646d2018) gave for each, as a digest of each reading
 * (written by this file with UPDATE_FACTS_BEFORE=1 on that tree). Each plan that moves is named in MOVED with why.
 * Every person and figure is made up.
 */
import * as F1B from './helpers/oneFigureMoves.js';
import { describe, it, expect, vi } from 'vitest';
// (7.36.0, one clock) the State Pension's first-year share counted as before (tests/helpers/spShareAsBefore.js): this test
// holds what it held before; the share itself and what it moves are held to tests/oneClock.identity.test.js
vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
import { spDayAgeAsBefore } from './helpers/spDayAgeAsBefore.js';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { effectiveStressSettings, whereAmIFor } from '../src/services/PlanReading.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { sectionsOf } from '../src/ui/reviewView.js';
import { toldAsBefore } from './helpers/toldAsBefore.js';   // (7.36.0) the Review's and the strip's new words, put back
import { contextFor } from '../src/reading/context.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { savedIncome } from '../src/answers/plan/income.js';
import { statePensionOf } from '../src/reading/statePension.js';
import { partYearOf, onlyStopPotMoves, PART_YEAR } from './helpers/partYearMoves.js';

// this work's list under the plan document; absent on 7.28.1
const LIST = '../src/ui/factChangeView.js';
const listMod = existsSync('src/ui/factChangeView.js') ? await import(/* @vite-ignore */ LIST) : null;

const NOW = new Date(2026, 11, 14, 12, 0, 0);
const TODAY = '2026-12-14';
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const safe = (fn) => { try { return fn(); } catch (e) { return { threw: String(e && e.message) }; } };
const plain = (x) => JSON.parse(JSON.stringify(x === undefined ? null : x));
/** The page's words, the quiet links taken out (an anchor carrying data-fact-link; a paragraph left holding only one). */
const unlinked = (html) => String(html || '').replace(/\s*<a [^>]*data-(?:fact|held)-link[^>]*>[^<]*<\/a>/g, '').replace(/<p class="rv-noprint rv-fact-link"[^>]*>\s*<\/p>/g, '');
const text = (html) => unlinked(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^(\d\d|facts)-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, raw: read(join(plans, f)) });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, raw: { id: f.replace(/\.json$/, ''), ...read(join(v4, f)) } });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, raw: p }); });
  }
  return out.map((x) => ({ ...x, plan: asRead(x.raw) }));
}

function readingsOf(plan) {
  const settings = effectiveStressSettings(plan, { now: NOW });
  const out = {};
  const ctx = safe(() => contextFor(plan, { now: NOW, plans: [plan] }));
  out.timeline = safe(() => lifeTimelineOf(plan, { now: NOW, settings }));
  // a stretch's `comesYear` (F3: what comes in anyway, a year over the stretch's own months) is a figure added beside the ones
  // 7.28.1 read, not one of them moved: the digest is of the timeline as 7.28.1 had it; the words it changes are in the review
  const asThen = (T) => (T && Array.isArray(T.stretches) ? { ...T, stretches: T.stretches.map(({ comesYear, ...st }) => st) } : T);
  const timelineThen = asThen(out.timeline);
  out.review = safe(() => {
    const base = reviewBaseOf(plan, ctx, { settings });
    return sectionsOf({ ...base, timeline: out.timeline && !out.timeline.threw ? out.timeline : null }).map((x) => ({ id: x.id, text: toldAsBefore(text(x.html)) }));
  });
  out.comingUp = safe(() => reviewBaseOf(plan, ctx, { settings }).comingUp);
  // (F1c) where a State Pension's age comes from, the law's age and its day are facts added beside the ones 7.28.1 read, not
  // ones moved: the digest is of the readings as 7.28.1 had them; the figures and words they change are named below
  // (F1d) the law's months and the age in words are facts added beside them too; so are a weekly figure that does not make the yearly one counted (differs) and its year (weekYear)
  const spThen = (sp) => { if (!sp || typeof sp !== 'object') return sp; const { ageFrom, lawAge, lower, ageGiven, day, dayWords, dayFrom, paidBeforeStart, months, ageWords, lawMonths, lawWords, startMonths, startAgeWords, differs, weekYear, ...rest } = sp; return rest; };
  out.income = safe(() => { const i = savedIncome(plan, { today: TODAY }); return i && i.sp ? { ...i, sp: spThen(i.sp) } : i; });
  out.statePension = safe(() => spThen(statePensionOf(plan, { now: NOW })));
  out.where = safe(() => whereAmIFor(plan, { now: NOW }));
  out.list = safe(() => (listMod ? text(listMod.factChangesListHtml(plan, { now: NOW })) : ''));
  return plain({ ...out, timeline: timelineThen });
}

const FIXTURE = 'tests/fixtures/factsUnderLock-before.json';
const CASES = corpus();
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
const digestsOf = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, sha(v)]));

if (process.env.UPDATE_FACTS_BEFORE === '1') {
  const out = {};
  for (const c of CASES) out[c.name] = digestsOf(readingsOf(c.plan));
  writeFileSync(process.env.UPDATE_FACTS_OUT || FIXTURE, JSON.stringify(out, null, 1) + '\n');
}

const BEFORE = read(FIXTURE);

/**
 * The plans whose readings move, with the readings and why. Every other reading of every plan is identical to 7.28.1's.
 */
const NOTICE = 'its months count other income in a tax year the plan counts none: "Where you are now" says so (the notice)';
// (7.32.0, the Decision tool's figures) what was taken this tax year said under its one label, "Income this tax year before
// tax", with what it is made of (src/reading/takenThisYear.js); where-am-I carries those parts beside the same figures
const TAKEN = 'what was taken this tax year is said as "Income this tax year before tax", with what it is made of; the figures are the same';
const PARTS = 'where-am-I carries the parts of what was taken this tax year (pension, ISA, account, pots, other income) beside the same figures';
const both = { review: TAKEN, where: PARTS };
const MOVED_BEFORE = {
  'corpus facts-jo-final-salary.json': { review: NOTICE + '; and ' + TAKEN, where: PARTS },
  'corpus 03-gilt-ladder-locked.json': both,
  'corpus 04-buckets-running.json': both,
  'corpus 05-saver-committed.json': { where: PARTS },
  'corpus 13-stopped-drawing-since.json': both,
  'corpus 18-moved-to-new-plan.json': both,
  'corpus 19-back-to-work.json': both,
  'corpus 20-locked-start-after-stop.json': both,
  'corpus facts-pat-lump-sum.json': both,
  'corpus facts-sam-state-pension.json': both,
  'stored closed.json': both,
  'stored locked-ladder-before-kept-yield.json': both,
  'stored locked-with-months.json': both,
  'stored saver-from-answer.json': { where: PARTS },
  'walk households-a.json locked 0': both,
  'walk households-b.json ladder 1': both
};
// (F2) the tax year as set up, said three ways each with its label: from the pension before tax, all income before tax and
// after tax; and a part year's month worked out on a whole year's tax says so
const F2 = 'the month this tax year was set up at says which figure is from the pension before tax and which after tax, and a part year\'s whole-year month says it is taxed as a whole tax year';
const F_MOVES = [
  [F2, 'review', ['corpus 03-gilt-ladder-locked.json', 'corpus 04-buckets-running.json', 'corpus 06-pre-6.4-no-timing.json', 'corpus 08-dotted-keys.json',
    'corpus 13-stopped-drawing-since.json', 'corpus 20-locked-start-after-stop.json', 'corpus facts-jo-final-salary.json', 'corpus facts-pat-lump-sum.json',
    'corpus facts-sam-state-pension.json', 'stored locked-before-charges.json', 'stored locked-ladder-before-kept-yield.json', 'stored locked-with-months.json',
    'walk households-a.json locked 0', 'walk households-b.json ladder 1']]
];
// (F5) ages, one rule: a stop said at the age on the last day of the month work stopped (a birthday in that month is in it),
// and "from the start of this tax year" at the age on 6 April, not the age the tax year is labelled with
const F5 = 'the stop is said at the age on the last day of the month work stopped, and the start of this tax year at the age on that day';
F_MOVES.push([F5, 'timeline', ['corpus 12-lumpy-db-gia.json', 'corpus 13-stopped-drawing-since.json', 'corpus 18-moved-to-new-plan-next.json', 'corpus 18-moved-to-new-plan.json',
  'corpus 19-back-to-work.json', 'corpus facts-pat-lump-sum.json', 'stored closed.json', 'stored saved-list.json', 'stored successor.json',
  'walk households-a.json locked 0', 'walk households-b.json ladder 1']]);
F_MOVES.push([F5, 'review', ['corpus 12-lumpy-db-gia.json', 'stored saved-list.json']]);
// (F6) the final-salary pension's line says its age, and "has been paid since" once the plan's year it starts in has begun
const F6 = 'the final-salary pension is said with its age, and as paid since then once its year has begun';
F_MOVES.push([F6, 'timeline', ['walk households-a.json finalsalary 0', 'walk households-a.json home 0']]);
F_MOVES.push([F6, 'review', ['walk households-a.json finalsalary 0', 'walk households-a.json home 0']]);
// (F1c) a State Pension with no date saved and an age the plan was given (its State Pension age as the plan holds it) is counted
// from the day the plan's count of the person's age reaches that age, not from 6 April: its first tax year is that day's share
// of it, and the line says the day
const F1C_DAY = 'its State Pension (no date saved, an age given) is counted from the day the plan\'s count of the person\'s age reaches it, not from 6 April, and the line says that day';
F_MOVES.push([F1C_DAY, 'timeline', ['corpus 11-guest-demo.json']]);
F_MOVES.push([F1C_DAY + ' (the Review says the age the plan was given and that day)', 'review', ['corpus 11-guest-demo.json']]);
// (F1b) the income step names the prices it is in, in the same words on every page
F_MOVES.push([F1B.PRICES, 'review', F1B.PRICES_ALL]);
// (F1b) a plan read as what is held, dated before today, is priced from today: the payments left in today's tax year
F_MOVES.push([F1B.PAYMENTS, 'income', F1B.PAYMENTS_HELD]);
// (known list 4) a State Pension already being paid: the life line says "has been paid since" at the age on its day, never
// "starts at" a day gone
F_MOVES.push(['the life line says a State Pension already being paid "has been paid since" its day', 'timeline', ['walk households-a.json apart 0', 'walk households-a.json unmarried 0', 'walk households-a.json single 0']]);
function movedOf() {
  const out = Object.fromEntries(Object.entries(MOVED_BEFORE).map(([k, v]) => [k, { ...v }]));
  for (const [why, key, names] of F_MOVES) for (const n of names) { out[n] = out[n] || {}; out[n][key] = out[n][key] ? out[n][key] + '; and ' + why : why; }
  return Object.freeze(out);
}
export const MOVED = movedOf();

describe('the corpus', () => {
  it('every plan here was read on 7.28.1 too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
  it('the corpus holds locked plans with months recorded, and plans not locked', () => {
    const locked = CASES.filter((c) => c.plan.decisionTool && c.plan.decisionTool.settings && c.plan.decisionTool.settings.locked);
    expect(locked.length).toBeGreaterThan(3);
    expect(locked.some((c) => (c.plan.decisionTool.history || []).length > 0)).toBe(true);
    expect(CASES.length - locked.length).toBeGreaterThan(3);
  });
});

/** (F2) What moves on a plan whose months to the stop are not whole years (tests/helpers/partYearMoves.js): built on the pot at the stop. */
const PY_MOVES = ['timeline', 'income'];
describe('a plan with nothing put right reads as 7.28.1 read it, the quiet links aside, except the moves named', () => {
  for (const c of CASES) {
    const named = MOVED[c.name] || {};
    it(c.name + (Object.keys(named).length ? ' (moves: ' + Object.entries(named).map(([k, v]) => k + ', ' + v).join('; ') + ')' : ''), () => {
      // (7.36.0, not-fixed item 3) a saved State Pension date's age said as the code before said it (tests/helpers/spDayAgeAsBefore.js)
      const now = digestsOf(spDayAgeAsBefore(c.plan, NOW)(readingsOf(c.plan)));
      const was = BEFORE[c.name];
      // (F2) a saver whose months to the stop are not whole years: only what is built on the pot at the stop moves
      if (partYearOf(c.plan, NOW)) { const keep = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !named[k])); onlyStopPotMoves(expect, keep(now), keep(was), PY_MOVES); }
      for (const k of Object.keys(was)) {
        if (named[k]) { expect(now[k], k + ' was named as moving').not.toBe(was[k]); continue; }
        if (partYearOf(c.plan, NOW)) continue;
        expect(now[k], k).toBe(was[k]);
      }
    });
  }
});

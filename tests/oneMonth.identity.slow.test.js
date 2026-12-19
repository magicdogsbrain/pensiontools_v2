/**
 * The plan's month from the pension, one figure on every page (the one-month round): what moves and what does not.
 *
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), Alex on both ways, Pat with and
 * without the list, Kim, Jo with and without what she takes kept, and the old lock of tests/ladderStepApart.test.js, read on one
 * day through the pages that say the plan's month: the where-you-are strip, This period's month (the figure it is worked out on
 * and its note), the month answer before the year is set up, and History's Plan vs actual (its line and each year's month).
 * tests/fixtures/oneMonth-before.json holds what the code before this change gave (cc2c85f5), written by this file with
 * UPDATE_ONE_MONTH_BEFORE=1 on that tree. The figures are kept as they read, so a move is said before and after. Only what is
 * named moves (MOVES). Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { alexPlan } from './helpers/alexPots.js';
import { patPlan, patWithoutList, PAT_OPEN } from './helpers/patHeld.js';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { joTakePlan, JO_TAKE_NOW } from './helpers/joTake.js';
import { at } from './helpers/joOneAnswer.js';
import { contextFor } from '../src/reading/context.js';
import { incomeStepsOf } from '../src/reading/income.js';
import { whereAmIFor } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { getTaxYearFromDate } from '../src/services/legacyDecision.js';
import { ladderMonthsOf } from '../src/ui/planStartUi.js';
import { planMonthOf } from '../src/answers/plan/month.js';

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw, now = NOW) => upgradeScenario(upToDateSeed(raw, now), { now }).scenario;
const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();

function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, plan: asRead(read(join(plans, f))), now: NOW });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, plan: asRead({ id: f.replace(/\.json$/, ''), ...read(join(v4, f)) }), now: NOW });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, plan: asRead(p), now: NOW }); });
  }
  out.push({ name: 'alex pots-and-valves', plan: alexPlan('pots-and-valves'), now: NOW });
  out.push({ name: 'alex buckets-in-order', plan: alexPlan('buckets-in-order'), now: NOW });
  out.push({ name: 'pat without the list', plan: patWithoutList(), now: PAT_OPEN });
  out.push({ name: 'pat with the list', plan: patPlan(), now: PAT_OPEN });
  out.push({ name: 'kim', plan: kimPlan(), now: KIM_OPEN });
  out.push({ name: 'jo, nothing kept', plan: joTakePlan({ kept: false }), now: JO_TAKE_NOW });
  out.push({ name: 'jo, what she takes kept', plan: joTakePlan(), now: JO_TAKE_NOW });
  const OLD = join('tests', 'fixtures', 'one-answer', 'jo-ladder-locked-before-the-step-fix.json');
  out.push({ name: 'jo, the old lock', plan: asRead(read(OLD)), now: NOW });
  return out;
}

const safe = (f) => { try { return f(); } catch (e) { return 'threw: ' + String(e && e.message).slice(0, 80); } };
const pad = (n) => String(n).padStart(2, '0');
/** The pages that say the plan's month, read on `now`. */
function monthReadingsOf(plan, now) {
  return at(now, () => {
    const ym = now.getFullYear() + '-' + pad(now.getMonth() + 1);
    const key = getTaxYearFromDate(ym);
    const strip = safe(() => {
      const st = incomeStepsOf(plan, contextFor(plan, { now, plans: [plan] })).steps;
      const t = text(whereAmIHtml(whereAmIFor(plan, { now }), null, { steps: st }));
      const m = /The plan pays [^.]*\./.exec(t);
      return m ? m[0] : null;
    });
    const month = safe(() => {
      const I = monthInputsOf(plan, { now });
      const d = decideMonth(I, ym, { equity: 100000, bond: 200000, cash: 40000, isa: 0, diversifier: 0, gia: 0 }, {});
      const ov = d && d.strategyOverlay;
      if (!ov) return null;
      const m = /The plan pays [^.]*\./.exec(String(ov.note || ''));
      return { floor: ov.floorMonthly, said: m ? m[0] : null };
    });
    const answer = safe(() => { const a = planMonthOf(plan, key, ym, now); return a ? a.amount : null; });
    const history = safe(() => {
      const hist = (plan.decisionTool && Array.isArray(plan.decisionTool.history)) ? plan.decisionTool.history : [];
      const by = {};
      hist.forEach((h) => { if (h && h.taxYear) (by[h.taxYear] = by[h.taxYear] || []).push(h); });
      if (!by[key]) by[key] = [{ taxYear: key }];
      const keyed = Object.fromEntries(Object.keys(by).sort().map((k, i) => [i, by[k]]));
      const L = ladderMonthsOf(plan, keyed, { now });
      return { line: text(L.hint) || null, months: Object.keys(keyed).map((i) => { const x = L.of(+i); return x ? Math.round(x.monthly) : null; }) };
    });
    return { strip, month, answer, history };
  });
}

const FIXTURE = 'tests/fixtures/oneMonth-before.json';
const CASES = corpus();

/** The readings that move, by plan, each with why. */
const RUN = 'the plan’s month is the one figure the count is made on: the year’s income less the State Pension, other income and a lump sum spent on it, as the facts stand today (src/reading/planMonth.js)';
const HIST_LADDER = 'History’s line says the one figure’s rule; a year before this one reads its records’ standard draw';
const APART = 'the ladder repays another sum than the plan takes: said as “your ladder was built to repay £X …; your plan takes £Y”';
const LINE = 'History’s line says the one figure’s rule (“the year’s income less the State Pension and other income, as the facts stand today”), where it said “its ladder’s … raised with prices since”; the months as before';
const EARLIER = 'a tax year before this one reads as its records say (their standard draw), and the line says so';
// (the income and age round) one reader of the plan's month for every way, from the one test's own plan: an unlocked plan has
// its figure on History; a way that shares the year between the pension and the ISA (Pots & Valves, Buckets in order, the other
// floor ways) fixes no month from the pension, so History sets its income in all against the plan's and its line says the year's
// income and how the way takes it, and the retired month answer says no month, where both read the plan document's row
const INCOME = '(the income and age round) the plan’s month by the one reader: History says the year’s income where the way shares it between the pension and the ISA (its month column empty, the line the lead sentence), an unlocked plan’s figure where it had none; the month answer says no month from the pension on such a way';
const INCOME_MOVES = Object.freeze({
  'corpus 01-fresh-default.json': ['history'],
  'corpus 02-pnv-draft.json': ['history'],
  'corpus 04-buckets-running.json': ['answer', 'history'],
  'corpus 08-dotted-keys.json': ['history'],
  'corpus 09-couple-a.json': ['history'],
  'corpus 11-guest-demo.json': ['history'],
  'corpus 18-moved-to-new-plan-next.json': ['history'],
  'corpus 18-moved-to-new-plan.json': ['answer'],
  'corpus 19-back-to-work.json': ['answer'],
  'stored closed.json': ['answer'],
  'stored linked-a.json': ['history'],
  'stored locked-with-months.json': ['answer', 'history'],
  'stored open-pots-and-valves.json': ['history'],
  'stored successor.json': ['history'],
  'walk households-a.json same 0': ['history'],
  'walk households-a.json same 1': ['history'],
  'walk households-a.json apart 0': ['history'],
  'walk households-a.json finalsalary 0': ['history'],
  'walk households-a.json finalsalary 1': ['history'],
  'walk households-a.json bigsmall 0': ['history'],
  'walk households-a.json bigsmall 1': ['history'],
  'walk households-a.json unmarried 0': ['history'],
  'walk households-a.json home 0': ['history'],
  'walk households-a.json home 1': ['history'],
  'walk households-a.json single 0': ['history'],
  'walk households-b.json oneDrawing 1': ['history'],
  'alex pots-and-valves': ['answer', 'history'],
  'alex buckets-in-order': ['answer', 'history']
});
// (small things, b) the words for a rise assumed, one plain sentence, one year or several (planPrices.assumedRisesWords): "The
// rise for 2025/26 is assumed at 4%, as none is entered for it." is now "No price rise is entered for 2025/26, so it is assumed
// at 4%." (the months as before)
const RISE = 'the words for the rise assumed for 2025/26: “No price rise is entered for 2025/26, so it is assumed at 4%.”';
const MOVES_BEFORE = Object.freeze({
  'corpus 03-gilt-ladder-locked.json': { history: LINE },
  'corpus 07-pre-6.13-flat-params.json': { history: 'a gilt ladder plan not locked: History says the one figure (£2,583) and its line, where it said the yardstick’s draw' },
  'corpus 13-stopped-drawing-since.json': { history: LINE + '; ' + EARLIER },
  'corpus 18-moved-to-new-plan.json': { history: EARLIER + ' (the months as before); and ' + RISE },
  'corpus 19-back-to-work.json': { history: EARLIER + ': 2024/25 £1,892 → £1,924 and 2025/26 £1,984 → £2,001, what their records were worked out on, where they said the plan document’s row' },
  'stored closed.json': { history: EARLIER + ' (the months as before); and ' + RISE },
  'walk households-a.json locked 0': { history: LINE + '; ' + EARLIER },
  'walk households-b.json ladder 1': { history: LINE + '; ' + EARLIER },
  'pat without the list': { history: LINE },
  'pat with the list': { history: LINE },
  kim: { history: LINE },
  'jo, nothing kept': { history: LINE },
  'jo, what she takes kept': { history: LINE },
  'jo, the old lock': {
    strip: RUN + ': £1,867 → £1,757 a month (£22,400 → £21,082 a year)',
    month: RUN + ': the month is worked out on £1,757 (was £1,867), its note says it',
    answer: RUN + ': £1,867 → £1,757',
    history: RUN + ': £1,867 → £1,757; ' + APART
  }
});
// (7.45.0) Pots & Valves with a lump sum that pays all of 2026/27: History's line gains that year's income line, ending "Pots &
// Valves takes nothing from your pension this year", where before the plan's one reader gave no answer for such a year (its
// month has no figure, as the way fixes none: this file's reading rounds that to 0 where it read null before). Words only.
const NOTHING = '(7.45.0) a year the pots pay nothing of has its income line on History';
const NOTHING_MOVES = Object.freeze({ 'corpus 12-lumpy-db-gia.json': { history: NOTHING }, 'stored saved-list.json': { history: NOTHING } });
export const MOVES = Object.freeze(Object.fromEntries([...new Set([...Object.keys(MOVES_BEFORE), ...Object.keys(INCOME_MOVES), ...Object.keys(NOTHING_MOVES)])].map((n) => [n, {
  ...(MOVES_BEFORE[n] || {}), ...Object.fromEntries((INCOME_MOVES[n] || []).map((k) => [k, INCOME])), ...(NOTHING_MOVES[n] || {})
}])));

if (process.env.UPDATE_ONE_MONTH_BEFORE === '1') {
  describe('writing the readings of this tree', () => {
    it('every plan', () => {
      const out = {};
      for (const c of CASES) out[c.name] = monthReadingsOf(c.plan, c.now);
      writeFileSync(FIXTURE, JSON.stringify(out, null, 1) + '\n');
    }, 3_600_000);
  });
} else {
  const BEFORE = existsSync(FIXTURE) ? read(FIXTURE) : {};
  describe('the corpus', () => {
    it('every plan here was read before this change too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
  });
  describe('every reading is as before, bar the ones named', () => {
    for (const c of CASES) {
      it(c.name, () => {
        const now = monthReadingsOf(c.plan, c.now);
        const b = BEFORE[c.name] || {};
        const moved = Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(b[k])).sort();
        if (process.env.SHOW_ONE_MONTH_MOVES === '1' && moved.length) console.log('MOVES ' + c.name + ' ' + JSON.stringify(Object.fromEntries(moved.map((k) => [k, { before: b[k], after: now[k] }]))));
        expect(moved, c.name).toEqual(Object.keys((MOVES[c.name] || {})).sort());
      }, 300_000);
    }
  });
}
export { RUN, HIST_LADDER, APART };

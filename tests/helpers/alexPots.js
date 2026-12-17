/**
 * Alex, made up for the test today on what is held on Pots & Valves and Buckets in order. Every figure is invented.
 *
 * Alex is Jo's age (tests/helpers/joOneAnswer.js: the same draft, income and State Pension) and draws on Pots & Valves with a
 * small sleeve of gold and trend funds. The plan was locked on 14 September 2026 on that day's pots; October was recorded much
 * as the plan holds, and November from a platform that shows far more in shares and in gold and trend, and less in bonds and
 * cash, than the plan's pots. Alex opens the pages on 11 December 2026. The tax year 2026/27, the plan's first, is set up the
 * day the plan is locked by the planner's own set-up (answers/plan/month.js taxYearPatch, its figures as suggested): the plan's
 * own first income step, no year of prices laid on it.
 *
 *   buildAlex({ way })     the plan, made through the app's own lock and month code (writes nothing); `way` 'pots-and-valves'
 *                          (the default) or 'buckets-in-order'
 *   ALEX_FILE, ALEX_BUCKETS_FILE   tests/fixtures/one-answer/alex-*.json, the plans as built (the tests read them)
 *   alexPlan(way)          the fixture, read and brought up to date on JO_OPEN
 *   alexWithNovember(plan, { total, cash, bonds, diversifiers })   the same plan with its November record typed again (in memory)
 *   ALEX_POTS, ALEX_NOVEMBER       the pots locked and the November record
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { joDraft, asRead, lockOn, at, JO_LOCK, JO_LOCK_DAY, JO_OPEN } from './joOneAnswer.js';
import { monthInputsOf, decideMonth, recordOf } from '../../src/services/MonthDecision.js';
import { splitFromPlatform, enteredBlock } from '../../src/services/MonthlyEntry.js';
import { defaultTaxYearConfig } from '../../src/models/TaxYear.js';
import { taxYearPatch } from '../../src/answers/plan/month.js';
import { applyPatch } from '../../src/answers/plan/about.js';

export const ALEX_FILE = join(process.cwd(), 'tests', 'fixtures', 'one-answer', 'alex-pots-with-shares.json');
export const ALEX_BUCKETS_FILE = join(process.cwd(), 'tests', 'fixtures', 'one-answer', 'alex-buckets-with-shares.json');
export const ALEX_POTS = Object.freeze({ pension: Object.freeze({ equity: 118000, bond: 62000, cash: 26000, diversifiers: 9000 }), isa: 14000 });
/** November, from the platform: the total, and of which cash, bond funds or gilts, and gold and trend (shares are the rest). */
export const ALEX_NOVEMBER = Object.freeze({ total: 213400, cash: 12000, bonds: 30000, diversifiers: 21000 });

export function alexDraft(way = 'pots-and-valves') {
  const P = ALEX_POTS.pension;
  const p = joDraft({ pension: { equity: P.equity, bond: P.bond, cash: P.cash }, isa: ALEX_POTS.isa });
  p.id = way === 'buckets-in-order' ? 'AlexBuckets' : 'AlexPots'; p.name = 'Alex';
  p.planDetails = { ...p.planDetails, name: 'Alex’s plan', description: 'Stopped work in March 2026' };
  const s = p.stressTool.settings;
  s.strategyId = way;
  s.diversifierStart = P.diversifiers;
  s.strategyParams = way === 'buckets-in-order' ? { bucketBand: 10 } : {};
  // no tax year carried from another plan: the first is set up on the plan's own figures once it is locked (buildAlex)
  p.decisionTool.taxYears = {};
  return p;
}

/** The plan's first tax year set up on the day, by the planner's own set-up with every box as it suggests. */
export function setUpFirstYear(plan, { now, today }) {
  return at(now, () => {
    const P = taxYearPatch(plan, {}, { today });
    if (!P.ok) throw new Error('the tax year could not be set up: ' + P.problem);
    return applyPatch(plan, P.patch);
  });
}

/** A month recorded from the platform view (the gold and trend box shown: the plan holds a sleeve), as Calculate and Save keep it. */
export function recordPotsMonth(plan, typed, { now, month }) {
  return at(now, () => {
    const I = monthInputsOf(plan, { now });
    const split = splitFromPlatform(typed, { contract: I.contract, hasDiversifiers: true, byKind: true });
    if (split.problem) throw new Error(split.problem);
    const entered = enteredBlock('platform', typed, split);
    const key = '26/27';
    const taxYears = I.taxYears && I.taxYears[key] ? I.taxYears : { ...(I.taxYears || {}), [key]: { ...defaultTaxYearConfig(), startMonth: 4 } };
    const d = decideMonth(I, month, { equity: split.equity, bond: split.bond, cash: split.cash, isa: typed.isa || 0, diversifier: split.diversifier, gia: 0 }, { entered, taxYears, byKind: true });
    const record = recordOf(d, I.settings);
    const h = Array.isArray(plan.decisionTool.history) ? plan.decisionTool.history : [];
    return { ...plan, decisionTool: { ...plan.decisionTool, history: [...h.filter((r) => r.date !== record.date), record] } };
  });
}

export function alexWithNovember(plan, { total = ALEX_NOVEMBER.total, cash = ALEX_NOVEMBER.cash, bonds = ALEX_NOVEMBER.bonds, diversifiers = ALEX_NOVEMBER.diversifiers, isa = ALEX_POTS.isa + 110 } = {}) {
  return recordPotsMonth(plan, { total, cash, bonds, diversifiers, isa }, { now: new Date(2026, 10, 27, 12, 0, 0), month: '2026-11' });
}

export function buildAlex({ way = 'pots-and-valves' } = {}) {
  const P = ALEX_POTS.pension;
  const total = P.equity + P.bond + P.cash + P.diversifiers;
  let p = lockOn(asRead(alexDraft(way), JO_LOCK), JO_LOCK, JO_LOCK_DAY);
  p = setUpFirstYear(p, { now: JO_LOCK, today: JO_LOCK_DAY });
  p = recordPotsMonth(p, { total: total - 2600, cash: P.cash - 1800, bonds: P.bond - 300, diversifiers: P.diversifiers, isa: ALEX_POTS.isa + 50 }, { now: new Date(2026, 9, 29, 12, 0, 0), month: '2026-10' });
  return alexWithNovember(p);
}

export function alexPlan(way = 'pots-and-valves') {
  return asRead(JSON.parse(readFileSync(way === 'buckets-in-order' ? ALEX_BUCKETS_FILE : ALEX_FILE, 'utf8')), JO_OPEN);
}

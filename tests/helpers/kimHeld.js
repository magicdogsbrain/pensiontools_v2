/**
 * Kim, made up from scratch for the read-through of the list of what is held (holdings as held). Every person, date and sum
 * is invented. Kim is built like Pat (tests/helpers/patHeld.js), by rule from the public list of gilts, in shapes Pat does not
 * have:
 *   - the plan keeps its ISA aside (it is never drawn): the plan's ISA figure is £21,000; the newest month record has the ISA
 *     typed at £12,400, and the list holds one ISA line of £12,400 in one company's shares;
 *   - the pension holds next to no cash (£4); a fixed-interest gilt on the list ends in January of the tax year in progress,
 *     counted in the cash of the November record (made before the list);
 *   - the newest record was made with "this month's payment has already been made" (dated a month on);
 *   - the other holdings are too small to pay the years before the plan's first rung year: a true shortfall of some tens of
 *     thousands in the last cash year;
 *   - the record's bonds are the list's gilts at a platform's prices, 0.3% above the tool's prices for them;
 *   - the list came from a platform's export (kimCsv): each gilt's SEDOL written inside its name, one company's shares and a
 *     tracker named with an exchange's ticker, the cash with its amount in Quantity and Value.
 *
 * Kim is 60, stopped work at the end of March 2026 and draws on the gilt ladder with rotation, three cash years first. Kim
 * locked the plan on 15 September 2026, recorded November on the 26th, pasted the list on 2 December, recorded December on the
 * 12th with its payment already made (so dated January 2027), and opens the pages on 17 December 2026.
 * The gilts: for each year of the plan's ladder, the index-linked gilt ending last before the April that year starts (one gilt
 * covers both years where no later gilt ends before the second); nominals are the years' need over the gilt's index ratio, to
 * the nearest £100, each then changed by a made-up amount.
 *
 *   buildKim()        the plan, made through the app's own lock and month code (writes nothing)
 *   KIM_FILE          tests/fixtures/held-list/kim.json, the plan as built (tests/kimHeld.test.js checks it is what buildKim
 *                     makes, and writes it again with KIM_WRITE=1)
 *   kimPlan()         the fixture, read and brought up to date on KIM_OPEN
 *   kimCsv(plan)      the platform's export the list was pasted from (header and rows, built from the list by rule)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { at, asRead, lockOn, recordMonth } from './joOneAnswer.js';
import { compileSteps } from '../../src/services/IncomeSchedule.js';
import { stampHoldings } from '../../src/services/HoldingsRecord.js';
import { heldStatementOf } from '../../src/services/MovingByClass.js';
import bundled from '../../src/data/giltsSnapshot.js';
import { KIM_SHARES, KIM_TRACKER, KIM_ISA_SHARE, kimCsvOf } from './kimCsv.js';

export const KIM_LOCK = new Date(2026, 8, 15, 12, 0, 0);
export const KIM_LOCK_DAY = '2026-09-15';
export const KIM_NOVEMBER_DAY = new Date(2026, 10, 26, 12, 0, 0);
export const KIM_LIST_DAY = '2026-12-02';
export const KIM_DECEMBER_DAY = new Date(2026, 11, 12, 12, 0, 0);
export const KIM_OPEN = new Date(2026, 11, 17, 12, 0, 0);
export const KIM_TODAY = '2026-12-17';
export const KIM_FILE = join(process.cwd(), 'tests', 'fixtures', 'held-list', 'kim.json');

/** The pots Kim typed on the day the plan was locked, and the plan's ISA figure (kept aside: never drawn). */
export const KIM_POTS = Object.freeze({ pension: Object.freeze({ equity: 33000, bond: 560000, cash: 31000 }), isa: 21000 });
/** The ISA as typed in the newest record, and the list's one ISA line. */
export const KIM_ISA = 12400;
/** The cash the pension holds today. */
export const KIM_CASH = 4;
/** A platform's prices for the gilts, against the tool's: 0.3% above. */
export const KIM_PLATFORM = 1.003;
export { KIM_SHARES, KIM_TRACKER, KIM_ISA_SHARE };

const read = (name) => JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));

function kimDraft() {
  const p = read('13-stopped-drawing-since');
  const pension = KIM_POTS.pension;
  p.id = 'KimHeldRead'; p.name = 'Kim'; p.planDetails = { ...p.planDetails, name: 'Kim’s plan', description: 'Stopped work in March 2026' }; p.isActive = true;
  delete p.planDocument; delete p.journey; delete p.strategy; delete p.holdings; delete p.heldNow;
  const steps = [{ fromAge: 60, amount: 38000 }, { fromAge: 72, amount: 31000 }, { fromAge: 82, amount: 26000 }];
  const s = {
    ...p.stressTool.settings,
    currentAge: 60, currentAgeAsOf: '2026-08-20', shapeAgeNow: 60, retired: true, retireAge: null, firstTaxYear: 2026,
    duration: 32, equityMin: pension.equity, bondMin: pension.bond, cashTarget: pension.cash, isaBalance: KIM_POTS.isa, isaDrawdownStrategy: 'hold',
    baseSalary: steps[0].amount, incomeShape: 'phases', incomeSteps: steps,
    spStartDate: '20 August 2033', spWeeklyAmount: 221.2,
    dbAmount: 0, dbStartYear: 0, windfalls: [],
    strategyId: 'gilt-rotation', strategyParams: { cashYears: 3, sippTotal: pension.equity + pension.bond + pension.cash, isaTotal: KIM_POTS.isa }
  };
  delete s.legacyFirstTaxYear; delete s.stoppedWork;
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 60, duration: 32, baseSalary: steps[0].amount });
  p.stressTool.settings = s;
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false, firstTaxYear: 2026, isaDrawdownStrategy: 'hold' };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy; delete p.decisionTool.planOfRecord;
  p.decisionTool.history = [];
  p.decisionTool.taxYears = { '26/27': p.decisionTool.taxYears['26/27'] };
  return p;
}

const IL = bundled.gilts.filter((g) => g.type !== 'conventional' && +g.indexRatio > 0).sort((a, b) => (a.maturity < b.maturity ? -1 : 1));
const CONV = bundled.gilts.filter((g) => g.type === 'conventional').sort((a, b) => (a.maturity < b.maturity ? -1 : 1));
const sedolOf = (g) => g.isin.slice(4, 11);
const lastBefore = (list, Y) => list.filter((g) => g.maturity < Y + '-04-06').pop() || null;
const NUDGE = [200, -300, 100, 400, -100, 0, 300, -200, 500, -400, 200, -100];
/** What the tool counts a gilt at (its nominal at the public list's price and index ratio). */
const toolValueOf = (g, nominal) => nominal * +g.cleanPrice / 100 * (g.type === 'conventional' ? 1 : +g.indexRatio);
/** The fixed-interest gilt ending in January of the tax year in progress (2026/27), and its nominal. */
export const kimShortGilt = () => CONV.find((g) => g.maturity >= '2027-01-01' && g.maturity < '2027-04-06' && g.maturity.slice(5, 7) === '01');
export const KIM_SHORT_NOMINAL = 21000;

/**
 * Kim's list, chosen by the rule above from the ladder the lock wrote (its rung years and their need): the lines as the paste
 * reader stores the export's rows (each gilt by its own SEDOL, at the export's value; each share with how it is counted).
 */
export function kimLines(plan) {
  const years = plan.planDocument.strategy.r.plan.years.filter((y) => y.from !== 'cash' && y.from !== 'none' && +y.need > 0);
  const need = new Map(years.map((y) => [+y.Y, +y.need]));
  const ys = [...need.keys()].sort((a, b) => a - b);
  const byGilt = new Map();
  for (const Y of ys) {
    const g = lastBefore(IL, Y);
    if (!g) continue;
    const e = byGilt.get(g.isin) || { g, need: 0 };
    e.need += need.get(Y);
    byGilt.set(g.isin, e);
  }
  const lines = [];
  let n = 0;
  const giltLine = (g, nominal) => ({ wrapper: 'SIPP', ticker: g.tidm || null, name: g.name, sedol: sedolOf(g), units: nominal, value: Math.round(toolValueOf(g, nominal) * KIM_PLATFORM), subClass: g.type === 'conventional' ? 'longGilts' : 'indexLinked', kind: 'gilt', asOf: KIM_LIST_DAY });
  for (const { g, need: v } of byGilt.values()) {
    const nominal = Math.max(1000, Math.round(v / +g.indexRatio / 100) * 100 + NUDGE[n++ % NUDGE.length]);
    lines.push(giltLine(g, nominal));
  }
  // the fixed-interest gilt ending in January of the tax year in progress: counted with the cash for the cash years
  const short = kimShortGilt();
  lines.push(giltLine(short, KIM_SHORT_NOMINAL));
  for (const x of KIM_SHARES) lines.push({ wrapper: 'SIPP', ticker: x.ticker, name: x.name, sedol: null, units: x.units, value: Math.round(x.units * x.price), subClass: 'worldGrowth', countAs: 'singleCompany', asOf: KIM_LIST_DAY });
  lines.push({ wrapper: 'SIPP', ticker: KIM_TRACKER.ticker, name: KIM_TRACKER.name, sedol: null, units: KIM_TRACKER.units, value: Math.round(KIM_TRACKER.units * KIM_TRACKER.price), subClass: 'worldGrowth', countAs: 'veryVolatile', asOf: KIM_LIST_DAY });
  lines.push({ wrapper: 'SIPP', ticker: null, name: 'Cash GBP', sedol: null, units: KIM_CASH, value: KIM_CASH, subClass: 'moneyMarket', kind: 'cash', asOf: KIM_LIST_DAY });
  lines.push({ wrapper: 'ISA', ticker: KIM_ISA_SHARE.ticker, name: KIM_ISA_SHARE.name, sedol: null, units: 4000, value: KIM_ISA, subClass: 'worldGrowth', countAs: 'singleCompany', asOf: KIM_LIST_DAY });
  return lines;
}

/** The platform's export the pension's list was pasted from (see the header): the gilts, shares, tracker and cash, in that shape. */
export function kimCsv(plan) {
  return kimCsvOf(kimLines(plan).filter((l) => l.wrapper === 'SIPP'));
}

export function buildKim() {
  let p = lockOn(asRead(kimDraft(), KIM_LOCK), KIM_LOCK, KIM_LOCK_DAY);
  const lines = kimLines(p);
  const gilts = lines.filter((l) => l.kind === 'gilt').reduce((t, l) => t + l.value, 0);
  const shares = lines.filter((l) => l.wrapper === 'SIPP' && l.countAs).reduce((t, l) => t + l.value, 0);
  // November, recorded on the 26th, before the list: a little more cash and the shares a little higher; the fixed-interest gilt
  // ending in January counted in its cash, as money due within weeks (the total the same, its bonds less by that gilt)
  const shortValue = lines.find((l) => l.kind === 'gilt' && l.sedol === sedolOf(kimShortGilt())).value;
  p = recordMonth(p, { total: Math.round(gilts + 2900 + shares + 1500), cash: 2900 + shortValue, shares: shares + 1500, isa: 12900 }, { now: KIM_NOVEMBER_DAY, month: '2026-11' });
  const holdings = stampHoldings({ lines, source: 'paste' }, KIM_LIST_DAY, 'paste');
  p = { ...p, holdings, heldNow: heldStatementOf(holdings, KIM_LIST_DAY) || null };
  // December, recorded on the 12th with "this month's payment has already been made": dated January 2027, a month on; the
  // bonds the list's gilts at the platform's prices, the ISA typed
  p = recordMonth(p, { total: Math.round(gilts + KIM_CASH + shares), cash: KIM_CASH, shares, isa: KIM_ISA, isaTyped: KIM_ISA }, { now: KIM_DECEMBER_DAY, month: '2027-01', paidAhead: true });
  return p;
}

export function kimPlan() { return asRead(JSON.parse(readFileSync(KIM_FILE, 'utf8')), KIM_OPEN); }

export { at };

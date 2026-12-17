/**
 * Pat, made up from scratch for the list of what is held (holdings as held). Every person, date and sum is invented.
 *
 * Pat is 64, stopped work at the end of March 2026 and draws on the gilt ladder with rotation, four cash years first. A
 * final-salary pension is already being paid; the State Pension starts in March 2029. Pat locked the plan on 20 October 2026,
 * part-way through the tax year, pasted a list of holdings on 20 November, recorded November on the 27th, and opens the pages on
 * 14 December 2026, having recorded December on the 10th with its payment already made (so dated January 2027). Pat holds little cash and a shares fund where the plan sets cash aside, and real gilts chosen by a rule
 * from the public list:
 *   - for each year of the plan's ladder, the index-linked gilt ending last before the April that year starts; where no later
 *     gilt ends before a year, one gilt covers both years. So one ends in the March before the plan's last cash year (it
 *     counts for the first rung year and the one after), one in August and one in November (each for the next tax year that
 *     starts after it ends);
 *   - one rung year has a fixed-interest gilt in place of an index-linked one, and a fixed-interest gilt ending in June 2028,
 *     before the first rung year, is money for the cash years;
 *   - three years running are paid by one gilt sized for all three: the money it carries pays the two after;
 *   - three years running have no gilt and too little carried into them: a true gap, paid by selling;
 *   - two long index-linked gilts ending after the plan does;
 *   - a world shares fund and a little cash in the main pension, one company's shares in a second pension account, and one
 *     company's shares in the ISA, worth less than the plan's ISA figure.
 * Nominals are the years' need over the gilt's index ratio (a conventional gilt's: grown at 3% a year to its end), to the
 * nearest £100, and every one is then changed by a
 * made-up amount, so nothing is sized exactly.
 *
 *   buildPat()       the plan, made through the app's own lock and month code (writes nothing)
 *   PAT_FILE         tests/fixtures/held-list/pat.json, the plan as built (the tests read it; tests/patHeld.test.js
 *                    checks it is what buildPat makes, and writes it again with PAT_WRITE=1)
 *   patPlan()        the fixture, read and brought up to date on PAT_OPEN
 *   patWithoutList() the same Pat with the list taken off (and the statement that went with it)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { at, asRead, lockOn, recordMonth } from './joOneAnswer.js';
import { compileSteps } from '../../src/services/IncomeSchedule.js';
import { stampHoldings } from '../../src/services/HoldingsRecord.js';
import { heldStatementOf } from '../../src/services/MovingByClass.js';
import bundled from '../../src/data/giltsSnapshot.js';

export const PAT_LOCK = new Date(2026, 9, 20, 12, 0, 0);
export const PAT_LOCK_DAY = '2026-10-20';
export const PAT_LIST_DAY = '2026-11-20';
export const PAT_MONTH = new Date(2026, 10, 27, 12, 0, 0);
export const PAT_OPEN = new Date(2026, 11, 14, 12, 0, 0);
export const PAT_TODAY = '2026-12-14';
export const PAT_FILE = join(process.cwd(), 'tests', 'fixtures', 'held-list', 'pat.json');

const read = (name) => JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', name + '.json'), 'utf8'));
export const PAT_POTS = Object.freeze({ pension: Object.freeze({ equity: 96000, bond: 405000, cash: 7000 }), isa: 15000 });
/** The November record from the platform's view by kind: a little cash, the shares fund and the one company's shares. */
export const PAT_NOVEMBER = Object.freeze({ cash: 4300, shares: 104600 });
/** (H) December, recorded on the 10th, its payment already made: dated January 2027. */
export const PAT_DECEMBER = Object.freeze({ cash: 2100, shares: 103900, isa: 11650 });
export const PAT_DECEMBER_DAY = new Date(2026, 11, 10, 12, 0, 0);

function patDraft() {
  const p = read('13-stopped-drawing-since');
  const pension = PAT_POTS.pension;
  p.id = 'PatHoldingsAsHeld'; p.name = 'Pat'; p.planDetails = { ...p.planDetails, name: 'Pat’s plan', description: 'Stopped work in March 2026' }; p.isActive = true;
  delete p.planDocument; delete p.journey; delete p.strategy; delete p.holdings; delete p.heldNow;
  const steps = [{ fromAge: 64, amount: 33500 }, { fromAge: 74, amount: 29000 }, { fromAge: 84, amount: 25000 }];
  const s = {
    ...p.stressTool.settings,
    currentAge: 64, currentAgeAsOf: '2026-09-10', shapeAgeNow: 64, retired: true, retireAge: null, firstTaxYear: 2026,
    duration: 28, equityMin: pension.equity, bondMin: pension.bond, cashTarget: pension.cash, isaBalance: PAT_POTS.isa,
    baseSalary: steps[0].amount, incomeShape: 'phases', incomeSteps: steps,
    spStartDate: '14 March 2029', spWeeklyAmount: 230.25,
    dbAmount: 6200, dbStartYear: 0, dbIndexation: 'lpi5', windfalls: [],
    strategyId: 'gilt-rotation', strategyParams: { cashYears: 4, sippTotal: pension.equity + pension.bond + pension.cash, isaTotal: PAT_POTS.isa }
  };
  delete s.legacyFirstTaxYear; delete s.stoppedWork;
  s.targetSchedule = compileSteps({ incomeShape: 'phases', incomeSteps: steps, shapeAgeNow: 64, duration: 28, baseSalary: steps[0].amount });
  p.stressTool.settings = s;
  p.decisionTool.settings = { ...p.decisionTool.settings, locked: false, firstTaxYear: 2026 };
  delete p.decisionTool.settings.lockedAt; delete p.decisionTool.settings.lockedBy; delete p.decisionTool.planOfRecord;
  p.decisionTool.history = [];
  p.decisionTool.taxYears = { '26/27': p.decisionTool.taxYears['26/27'] };
  return p;
}

const IL = bundled.gilts.filter((g) => g.type !== 'conventional' && +g.indexRatio > 0).sort((a, b) => (a.maturity < b.maturity ? -1 : 1));
const CONV = bundled.gilts.filter((g) => g.type === 'conventional').sort((a, b) => (a.maturity < b.maturity ? -1 : 1));
const sedolOf = (g) => g.isin.slice(4, 11);
const lastBefore = (list, Y) => list.filter((g) => g.maturity < Y + '-04-06').pop() || null;
/** The made-up change to each nominal, in turn (pounds of nominal). */
const NUDGE = [300, -200, 400, 0, -300, 200, -100, 500, -400, 100, -200, 300];

/** Pat's list, chosen by the rule above from the ladder the lock wrote (its rung years and their need). */
export function patLines(plan) {
  const years = plan.planDocument.strategy.r.plan.years.filter((y) => y.from !== 'cash' && y.from !== 'none' && +y.need > 0);
  const need = new Map(years.map((y) => [+y.Y, +y.need]));
  const ys = [...need.keys()].sort((a, b) => a - b);
  // three years paid by one gilt (the first year's, sized for all three), and three years with no gilt at all: a true gap
  const three = [ys[10], ys[11], ys[12]], gap = [ys[7], ys[8], ys[9]], conventional = ys[4];
  const byGilt = new Map();
  for (const Y of ys) {
    if (gap.includes(Y) || Y === three[1] || Y === three[2]) continue;
    const g = Y === conventional ? lastBefore(CONV, Y) : lastBefore(IL, Y);
    if (!g) continue;
    const k = g.isin;
    const e = byGilt.get(k) || { g, need: 0 };
    e.need += need.get(Y) + (Y === three[0] ? need.get(three[1]) + need.get(three[2]) : 0);
    byGilt.set(k, e);
  }
  // money parked for the cash years: a fixed-interest gilt ending in June 2028, sized for about a year
  const parked = CONV.find((g) => g.maturity.startsWith('2028-06'));
  if (parked) byGilt.set(parked.isin, { g: parked, need: need.get(ys[0]) || 30000 });
  const lines = [];
  let n = 0;
  for (const { g, need: v } of byGilt.values()) {
    const ratio = g.type === 'conventional' ? 1 / Math.pow(1.03, Math.max(0, (+g.maturity.slice(0, 4)) - 2026)) : +g.indexRatio;
    const nominal = Math.max(1000, Math.round(v / ratio / 100) * 100 + NUDGE[n++ % NUDGE.length]);
    lines.push({ wrapper: 'SIPP', ticker: g.tidm || null, name: g.name, sedol: sedolOf(g), units: nominal, value: Math.round(nominal * +g.cleanPrice / 100 * (g.type === 'conventional' ? 1 : +g.indexRatio)), kind: 'gilt', asOf: PAT_LIST_DAY });
  }
  // two long gilts that end after the plan does
  for (const [yr, nominal] of [['2062', 6000], ['2065', 4500]]) {
    const g = IL.find((x) => x.maturity.startsWith(yr));
    lines.push({ wrapper: 'SIPP', ticker: g.tidm || null, name: g.name, sedol: sedolOf(g), units: nominal, value: Math.round(nominal * +g.cleanPrice / 100 * +g.indexRatio), kind: 'gilt', asOf: PAT_LIST_DAY });
  }
  lines.push({ wrapper: 'SIPP', name: 'A world shares fund', subClass: 'worldGrowth', kind: 'fund', value: 86400, asOf: PAT_LIST_DAY });
  lines.push({ wrapper: 'SIPP', name: 'Cash', kind: 'cash', value: 4300, asOf: PAT_LIST_DAY });
  lines.push({ wrapper: 'SIPP', account: 'Second pension', name: 'One company’s shares', subClass: 'worldGrowth', kind: 'fund', countAs: 'singleCompany', value: 18200, asOf: PAT_LIST_DAY });
  // (G) an ISA line in one company's shares, worth less than the plan's ISA figure: the list's figure is the one counted
  lines.push({ wrapper: 'ISA', name: 'One company’s shares', subClass: 'worldGrowth', kind: 'fund', countAs: 'singleCompany', value: PAT_ISA_LINE, asOf: PAT_LIST_DAY });
  return { lines, three, gap, conventional };
}

/** (G) The ISA line on Pat's list: less than the plan's ISA figure (PAT_POTS.isa). */
export const PAT_ISA_LINE = 11800;

export function buildPat() {
  let p = lockOn(asRead(patDraft(), PAT_LOCK), PAT_LOCK, PAT_LOCK_DAY);
  const { lines } = patLines(p);
  const holdings = stampHoldings({ lines, source: 'paste' }, PAT_LIST_DAY, 'paste');
  p = { ...p, holdings, heldNow: heldStatementOf(holdings, PAT_LIST_DAY) || null };
  const gilts = lines.filter((l) => l.kind === 'gilt').reduce((t, l) => t + l.value, 0);
  const total = Math.round((gilts + PAT_NOVEMBER.cash + PAT_NOVEMBER.shares) / 100) * 100;
  p = recordMonth(p, { total, cash: PAT_NOVEMBER.cash, shares: PAT_NOVEMBER.shares, isa: PAT_POTS.isa + 120 }, { now: PAT_MONTH, month: '2026-11' });
  // (H) December, recorded on the 10th with "this month's payment has already been made": the record is dated January 2027,
  // a month on, and carries the ISA as it stands (less than the list's line, which is older)
  const dec = Math.round((gilts + PAT_DECEMBER.cash + PAT_DECEMBER.shares) / 100) * 100;
  p = recordMonth(p, { total: dec, cash: PAT_DECEMBER.cash, shares: PAT_DECEMBER.shares, isa: PAT_DECEMBER.isa, isaTyped: PAT_DECEMBER.isa }, { now: PAT_DECEMBER_DAY, month: '2027-01', paidAhead: true });
  return p;
}

export function patPlan() { return asRead(JSON.parse(readFileSync(PAT_FILE, 'utf8')), PAT_OPEN); }

/** The same Pat with no list: the list and the statement that was written with it taken off. */
export function patWithoutList() {
  const p = patPlan();
  const { holdings, heldNow, ...rest } = p;
  return rest;
}

export { at };

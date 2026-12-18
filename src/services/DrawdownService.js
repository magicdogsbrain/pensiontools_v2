/**
 * Drawdown Service
 * Calculates optimal SIPP and ISA withdrawals with tax efficiency
 *
 * NEW LOGIC (v6.0):
 * - Single advice output (not two alternatives)
 * - ISA used as top-up to keep SIPP+Other at BRL
 * - Tax-efficient mode requires ISA for remaining tax year months
 * - Tax boost applies when we have enough ISA coverage
 */

import { calculateTax, grossToNet, calculateBRLHeadroom } from './TaxCalculator.js';
import { getRemainingTaxYearMonths } from '../utils/DateUtils.js';
import { cappedInflation as calculateCappedInflation, OTHER_INCOME_CAP } from './InflationModel.js';
import { planDrawdown } from './DrawdownStrategy.js';
import { spPlanYearsOf } from './StatePensionStart.js';
import { spendingSmileFactor } from './SpendingModel.js';
import { chargesPctOf, yearlyChargeFactor } from './Charges.js';
import { isaTodayOrAtRetirement } from './PotsAtRetirement.js';
import { pensionLockOf, closedMonthsIn } from './PensionLock.js';
import { spIn } from './PaidYear.js';

/**
 * A year the pension cannot be touched (7.4.1): no pension draw; the money outside it pays what the target would leave in
 * the hand on top of the other income, as far as it can, in the plan's own order — the taxable account first (`giaBalance`),
 * then the ISA (held or not: it is all there is), as the engines pay a closed month. planDrawdown's shape (with the taxable
 * account's draw beside it), so the schedule reads it as any other year. The table is a projection in round figures, so the
 * capital gains tax a sale might owe is left out here, as the table leaves it out of every year.
 */
function closedYear({ target, fixed, pa, brl, hrl, isaBalance, giaBalance = 0 }) {
  const netFixed = grossToNet(fixed, pa, brl, hrl);
  const want = Math.max(0, grossToNet(Math.max(target, fixed), pa, brl, hrl) - netFixed);
  const giaDraw = Math.min(Math.max(0, giaBalance), want);
  const isaDraw = Math.min(Math.max(0, isaBalance), want - giaDraw);
  return { sippGross: 0, isaDraw, giaDraw, taxable: fixed, tax: calculateTax(fixed, pa, brl, hrl), net: netFixed + giaDraw + isaDraw, remainingIsa: Math.max(0, isaBalance) - isaDraw, remainingGia: Math.max(0, giaBalance) - giaDraw, taxFree: 0 };
}

/**
 * The year the pension opens in (7.39.0, one clock in months): its closed months (`cShare` of twelve) are paid as a closed
 * year is (closedYear: the taxable account, then the ISA, no pension), its open months (`share − cShare`) as an open year is
 * (planDrawdown, from what the closed months left in the ISA). Each part is worked as a rate a year and then its share, as a
 * part year is here and as the plan's need reader (PlanNeed) takes the same year, so the pension's pounds are taxed at the
 * year's rate for the months they are taken in. The result is the year's pounds for its months (not a rate): the schedule
 * reads it as it reads a part year's (`share` 1 when the year pays all twelve).
 */
function mixedYear({ target, fixed, pa, brl, hrl, isaBalance, giaBalance, share, cShare, strategy, yearsUntilSp, taxFreeFraction }) {
  const oShare = share - cShare;
  const c = closedYear({ target, fixed, pa, brl, hrl, isaBalance: Math.max(0, isaBalance) / cShare, giaBalance: Math.max(0, giaBalance) / cShare });
  const isaAfter = Math.max(0, isaBalance) - c.isaDraw * cShare;
  const o = planDrawdown({ targetGross: target, fixedIncome: fixed, pa, brl, hrl, isaBalance: isaAfter / oShare, strategy, yearsUntilSp, taxFreeFraction });
  const sum = (k) => (+c[k] || 0) * cShare + (+o[k] || 0) * oShare;
  return { sippGross: sum('sippGross'), isaDraw: sum('isaDraw'), giaDraw: (+c.giaDraw || 0) * cShare, taxable: sum('taxable'), tax: sum('tax'), net: sum('net'), taxFree: (+o.taxFree || 0) * oShare,
    remainingIsa: isaAfter - (+o.isaDraw || 0) * oShare, remainingGia: Math.max(0, giaBalance) - (+c.giaDraw || 0) * cShare, inPounds: true };
}

/**
 * Generates a drawdown schedule for planning
 * @param {object} settings - Drawdown settings
 * @param {number} duration - Years to project
 * @param {number} assumedInflation - Assumed annual inflation
 * @param {Date} [now]
 * @param {{ chargesPct?: number, closedYears?: number, partYear?: { year?: number, months: number, spFirstYearRatio?: number } }} [opts] -
 *   chargesPct: the charge to take off the ISA, in place of settings.chargesPct; closedYears: the years from year 0 the
 *   pension cannot be touched, in place of the settings' own reading (the plan of record's Decision settings carry no age:
 *   PlanCommit reads them from the Stress settings); partYear: the plan year that pays for fewer than twelve months (the
 *   run's current year, services/PaidYear.js: `year` its row, 0 unless the plan is years in; `months` its months;
 *   `spFirstYearRatio` the State Pension's share of it when it starts in that year, the run's spFirstYearRatioTaxYear).
 *   That row is the year for its months, as every engine pays it: the spending of those months, the income that arrives in
 *   them (the State Pension by PaidYear.spIn), and so what the pots pay — worked as a rate a year and then its share, so its
 *   tax is the year's rate for its months. The row carries `months`. Absent: every row a whole year, as before.
 * @returns {object[]} Schedule of annual withdrawals
 */
export function generateDrawdownSchedule(settings, duration, assumedInflation = 0.025, now = new Date(), opts = {}) {
  const schedule = [];
  const yearlyInflation = [];

  // ISA top-up + drawdown via the SAME planDrawdown the engine and Decision Tool use, so the SIPP/ISA
  // split matches them exactly. baseSalary is a GROSS target: SIPP fills the basic-rate band, then the
  // ISA tops the NET take-home up to the take-home of that gross salary. The remaining ISA rolls up at
  // the money-market rate (~inflation - 1% real, FCA, floored at 0% nominal). Deterministic projection.
  let isaBalance = isaTodayOrAtRetirement(settings);   // none today, retiring later: the ISA at retirement (review of 6.22.0)
  const isaReturn = Math.max(0, assumedInflation - 0.01);
  // Fund and platform charges (6.19.0): the plan's percent a year (the Stress settings' chargesPct; absent = none), off
  // the ISA each year after its growth. opts.chargesPct, when given, wins — the Decision tool's plan of record passes 0.
  const isaKeep = yearlyChargeFactor(opts && opts.chargesPct !== undefined ? chargesPctOf({ chargesPct: opts.chargesPct }) : chargesPctOf(settings), 1);

  // (7.36.0, one clock) the State Pension as the plan's test counts it, from the one reader (StatePensionStart.spPlanYearsOf):
  // its day (a saved date, else the day the person reaches its age), the plan year that falls in, that year's share by its
  // weeks (the whole year when it began before the plan's first), the one amount — never the planner's old default plan year
  const spPlan = spPlanYearsOf(settings, now);
  const spStartYear = spPlan.startYear;
  const spAnnualBase = spPlan.annual;
  const spFirstYearRatio = spPlan.firstRatio ?? 1;

  // UFPLS/phased access — the same treatment as both live engines: 25% of each withdrawal
  // tax-free during the UFPLS phase, until the lifetime Lump Sum Allowance runs out.
  let lsaRemaining = settings.accessMethod === 'ufpls' ? 268275 : 0;

  // The years the pension cannot yet be touched (7.4.1, services/PensionLock.js), from the plan's year 0: nothing is drawn
  // from it in them; the ISA pays what the year's target leaves in the hand after the other income, as far as it can.
  // (7.39.0, one clock in months) the closed months from year 0's April (the lock's own count, PensionLock.pensionLockOf): every
  // year closed throughout pays as before; the year the pension opens in is a mixed year, its closed months' share of the
  // target paid as a closed year is and its open months' share as an open year is (below). `closedYears` (a count of whole
  // years, as callers before 7.39.0 passed it) is read as that many whole years of months.
  let closedMonths = 0;
  if (opts && opts.closedMonths != null) closedMonths = Math.max(0, Math.round(+opts.closedMonths || 0));
  else if (opts && opts.closedYears != null) closedMonths = 12 * Math.max(0, +opts.closedYears || 0);
  else { try { const lock = pensionLockOf(settings, { now }); closedMonths = lock ? lock.closedMonths : 0; } catch { closedMonths = 0; } }
  // (7.44.0) the years before the pension opens as the count pays them (opts.closedPaid, from the one test's p.pensionLock:
  // yearTable.js closedPaidOf): from its run year 0 (`from`, a table year) the closed months are the count's, and each of those
  // years is paid what the count pays it from the money outside the pension, held at its value in today's money (no growth
  // past prices, no charges), with that money carried into the year the pension opens. Years before `from` (a plan years in)
  // keep the table's own reading of them. Absent: every year as before.
  const cp = opts && opts.closedPaid && Array.isArray(opts.closedPaid.spent) ? opts.closedPaid : null;
  const cpFrom = cp ? Math.max(0, Math.round(+cp.from || 0)) : 0;
  const ownLock = cp ? (Math.min(closedMonths, 12 * cpFrom) > 0 ? { closedMonths: Math.min(closedMonths, 12 * cpFrom) } : null) : null;
  const countLock = cp && cp.spent.length && +cp.closedMonths > 0 ? { closedMonths: 12 * cpFrom + Math.round(+cp.closedMonths) } : null;
  if (cp) closedMonths = Math.max(ownLock ? ownLock.closedMonths : 0, countLock ? countLock.closedMonths : 0);
  let cpLeft = cp ? Math.max(0, +cp.start || 0) : 0;   // the money outside the pension the count holds, today's money
  const closedYears = Math.ceil(closedMonths / 12);
  const closedLock = closedMonths > 0 ? { closedMonths } : null;
  const lockFor = (year) => (!cp ? closedLock : year >= cpFrom ? countLock : ownLock);
  // The taxable account pays those years first (the engines' order: SimulationEngine and the month draw it before the ISA);
  // it grows like the ISA here. Read only in the closed years: every other year, and every plan with none, is as before.
  let giaBalance = closedYears > 0 ? Math.max(0, +settings.taxableStart || 0) : 0;

  // The plan year that pays for the months it has (7.12.0, services/PaidYear.js): one row, absent a whole year.
  const pw = opts && opts.partYear;
  const part = pw && +pw.months > 0 && +pw.months < 12 ? { year: Math.max(0, Math.round(+pw.year || 0)), months: Math.round(+pw.months), spFirstYearRatio: pw.spFirstYearRatio } : null;

  for (let year = 0; year <= duration; year++) {
    const cumInf = Math.pow(1 + assumedInflation, year);
    const pa = settings.taxMode === 'frozen' ? settings.pa : settings.pa * cumInf;
    const brl = settings.taxMode === 'frozen' ? settings.brl : settings.brl * cumInf;
    const hrl = settings.taxMode === 'frozen' ? (settings.hrl || 125140) : (settings.hrl || 125140) * cumInf;

    // Declining-spending profile — shared spending smile (level 0-4, ~1%/yr decline 5-24, level after).
    // Same curve as SimulationEngine.spendingFactor and the Decision wizard.
    const spendFactor = spendingSmileFactor(year, settings.spendingProfile || 'flat');
    const scheduledTarget = Array.isArray(settings.targetSchedule) && settings.targetSchedule[year] != null
      ? settings.targetSchedule[year]
      : (settings.baseSalary || 0);
    let target = scheduledTarget * cumInf * spendFactor;
    for (const w of settings.extraWithdrawals || []) {
      if (!(w.amount > 0) || w.year == null) continue;
      const runs = Math.max(1, w.years || 1);
      if (year >= w.year && year < w.year + runs) target += (w.indexation === 'level') ? w.amount : w.amount * cumInf;
    }

    // Other pension: CPI-capped uplift (4%), matching the stress engine's cappedInflation.
    const other = (settings.other || 0) * Math.pow(1 + Math.min(assumedInflation, OTHER_INCOME_CAP), year);
    // the year's share of twelve months: 1, or the part year's months (above)
    const share = part && year === part.year ? part.months / 12 : 1;
    let statePension = 0;
    if (share < 1) {
      // what arrives in the part year's months, by the one rule (PaidYear.spIn): none before its start, its first year's share
      // never more than the year's own months, else every one of them
      statePension = spIn({ year0Months: part.months, spAnnual: spAnnualBase * cumInf, spStartYear: spStartYear - year,
        spFirstYearRatioTaxYear: part.spFirstYearRatio ?? spFirstYearRatio }, 0);
    } else if (year >= spStartYear && spAnnualBase > 0) {
      statePension = spAnnualBase * (year === spStartYear ? spFirstYearRatio : 1) * cumInf;
    }
    let dbPension = 0;
    if (settings.dbAmount > 0 && year >= (settings.dbStartYear || 0)) {
      const mode = settings.dbIndexation || 'lpi5';
      if (mode === 'level') dbPension = settings.dbAmount;
      else if (mode === 'cpi') dbPension = settings.dbAmount * cumInf;
      else dbPension = settings.dbAmount * Math.pow(1 + Math.min(assumedInflation, 0.05), year);
    }
    let extraIncome = 0;
    for (const inc of settings.extraIncomes || []) {
      if (inc.annual > 0 && year >= (inc.startYear || 0) && (inc.endYear == null || year <= inc.endYear)) {
        const mode = inc.indexation || 'lpi5';
        if (mode === 'level') extraIncome += inc.annual;
        else if (mode === 'cpi') extraIncome += inc.annual * cumInf;
        else extraIncome += inc.annual * Math.pow(1 + Math.min(assumedInflation, 0.05), year);
      }
    }
    // a rate a year (a part year's State Pension as the rate of its months), so the year's tax is the year's rate
    const fixed = other + statePension / share + dbPension + extraIncome;
    const yearsUntilSp = Math.max(0, spStartYear === Infinity ? 0 : spStartYear - year);

    const inUfplsPhase = !settings.ufplsYears || year < settings.ufplsYears;
    const taxFreeFraction = (settings.accessMethod === 'ufpls' && inUfplsPhase && lsaRemaining > 0) ? 0.25 : 0;

    // the closed months of this year among those it pays (a part year 0 pays its last months), as a share of twelve
    const cShare = year < closedYears ? closedMonthsIn(lockFor(year), year, Math.round(share * 12)) / 12 : 0;
    // a closed year the count pays (above): its closed months are paid what the count pays them, in this year's pounds
    const k = cp && cShare > 0 && year >= cpFrom ? year - cpFrom : -1;
    if (k >= 0 && k < cp.spent.length) {
      const f = Math.pow(1 + assumedInflation, year - cpFrom);   // the count's money is today's: this year's pounds
      isaBalance = cpLeft * f;
      const cIsa = Math.max(0, +cp.spent[k] || 0) * f;
      cpLeft = Math.max(0, cpLeft - Math.max(0, +cp.spent[k] || 0));
      const netFixed = grossToNet(fixed, pa, brl, hrl), taxFixed = calculateTax(fixed, pa, brl, hrl);
      // what the taxable account and lump sums pay of the closed months (the count pays the year's need with them first, in
      // the need's pounds before tax, `lumps`; then the ISA, `paid` of the need): said in the hand, as the rest of the row is —
      // the closed months' income before tax as the count meets it, after tax, less what the other income and the ISA pay
      const lumpPart = Math.max(0, +(Array.isArray(cp.lumps) && cp.lumps[k]) || 0) * f * (cShare / share);
      const cGia = lumpPart > 0 ? Math.max(0, cShare * grossToNet(fixed + (lumpPart + Math.max(0, +(Array.isArray(cp.paid) && cp.paid[k]) || 0) * f) / cShare, pa, brl, hrl) - netFixed * cShare - cIsa) : 0;
      const oShare = share - cShare;
      const o = oShare > 1e-9 ? planDrawdown({ targetGross: target, fixedIncome: fixed, pa, brl, hrl, isaBalance: Math.max(0, isaBalance - cIsa) / oShare, strategy: settings.isaDrawdownStrategy, yearsUntilSp, taxFreeFraction }) : null;
      const os = (key) => (o ? (+o[key] || 0) * oShare : 0);
      const plan = { sippGross: os('sippGross'), isaDraw: cIsa + os('isaDraw'), giaDraw: cGia, taxable: fixed * cShare + os('taxable'), tax: taxFixed * cShare + os('tax'),
        net: netFixed * cShare + cIsa + cGia + os('net'), taxFree: os('taxFree'), remainingIsa: Math.max(0, isaBalance - cIsa - os('isaDraw')) };
      if (lsaRemaining > 0) lsaRemaining = Math.max(0, lsaRemaining - plan.taxFree);
      const isaStart = isaBalance;
      // a year closed throughout carries the money the count holds (at its value in today's money) into the next; the year the
      // pension opens in runs on from what it leaves, as every year after it does
      if (o) { isaBalance = plan.remainingIsa * (1 + isaReturn); if (isaKeep !== 1) isaBalance *= isaKeep; }
      else isaBalance = cpLeft * Math.pow(1 + assumedInflation, year + 1 - cpFrom);
      schedule.push({ year, ...(share < 1 ? { months: part.months } : {}), brl, other: other * share, otherIncome: (other + dbPension + extraIncome) * share, statePension,
        sippDraw: plan.sippGross, totalTaxable: plan.taxable, tax: plan.tax, netIncome: plan.taxable - plan.tax + plan.taxFree, target: target * share,
        isaDraw: plan.isaDraw, ...(plan.giaDraw > 0 ? { giaDraw: plan.giaDraw } : {}), isaBalance: isaStart, spendable: plan.net, counted: true });
      continue;
    }
    const openYear = () => planDrawdown({
      targetGross: target, fixedIncome: fixed, pa, brl, hrl,
      isaBalance: isaBalance / share, strategy: settings.isaDrawdownStrategy, yearsUntilSp,
      taxFreeFraction
    });
    const rated = cShare <= 0 ? openYear()
      : cShare >= share - 1e-9 ? closedYear({ target, fixed, pa, brl, hrl, isaBalance: isaBalance / share, giaBalance: giaBalance / share })
      : mixedYear({ target, fixed, pa, brl, hrl, isaBalance, giaBalance, share, cShare, strategy: settings.isaDrawdownStrategy, yearsUntilSp, taxFreeFraction });
    // the year's pounds: the rate a year for its months (a whole year: the rate itself, untouched)
    const plan = share === 1 || rated.inPounds ? rated : (() => {
      const o = {};
      for (const k of ['sippGross', 'isaDraw', 'giaDraw', 'taxable', 'tax', 'net', 'taxFree']) if (rated[k] != null) o[k] = rated[k] * share;
      o.remainingIsa = isaBalance - (o.isaDraw || 0);
      if (rated.remainingGia != null) o.remainingGia = giaBalance - (o.giaDraw || 0);
      return o;
    })();
    if (lsaRemaining > 0) lsaRemaining = Math.max(0, lsaRemaining - (plan.taxFree || 0));

    // What the year pays after tax, before the ISA and other savings: the SIPP (its tax-free part included) and the fixed
    // income, net of tax. With the ISA and other savings it adds up to what there is to spend.
    const netFromTaxable = plan.taxable - plan.tax + (plan.taxFree || 0);
    const isaStart = isaBalance;
    isaBalance = plan.remainingIsa * (1 + isaReturn);
    if (isaKeep !== 1) isaBalance *= isaKeep;
    if (plan.remainingGia != null) giaBalance = plan.remainingGia * (1 + isaReturn);

    schedule.push({
      year,
      ...(share < 1 ? { months: part.months } : {}),
      brl,
      other: other * share,
      // every income that comes anyway but the State Pension: another pension, a final-salary pension, rent or work. With the
      // SIPP draw and the State Pension, less the tax, it is what the year pays after tax, before the ISA (netIncome).
      otherIncome: (other + dbPension + extraIncome) * share,
      statePension,
      sippDraw: plan.sippGross,
      totalTaxable: plan.taxable,
      tax: plan.tax,
      netIncome: netFromTaxable,
      target: target * share,
      isaDraw: plan.isaDraw,
      ...(plan.giaDraw > 0 ? { giaDraw: plan.giaDraw } : {}),   // a closed year paid from the taxable account (above)
      isaBalance: isaStart,
      spendable: plan.net
    });
  }

  return schedule;
}

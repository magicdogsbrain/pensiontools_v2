/**
 * The plan's need, year by year, and what pays it before the pots (7.4.1 review). The first half of the bought strategies'
 * plan (strategies/stressTest.js planFromSettings, which reads it from here exactly as it was written there): the income the
 * plan asks for in each year, the other income and lump sums that pay part of it, and the years the pension cannot yet be
 * touched (services/PensionLock.js) with what the money outside the pension pays and leaves unpaid in each. Lifted out of
 * the engine's file so the plan's home can say whether the other savings cover those years (pensionLockForSettings) without
 * carrying the engine: no strategy, no market data, no test is reached from here.
 *
 * Pure: no storage, no DOM; the clock only as `now`.
 */
import { deriveTiming, isaAtRetirementOf, year0MonthsOf, firstYearPaymentsOf, runStartAgeOf } from './PlanTiming.js';
import { planAsSeenFromToday, runPositionOf, yearsLeftOf, runYearsOf } from './PlanFromToday.js';
import { spPartYearMonthsOf } from '../utils/StatePensionUtils.js';
import { withSpDay, spYearlyOf, spFirstShareFrom } from './StatePensionStart.js';
import { monthsOf, spIn } from './PaidYear.js';
import { grossToNet, netToGross } from './TaxCalculator.js';
import { scheduleFromSteps } from './IncomeSchedule.js';
import { activeParams } from './StrategyState.js';
import { pensionLockOf, payClosedYears, closedMonthsIn } from './PensionLock.js';
import { simulationConfigFromSettings } from './SimulationConfig.js';

/** Real-terms per-year other income, extra need and windfalls from the lumpy settings (approximate indexation). */
export function lumpyByYear(settings, cfg, years, assumedCpi = 0.025) {
  const otherIncomeByYear = [], extraNeedByYear = [], windfallByYear = [], dbByYear = [];
  const real = (amount, mode, y) => mode === 'level' ? amount / Math.pow(1 + assumedCpi, y) : amount;   // cpi & lpi5 ≈ level in real terms
  for (let y = 0; y <= years; y++) {
    let inc = (cfg.other || settings.other || 0);
    // (the final-salary part of the other income, kept apart for the life timeline (7.17.0): the same figure, read once)
    const db = (cfg.dbAmount || 0) > 0 && y >= (cfg.dbStartYear || 0) ? real(cfg.dbAmount, cfg.dbIndexation || 'lpi5', y) : 0;
    inc += db;
    dbByYear.push(db);
    for (const s of cfg.extraIncomes || []) if (s.annual > 0 && y >= (s.startYear || 0) && (s.endYear == null || y <= s.endYear)) inc += real(s.annual, s.indexation || 'lpi5', y);
    let need = 0;
    for (const w of cfg.extraWithdrawals || []) { if (!(w.amount > 0) || w.year == null) continue; const runs = Math.max(1, w.years || 1); if (y >= w.year && y < w.year + runs) need += real(w.amount, w.indexation || 'cpi', y); }
    let lump = 0;
    // An EXISTING taxable account (GIA) is money the bought strategies can spend from day one — it
    // buys the first rungs exactly as a lump sum arriving in year 0 would (the P&V engine holds it
    // as its own taxable sleeve via pnvCfg.taxableStart, so nothing is counted twice).
    if (y === 0) lump += Math.max(0, +cfg.taxableStart || 0);
    for (const w of cfg.windfalls || []) if (w.amount > 0 && w.year === y) lump += real(w.amount, w.indexation || 'cpi', y);
    otherIncomeByYear.push(inc); extraNeedByYear.push(need); windfallByYear.push(lump);
  }
  return { otherIncomeByYear, extraNeedByYear, windfallByYear, dbByYear };
}

/**
 * How a BOUGHT strategy uses a windfall: the lump arrives in its year and buys the rungs from
 * then on — it pays that year's remaining need and carries forward against the years after,
 * until it is spent. `needNetByYear[y]` is what year y asks of the pots, in pounds for the months it has, after the income
 * that comes anyway (planNeedOf: services/PaidYear.js). Parked money is assumed to hold its real value and no more (a short gilt /
 * cash ladder; gilts in a taxable account are CGT-free, so no tax drag is modelled either —
 * slightly pessimistic on return, faithful on tax). Returns the per-year amount of need the
 * windfall pays (`usedByYear`) and the unspent balance carried at each year end (`carryByYear`).
 */
export function applyWindfallsToNeed(needNetByYear, windfallByYear) {
  const usedByYear = [], carryByYear = [];
  let carry = 0;
  for (let y = 0; y < needNetByYear.length; y++) {
    carry += (windfallByYear && windfallByYear[y]) || 0;
    const use = Math.min(carry, Math.max(0, needNetByYear[y] || 0));
    carry -= use;
    usedByYear.push(use); carryByYear.push(carry);
  }
  return { usedByYear, carryByYear };
}

/**
 * What the lump sums paid of each year's need (applyWindfallsToNeed's `usedByYear`), read back from a plan the bought
 * strategies run on (planFromSettings: `windfallByYear`, `windfallCarryByYear`; a saved run's plan carries the same two). The
 * one reader of it (src/reading/planMonth.js, strategies/AsHeld.js). Null when there is no lump sum.
 * (7.39.0) A plan with years its pension is closed: its carry also holds the ISA set aside for those years (planFromSettings:
 * what each closed year not yet reached will spend, `pensionLock.spent`), taken out here so the lump's part is read alone.
 * Until now such a plan read no lump at all. A plan saved before the lock kept what each closed year spends (a stored plan
 * document's) still reads null, as before.
 */
export function windfallUsedOf(p) {
  const W = p && Array.isArray(p.windfallByYear) ? p.windfallByYear : null, C0 = p && Array.isArray(p.windfallCarryByYear) ? p.windfallCarryByYear : null;
  if (!W || !C0) return null;
  const n = (v) => (Number.isFinite(+v) ? +v : 0);
  const L = p.pensionLock;
  if (L && !Array.isArray(L.spent)) return null;
  // the ISA set aside at each year end for the closed years after it (planFromSettings closedParked), taken out of the carry
  const C = L ? C0.map((c, y) => n(c) - L.spent.reduce((a, v, k) => a + (k > y ? n(v) : 0), 0)) : C0;
  return W.map((w, i) => Math.max(0, (i > 0 ? n(C[i - 1]) : 0) + n(w) - n(C[i])));
}

/**
 * The need half of planFromSettings: every figure it reads before it sizes a strategy. `cfg` is the engine config
 * (simulationConfigFromSettings); it comes back shifted to the day of the plan's pots, with the age the run starts at.
 */
export function planNeedOf(settings, cfg, { startAge, now, maxYears = 45 } = {}) {
  // A Pots & Valves plan owns no dials and is sized on its allocation (6.13.5): a "Total in your SIPP", ISA total or
  // essentials figure left in the flat bag by a deselected strategy (any plan saved before 6.13.0 and not re-saved
  // — a locked one cannot be) must not size it. Bought strategies read their bag as it is: three of them read dials
  // StrategyState files under another strategy. A what-if for another strategy must name it in settings.strategyId.
  const params = settings.strategyId === 'pots-and-valves' ? activeParams(settings) : (settings.strategyParams || {});
  // WHEN the plan starts (one saved anchor, see PlanTiming): the first tax year, the age the steps
  // start at, and — for someone retiring later — how much today's pots grow before then.
  const timing = deriveTiming(settings, now);
  if (!(startAge > 0)) startAge = timing.shapeAgeNow || 57;
  // The plan as seen from the day of its pots: the config's own offset when it carries one (a run is never shifted twice),
  // else where the settings say the pots belong, on this clock. 0 — every plan in its year 0 or before, every plan locked
  // in it, any settings that do not say — leaves everything below as it always was.
  cfg = planAsSeenFromToday(cfg, settings, timing);
  const lived = cfg.yearOffset > 0 ? cfg.yearOffset : 0;
  const yearZeroAge = startAge;
  startAge += lived;
  const alloc = (cfg.equityStart || 0) + (cfg.bondStart || 0) + (cfg.cashStart || 0) + (cfg.diversifierStart || 0);
  // The strategy settings can pin the SIPP/ISA totals fed to the ladder; otherwise the plan's pots.
  // A pinned total is today's money too, so it is projected to retirement like the pots (cfg already is).
  const pot = params.sippTotal > 0 ? params.sippTotal * timing.potScale.sipp : alloc;
  // With no ISA total pinned and no ISA today, the ISA at retirement (money going into one): PlanTiming.isaAtRetirementOf.
  const isa = params.sippTotal > 0 ? ((+params.isaTotal || 0) > 0 ? params.isaTotal * timing.potScale.isa : isaAtRetirementOf(settings, 0)) : (cfg.isaBalance || 0);
  const target = settings.baseSalary || 0;
  // (F1d) the amount the run counts: its own config's, else the one amount (spYearlyOf) — never a weekly figure the run left out
  const spWeekly = cfg.spWeeklyAmount || 0;
  const spAnnual = spWeekly ? spWeekly * 52 : (cfg.statePension != null ? +cfg.statePension || 0 : spYearlyOf(settings).yearly);
  const spStartYear = cfg.spStartYear ?? cfg.statePensionYear ?? settings.statePensionYear ?? 99;
  // 45y: the linker universe and 150y windows both cover it. Seen from today: the years left. `maxYears` (7.8.0): only the
  // run that follows each future on to the weighting age (answers/plan/life.js) asks for more, up to RULES.maxDrawYears.
  // (the years left: PlanFromToday.yearsLeftOf, the one reader; a run of a plan with none left runs one year, never shown)
  const yearsLeft = lived > 0 ? Math.min((+settings.duration > 0 ? yearsLeftOf(+settings.duration, lived) : (cfg.yearsLeft === 0 ? 0 : (cfg.duration || 35))), maxYears) : null;
  const durationYears = lived > 0 ? runYearsOf(yearsLeft)
    : Math.min(settings.duration || cfg.duration || 35, maxYears);
  // Stepped income (60k to 72, 50k to 80, 40k after): the saved per-year schedule wins; if a plan
  // saved steps but no schedule (an old save-order bug), compile it here so nothing runs flat (from the current year on).
  const compiled = () => { const c = scheduleFromSteps(settings, yearZeroAge); return lived > 0 && Array.isArray(c) && c.length ? c.slice(Math.min(lived, c.length - 1)) : c; };
  const rawSchedule = Array.isArray(cfg.targetSchedule) && cfg.targetSchedule.length ? cfg.targetSchedule : compiled();
  // Other income (DB pension, income streams, 'other') and extra withdrawals (one-off spends), in
  // today's money, per plan year. The P&V engine handles these itself (pnvCfg keeps the raw
  // schedule); the ladder/floor strategies buy the NET need: target + extras − other income.
  const { otherIncomeByYear: otherBase, extraNeedByYear, windfallByYear, dbByYear } = lumpyByYear(settings, cfg, durationYears);
  const hasWindfall = windfallByYear.some((v) => v > 0);
  const hasLumpy = otherBase.some((v) => v > 0) || extraNeedByYear.some((v) => v > 0) || hasWindfall;
  const needByYear = Array.from({ length: durationYears + 1 }, (_, y) => (rawSchedule ? (rawSchedule[Math.min(y, rawSchedule.length - 1)] ?? target) : target) + extraNeedByYear[y]);
  // Windfalls: previously ignored by every bought strategy (one-off SPENDS were modelled, one-off
  // RECEIPTS were not — a bias against every ladder in the ranked table). The lump pays the need
  // from its year onward, so for the ladder builders it behaves as other income in those years
  // (the P&V engine handles the same windfalls itself through pnvCfg — see the engine).
  //
  // The run's first year for the months it has (7.12.0, PlanTiming.year0MonthsOf; services/PaidYear.js): a plan still to
  // start, from its stop month; a retired plan, from the month of its pots — this month, a locked plan's recorded position,
  // or the month it was locked — to March, whether that year is its year 0 or a later one (one axis: a plan two years in and
  // the same plan made today agree). 12: a whole year.
  // (the months gone are read on this run's own clock, `now`, as the timing is: a config built on another clock — the
  // planner's, which passes none — carries that clock's month, R5)
  const monthsGone = lived > 0 ? runPositionOf(settings, timing).monthsIntoYear : 0;
  // (F1b) from the later of the pots' month and the first month the plan pays (PlanTiming.firstYearPaymentsOf, the one reader)
  const y0 = firstYearPaymentsOf(settings, timing.firstTaxYear + lived,
    lived > 0 ? 12 - monthsGone : year0MonthsOf(timing, settings.potsAsOf && typeof settings.potsAsOf === 'object' ? settings.potsAsOf : null));
  // (F1c) its day: the saved date, else the day the plan's count of the person's age reaches the State Pension age
  // (StatePensionStart.withSpDay, the route the engine config takes), so no first year is counted from 6 April
  const spDay = withSpDay(settings, now);
  const y0Sp = spAnnual > 0 && spStartYear === 0 ? spPartYearMonthsOf(spDay.spStartDate, timing.firstTaxYear + lived, y0) : null;   // the State Pension's months of it (its weeks)
  // The share of its first tax year the State Pension is paid in (7.36.0, one clock: its weeks to 5 April, StatePensionUtils
  // spTaxYearFirstRatio): a part year 0's own months when it starts in one (one already being paid pays every month of it),
  // the whole year when it began before the run's first tax year.
  const spFirstYearRatioTaxYear = y0Sp != null ? y0Sp / 12 : (spFirstShareFrom(spDay, timing.firstTaxYear + lived) ?? cfg.spFirstYearRatio ?? 1);
  // What arrives in a year's months (services/PaidYear.js, the one reading every way uses). Money paid before the pots — a
  // lump sum, the taxable account, the ISA in a closed year — pays the year's need for the months it has, after the State
  // Pension in them: in pounds, then read back as a rate a year (otherIncomeByYear is a rate; PaidYear.otherIn takes its
  // months), so a part year 0 neither charges the money a whole year nor spends it on what the State Pension pays.
  const paid = { year0Months: y0 < 12 ? y0 : undefined, spAnnual, spStartYear, spFirstYearRatioTaxYear };
  const share = (y) => monthsOf(paid, y) / 12;
  const owed = (v, y, other) => Math.max(0, (v - other) * share(y) - spIn(paid, y));   // what year y asks of the pots, in pounds
  const windfallUse = hasWindfall ? applyWindfallsToNeed(needByYear.map((v, y) => owed(v, y, otherBase[y])), windfallByYear) : null;
  const otherOpen = windfallUse ? otherBase.map((v, y) => v + windfallUse.usedByYear[y] / share(y)) : otherBase;
  // The years the pension cannot yet be touched (7.4.1, services/PensionLock.js), from the tax year the run starts in. The
  // bought strategies buy nothing for them from the pension: what the pots must pay in each (after other income, lump sums
  // and the taxable account, which the line above has already spent in order) is paid from the ISA, set aside at its real
  // value, and so reads as other income in those years; what the ISA cannot pay is that year's income cut. Pots & Valves
  // and Buckets close the pension in their own engine (pnvCfg.pensionLockedMonths, SimulationEngine). Null — every plan
  // whose holder can already draw — and the plan below is the object it always was.
  // (7.39.0, one clock in months) the pension pays from the month its holder's birthday at the age falls in: the closed
  // months of each year (`cm`) are the year's months before then among those it pays; the year the birthday falls in is
  // closed for its months before it alone, and its other months are paid as any open month
  const lockRaw = pensionLockOf(settings, { now, fromTaxYear: timing.firstTaxYear + lived, pensionPot: pot, year0Months: y0 });
  const closed = lockRaw ? Math.min(lockRaw.years, durationYears + 1) : 0;
  const cm = (y) => closedMonthsIn(lockRaw, y, monthsOf(paid, y));
  // The ISA is tax-free in the hand: it pays what the pension's pounds would have left after tax, on top of the year's other
  // income (the plan's own bands, which rise with prices, so they stand still in today's money). A part year's tax is the
  // year's rate for its months, as Pots & Valves takes it (the pounds of the months as a rate a year, then their share).
  const bands = { pa: settings.pa ?? 12570, brl: settings.brl ?? 50270, hrl: settings.hrl ?? 125140 };
  const netAt = (g) => grossToNet(Math.max(0, g), bands.pa, bands.brl, bands.hrl);
  // what the pots must pay in each year, in pounds for its months, after the income that comes anyway and the lump sums: the
  // figure every way is asked for (the life timeline and the bridge years read it, 7.17.0; nothing here reads it back)
  const fromPotsByYear = needByYear.map((v, y) => owed(v, y, otherOpen[y]));
  // what the closed months of each closed year ask of the pots (the year's pounds for their share of its months), and what
  // paying g of it costs the money outside the pension: the year's tax rate on those months (a whole closed year: as before)
  const cs = (y) => cm(y) / 12;
  const closedNeed = fromPotsByYear.map((v, y) => (y < closed && monthsOf(paid, y) > 0 ? v * cm(y) / monthsOf(paid, y) : 0));
  const costOfClosed = (y, g) => (cs(y) > 0 ? cs(y) * (netAt(otherOpen[y] + g / cs(y)) - netAt(otherOpen[y])) : 0);
  const closedPay = closed > 0 ? payClosedYears(closedNeed, closed, isa, {
    costOf: costOfClosed,
    grossFor: (y, m) => (cs(y) > 0 ? cs(y) * (netToGross(netAt(otherOpen[y]) + m / cs(y), bands.pa, bands.brl, bands.hrl) - otherOpen[y]) : 0)
  }) : null;
  // what each closed year costs the money outside the pension when it is paid in full (the bridge years' need, 7.17.0)
  const closedCostByYear = Array.from({ length: closed }, (_, y) => costOfClosed(y, closedNeed[y]));
  // Other income a year, as the ways read it: the closed years' ISA pays as other income in them (a rate, as above)
  const otherIncomeByYear = closedPay ? otherOpen.map((v, y) => (y < closed ? v + closedPay.paid[y] / share(y) : v)) : otherOpen;
  return { params, timing, cfg, lived, startAge, pot, isa, target, spAnnual, spStartYear, durationYears, yearsLeft, rawSchedule, extraNeedByYear, windfallByYear, hasLumpy, needByYear, windfallUse, otherOpen, otherIncomeByYear, lockRaw, closed, closedPay, monthsGone, y0, y0Sp, spFirstYearRatioTaxYear,
    otherBase, dbByYear, fromPotsByYear, closedCostByYear,
    // (7.39.0) each closed year's closed months and the months it pays (the birthday year: fewer closed than paid)
    closedMonthsByYear: Array.from({ length: closed }, (_, y) => cm(y)), monthsByYear: Array.from({ length: closed }, (_, y) => monthsOf(paid, y)) };
}

/** The plan's `pensionLock` from its need (planNeedOf): the access age, the closed years, what was paid and left unpaid in each, and their months. */
export function lockOfNeed(n) {
  const { lockRaw, closed, closedPay } = n;
  // paid and unpaid are the pounds of each closed year's months; `months` says how many each has (a part year 0 fewer)
  const paid = { year0Months: n.y0 < 12 ? n.y0 : undefined };
  // (7.39.0) `spent`: what each closed year spends of the money outside the pension (its own pounds), so the ISA set aside for
  // them can be read apart from a lump sum's carry (windfallUsedOf). `months`: each closed year's closed months (the birthday
  // year's before the pension opens alone); `closedMonths`, `opensMonth` and `opensOn` when it opens, on one clock in months
  return { accessAge: lockRaw.accessAge, years: closed, fromTaxYear: lockRaw.fromTaxYear, opensTaxYear: lockRaw.opensTaxYear, paid: closedPay.paid, unpaid: closedPay.unpaid,
    months: closedPay.paid.map((_, y) => closedMonthsIn(lockRaw, y, monthsOf(paid, y))), spent: closedPay.spent,
    closedMonths: lockRaw.closedMonths, opensMonth: lockRaw.opensMonth, opensOn: lockRaw.opensOn };
}

/**
 * The years a plan's settings cannot take money from the pension, as its run sees them (7.4.1): planFromSettings's
 * `pensionLock` (the access age, the closed years and what the money outside the pension pays and leaves unpaid in each).
 * No test is run. Null when nothing is closed.
 */
export function pensionLockForSettings(settings, now = undefined) {
  const s = settings || {};
  const n = planNeedOf(s, simulationConfigFromSettings({}, s, now), { now, startAge: runStartAgeOf(s, now) });
  return n.closedPay ? lockOfNeed(n) : null;
}

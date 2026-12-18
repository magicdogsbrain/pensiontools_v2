/**
 * Legacy Decision Engine (de-inlined from index.html's calcDecisionPWA).
 *
 * This is the monthly Decision Tool calculation, now a real module. Storage/SP reads are
 * injected via `deps` ({ settings, history, allTaxYears, spInfo }); index.html builds them
 * in calcDecisionWithDeps and delegates here. Behaviour is pinned by the golden master
 * (tests/golden) — any change here shows up as a reviewed fixture diff.
 *
 * This is the seam the unification is progressively refactoring (proper tax, 6-April tax
 * year, one protection/glidepath/SP source), on the way to the unified DrawdownStrategy.
 */

import { getTaxYear, parseMonth } from '../utils/DateUtils.js';
import { DECISION_ASSUMED_CPI } from './InflationModel.js';
import { grossToNet, calculateTax } from './TaxCalculator.js';
import { calculateGlidepath, glideShareForYear } from './GlidepathService.js';
import { planDrawdown } from './DrawdownStrategy.js';
import { assessProtection, growthVsGlide, diversifierGlidepath, isBelow, PROTECTION_DEFAULTS, protectionMultForStreak } from './ProtectionStrategy.js';
import { planTaxBoost, BOOST_DEFAULTS, planBandFillRecycle, RECYCLE_DEFAULTS } from './TaxBoostStrategy.js';
import { planSourcing, planSourcingOrdered } from './WithdrawalSourcing.js';
import { newSleeve, topUpFromSleeve, withdrawFromSleeve, incomeTaxOnSleeve, routeWindfall, GIA_DEFAULTS } from './TaxableSleeve.js';
import { decisionAnchorYear, taxYearKey, taxYearLabel, priceRiseBetween } from './PlanTiming.js';
import { closedMonthWords } from './PensionLock.js';
import { taxFreeFractionOf, LUMP_SUM_ALLOWANCE } from './FlexibleAccess.js';
import { spInMonthsDrawn } from './TaxYearSetUp.js';

// Tax year from a "YYYY-MM" string. Delegates to the canonical helper, which honours the
// 6 April boundary; parseMonth resolves the month to day 15 so month-granularity dates
// always land on the correct side of 6 April. Parity-proven vs the old `m >= 4` rule.
    export function getTaxYearFromDate(dateStr) {
      return getTaxYear(parseMonth(dateStr));
    }

    // Plan year of a date: the tax year it falls in minus the plan's first tax year (6.4.0: the
    // saved anchor, see PlanTiming.decisionAnchorYear — not a hard-coded 2026). SIGNED: negative before year 0 (a plan
    // stored the old way, with a later start). Callers clamp at 0 where a track or an inflation chain is read.
    export function getYearNum(dateStr, firstTaxYear = 2026) {
      const [y, m] = dateStr.split('-').map(Number);
      return (m >= 4 ? y : y - 1) - firstTaxYear;
    }



/**
 * The month worked out, at once (7.2.0): the engine's body never waited on anything, so the new app's Month by month works
 * a month out as the boxes are typed with this; calcDecisionPWA below is the same call for every caller that awaits it.
 */
export async function calcDecisionPWA(dateStr, equity, bond, cash, deps) {
  return calcDecision(dateStr, equity, bond, cash, deps);
}

export function calcDecision(dateStr, equity, bond, cash, deps) {
      const settings = deps.settings;
      const history = deps.history;
      const allTaxYears = deps.allTaxYears;
      const taxYear = getTaxYearFromDate(dateStr);
      // ONE anchor for plan year 0 (6.4.0): the plan's saved first tax year. A month before it (only on a plan stored the
      // old way, with a later start) reads its tracks as year 0.
      const anchorYear = decisionAnchorYear(settings, allTaxYears, taxYear);
      const yearNumSigned = getYearNum(dateStr, anchorYear);
      const yearNum = Math.max(0, yearNumSigned);
      const [year, month] = dateStr.split('-').map(Number);

      // Validate that the tax year exists
      if (!allTaxYears[taxYear]) {
        throw new Error(`Tax year ${taxYear} is not configured. Please add it in the Settings tab before calculating.`);
      }

      const taxYearConfig = allTaxYears[taxYear];

      // Get tax config from the specific tax year
      const PA = taxYearConfig.pa || 12570;
      const BRL = taxYearConfig.brl || 50270;
      const HRL = taxYearConfig.hrl || 125140;
      const OTHER = taxYearConfig.other || 0;

      // Year-level tax efficiency settings (from wizard)
      const isTaxEfficientYear = taxYearConfig.isTaxEfficient !== false; // Default true
      const yearlyIsaSavingsAllocation = taxYearConfig.isaSavingsAllocation || 0;
      const grossIncomeToDate = taxYearConfig.grossIncomeToDate || 0;
      const confirmedSalary = taxYearConfig.confirmedSalary || settings.baseSalary;

      // Calculate ISA used so far EXCLUDING the current month (to prevent double-counting when recalculating)
      const existingMonthRecord = history.find(h => h.date === dateStr);
      const existingMonthIsa = existingMonthRecord?.isa || 0;
      const isaSavingsUsedSoFar = Math.max(0, (taxYearConfig.isaSavingsUsed || 0) - existingMonthIsa);

      // State pension comes from decision settings using HMRC forecast data
      // Uses the new spStartDate and spWeeklyAmount fields
      const spInfo = deps.spInfo;
      const STATE = spInfo.amount || 0;   // the tax year's TOTAL (partial in the year it starts) — used for the year's tax
      // What actually arrives THIS month: the full monthly payment once the start month is reached, nothing
      // before it (6.11.0 — a first-year State Pension was spread over twelve months).
      const STATE_M = !STATE ? 0
        : (spInfo.startYm && String(dateStr).slice(0, 7) < spInfo.startYm) ? 0
        : (spInfo.monthlyFull != null ? spInfo.monthlyFull : STATE / 12);

      // Glidepath minimums for a plan year — ONE routine for this month and for any recorded month
      // whose own glidepaths were not saved with it (the protection count below), so the two can
      // never be worked out differently.
      // Cumulative inflation uses each year's CPI (PWA logic). Depleting fund minimums. With the
      // rising-equity glidepath ("bond tent") on, the entered equity/bond split is overridden: only
      // their TOTAL matters, re-divided by the glide's target share for the year (identical formula
      // to the Stress engine, so the two stay in lockstep). Cash is left alone. Glide off
      // (equityGlide falsy) → byte-identical to the old behaviour.
      // The pots the floors start from are the plan's pots on the day they were entered: year 0's for a plan locked in its
      // year 0 or before (every plan until 6.50.0), else the plan year they belong to (`deps.potsYear`: PlanFromToday.
      // runPositionOf — a plan locked in a later year, or one whose start was moved back under its lock). From there they
      // rise with prices and run down over the years left, as the Stress engine runs the plan from that year (PlanFromToday.
      // planAsSeenFromToday: the run's year 0 is that plan year, its length the years left). A year before it reads the
      // pots as entered. The bond tent's share is the plan's own, read at the plan year, as in the Stress engine.
      const potsYear = Math.max(0, Math.round(+deps.potsYear || 0));
      const floorYears = Math.max(1, (+settings.duration || 0) - potsYear);
      const glidepathsForYear = (yn) => {
        let ci = 1;
        for (let i = potsYear; i < yn; i++) {
          const yStr = taxYearKey(anchorYear + i);   // walk the tax years from the plan's start (from the pots' year)
          const yearCPI = (allTaxYears[yStr] || {}).cpi || DECISION_ASSUMED_CPI; // entered CPI is authoritative; unentered assumes 4%
          ci *= 1 + yearCPI;
        }
        const fy = Math.max(0, yn - potsYear), fd = potsYear > 0 ? floorYears : settings.duration;
        let e = calculateGlidepath(settings.equityMin, fy, fd, ci, true);
        let b = calculateGlidepath(settings.bondMin, fy, fd, ci, true);
        const c = Math.round(calculateGlidepath(settings.cashTarget, fy, fd, ci, false));
        const share = glideShareForYear(settings.equityGlide, yn, settings.duration);
        if (share != null) {
          const growthMin = e + b;
          e = growthMin * share;
          b = growthMin * (1 - share);
        }
        // The diversifiers sleeve's glidepath for the year, from its starting value: raised by
        // the same inflation and run down the same way as the two floors above (the bond tent only
        // re-divides shares + bonds, so it leaves the sleeve alone). Identical to the Stress engine.
        const sleeveGlide = (startValue) => diversifierGlidepath(startValue, fy, fd, ci);
        return { cumInf: ci, adjEquity: Math.round(e), adjBond: Math.round(b), adjCash: c, growthGlideExact: e + b, sleeveGlide };
      };
      const { adjEquity, adjBond, adjCash, growthGlideExact, sleeveGlide } = glidepathsForYear(yearNum);
      // The plan's own figures (its income, its lump sums) are in the prices of the steps' prices year (PlanTiming.
      // stepsPricesYearOf, `deps.stepsPricesYear`: MonthDecision reads it); this tax year's money is that raised by the one
      // chain (PlanTiming.priceRiseBetween). The floors above are the pots', raised from the year the pots belong to; with no
      // year handed in it is that year, as before.
      const stepsPricesYear = Number.isFinite(+deps.stepsPricesYear) && +deps.stepsPricesYear > 0 ? Math.round(+deps.stepsPricesYear) : anchorYear + potsYear;
      const cumInf = priceRiseBetween(stepsPricesYear, anchorYear + yearNum, allTaxYears).factor;

      const totalGrowth = equity + bond;
      const minGrowth = adjEquity + adjBond;
      let consec = 0;

      // Get prior history for protection mode calculation
      const priorHistory = history.filter(h => h.date < dateStr);

      // Consecutive months paid from cash — REPORTED on the record (it is what the user sees in the
      // history), but since our ruling it plays no part in switching protection on.
      for (let i = priorHistory.length - 1; i >= 0; i--) {
        if (priorHistory[i].source && priorHistory[i].source !== 'Growth') consec++;
        else break;
      }

      // THE PROTECTION COUNT (our rule, identical in the Stress engine): consecutive months in
      // which the growth pots — shares + bonds + diversifiers — added up to less than the sum of their
      // glidepaths. The diversifiers sleeve's glidepath is its starting value raised by inflation and
      // run down over the plan like the other two (decided 30 Sep 2026: "same as shares and bonds").
      const diversifierNow = deps.diversifier || 0;
      const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
      // The sleeve's STARTING value: the one handed in, else the plan's saved starting value — put on
      // its glidepath for the year being judged; a plan that has neither (a sleeve value typed in
      // with no sleeve in the settings) reads it as on target.
      // No sleeve value entered this month (the entry box is optional and reads 0 when left alone) → the sleeve is on
      // NEITHER side: a plan with a sleeve in its settings must not read as "below by the whole sleeve" — and be cut —
      // just because the box was left empty.
      const sleeveStart = num(deps.diversifierTarget) || num(settings.diversifierStart) || 0;
      const diversifierGlideFor = (held, glideOf = sleeveGlide) => (held > 0 ? (sleeveStart > 0 ? glideOf(sleeveStart) : held) : 0);
      // This month is judged against the glidepaths in whole pennies, as the Stress engine does (the
      // figures shown on screen are the same ones rounded to the pound): a growth pot drawn down to
      // exactly its floor is ON its glidepath, and rounding the floor up must not tip it under.
      const vsGlide = growthVsGlide({ equity, bond, diversifier: diversifierNow, equityGlide: growthGlideExact, bondGlide: 0, diversifierGlide: diversifierGlideFor(diversifierNow) });
      // A recorded month: the verdict saved with it when there is one. Otherwise the pot values on the
      // record against the glidepaths saved with it — or, for a record without them, against the
      // glidepaths worked out for its date exactly as above. The saved glidepaths are two figures each
      // rounded to the pound, so their sum can sit up to £1 above the true line: a month counts only
      // when the pots are below it by more than that (a pot sitting exactly on its floor is not below).
      // A record that does not carry the sleeve's value is read as having had it on its target. A
      // record with no pot values at all cannot be judged and ends the run.
      const recordBelowGlide = (h) => {
        if (typeof h.belowGlide === 'boolean') return h.belowGlide;
        const e = num(h.equity), b = num(h.bond);
        if (e == null || b == null) return false;
        const d = num(h.diversifier);
        // The record's OWN plan year: the sleeve's glidepath (and, below, the floors) as they stood then.
        const g = glidepathsForYear(Math.max(0, getYearNum(h.date, anchorYear)));
        const sleeve = { diversifier: d ?? 0, diversifierGlide: d == null ? 0 : diversifierGlideFor(d, g.sleeveGlide) };
        const ge = num(h.adjEquity), gb = num(h.adjBond);
        if (ge != null && gb != null) {
          return isBelow(e + b + sleeve.diversifier, ge + gb + sleeve.diversifierGlide - 1);
        }
        return growthVsGlide({ equity: e, bond: b, equityGlide: g.growthGlideExact, bondGlide: 0, ...sleeve }).below;
      };
      let consecBelowGlide = 0;
      for (let i = priorHistory.length - 1; i >= 0; i--) {
        if (recordBelowGlide(priorHistory[i])) consecBelowGlide++;
        else break;
      }

      // Trailing protection streak (consecutive most-recent records in protection) — drives the
      // Guyton-Klinger-aligned escalating cut: half-depth for the first year of an episode.
      let protStreak = 0;
      for (let i = priorHistory.length - 1; i >= 0; i--) {
        if (priorHistory[i].inProtection) protStreak++;
        else break;
      }

      // Shared protection decision (same module the Stress engine uses). disableProtection is
      // honoured the same way the Stress engine honours it (previously decision-side had no off
      // switch, so seeded plans could disagree about whether protection fired at all).
      // Buckets in order (deps.sourcingMode 'ordered') spends cash first by design, so the per-pot
      // floors say nothing: judge the WHOLE SIPP against the whole track and count the recorded
      // months below it (belowTrack is saved on each record).
      const ordered = deps.sourcingMode === 'ordered';
      const trackLine = adjEquity + adjBond + adjCash - (settings.recoveryBuffer || PROTECTION_DEFAULTS.RECOVERY_BUFFER);   // dead band, as the Stress engine
      const belowTrack = ordered && isBelow(equity + bond + cash, trackLine);
      let consecBelow = 0;
      for (let i = priorHistory.length - 1; i >= 0; i--) { if (priorHistory[i].belowTrack) consecBelow++; else break; }
      const inProtection = settings.disableProtection ? false : assessProtection({
        totalGrowth: ordered ? equity + bond + cash : vsGlide.growth,
        minGrowth: ordered ? trackLine : vsGlide.glide,
        consecBelowGlide: ordered ? (belowTrack ? consecBelow : -1) : consecBelowGlide,
        wasInProtection: priorHistory.length > 0 && priorHistory[priorHistory.length - 1].inProtection,
        consecutiveLimit: settings.consecutiveLimit || 3,
        recoveryBuffer: settings.recoveryBuffer || PROTECTION_DEFAULTS.RECOVERY_BUFFER
      });

      // Calculate remaining months in tax year
      const remainingMonths = month >= 4 ? (16 - month) : (4 - month);
      const effectiveRemainingMonths = Math.max(1, remainingMonths);

      // Target income. A WIZARD-CONFIRMED salary is nominal for its own tax year (the wizard's
      // suggestion chain already compounds CPI/decline year on year), so it is used as-is; only
      // the unconfirmed fallback (plan base salary) is inflated by cumulative CPI. Previously the
      // engine multiplied confirmedSalary by cumInf too — a double-uplift that was masked by a
      // wizard bug which reset the suggestion base to the plan salary each year.
      const target = taxYearConfig.confirmedSalary
        ? taxYearConfig.confirmedSalary
        : settings.baseSalary * cumInf;
      const other = OTHER + STATE_M * 12;   // this month's fixed income, annualised, sizes this month's SIPP draw
      const targetNet = grossToNet(target, PA, BRL, HRL);

      // Calculate ISA/SIPP based on year-level tax efficiency mode
      let sipp, isa, note;
      let stdSippForHistory = 0; // Standard SIPP before protection reduction, for tax boost tracking
      let boostAmount = 0;
      let protectionInducedTaxEfficiency = false;
      let isaSavingsUsedThisMonth = 0;

      // Pension access method (plan-defining, locked with the settings): 'drawdown' = tax-free
      // cash already taken, every withdrawal fully taxable (f=0, the historical behaviour);
      // 'ufpls' = a quarter of each withdrawal is tax-free (f=0.25) UNTIL the lifetime Lump Sum
      // Allowance is exhausted, after which withdrawals revert to fully taxable.
      // ONE rule with the tax-year set-up (7.12.0, FlexibleAccess.taxFreeFractionOf). Phased access: settings.ufplsYears limits
      // the UFPLS phase to the first N plan years (yearNum is 0-based from the plan's first tax year); blank/0 = the whole plan.
      const LSA = LUMP_SUM_ALLOWANCE;
      const lifetimeTaxFreeUsed = history.reduce((sum, h) => sum + (h.taxFree || 0), 0);
      const taxFreeF = taxFreeFractionOf(settings, history, yearNum);
      const ufpls = taxFreeF > 0;
      // PCLS-at-switch: the decision tool ADVISES the real-world action rather than silently
      // moving money the user actually holds. In the switch year (only — assume done after),
      // suggest taking 25% of the remaining pot tax-free into the ISA, capped by remaining LSA.
      // A switch year that falls while the pension cannot be touched (7.4.1, deps.pensionOpensTaxYear) moves to the first year
      // it opens, as the Stress engine takes the lump then (SimulationEngine: not in a closed month). No lock: the switch year.
      const pclsYear = Math.max(Math.floor(settings.ufplsYears || 0), deps.pensionOpensTaxYear > 0 ? deps.pensionOpensTaxYear - anchorYear : 0);
      let pclsSuggestion = 0;
      if (settings.accessMethod === 'ufpls' && settings.ufplsThenPcls && settings.ufplsYears > 0
          && yearNum === pclsYear && lifetimeTaxFreeUsed < LSA) {
        pclsSuggestion = Math.max(0, Math.min(0.25 * (equity + bond + cash), LSA - lifetimeTaxFreeUsed));
      }

      // Mid-year start frame (wizard-configured partial first year): the year's target is
      // delivered over the REMAINING months, and income received before drawdown started
      // (grossIncomeToDate) both reduces what the SIPP must provide AND consumes the year's
      // tax bands. For a normal full year this collapses to the identity (12 months, £0).
      const deliverMonths = Math.max(1, Math.min(12, taxYearConfig.remainingMonths || 12));
      const preStartIncome = deliverMonths < 12 ? (grossIncomeToDate || 0) : 0;
      // Tax already deducted on that income (6.4.1). When the wizard has it (payslips), the tax still to
      // come is the year's total less what is paid — right for someone drawing under cumulative PAYE
      // since April. Without it, the old assumption: the earlier income was taxed on its own bands.
      const taxPaidToDate = taxYearConfig.taxPaidToDate;
      const priorTax = (deliverMonths < 12 && taxPaidToDate != null && taxPaidToDate !== '') ? Math.max(0, +taxPaidToDate || 0) : calculateTax(preStartIncome, PA, BRL, HRL);

      // Calculate remaining ISA allocation
      const remainingIsaAllocation = Math.max(0, yearlyIsaSavingsAllocation - isaSavingsUsedSoFar);
      const monthlyIsaFromAllocation = remainingIsaAllocation / effectiveRemainingMonths;

      // ---- Taxable sleeve (GIA) — the wrapper a lump sum actually has to live in ----
      // The user enters the account's value (and what it cost) each month like the ISA. It pays
      // the month's top-up BEFORE the ISA (least tax-efficient money first; its income is taxed
      // every year it sits there), net of CGT on the realised gain — nil on gilts, which are
      // CGT-exempt. A GIA draw is NOT taxable income: it does not fill the personal allowance or
      // the basic-rate band, so the SIPP band-filling arithmetic below is untouched by it.
      const giaBalance = Math.max(0, deps.giaBalance || 0);
      const giaBasisIn = deps.giaBasis == null || deps.giaBasis === '' ? null : +deps.giaBasis;
      const giaSleeve = newSleeve(giaBalance, settings.taxableMix || 'equity', giaBasisIn);
      const giaBasisStart = giaSleeve.basis;
      const holdIsa = settings.isaDrawdownStrategy === 'hold';
      // This TAX YEAR's records: the CGT exemption (£3,000) is a tax-year allowance, tracked across
      // the months already recorded plus any gains realised outside the tool (wizard field).
      const taxYearStartForGia = month >= 4 ? year : year - 1;
      const tyHistoryForGia = priorHistory.filter(h => { const [hy, hm] = h.date.split('-').map(Number); return (hm >= 4 ? hy : hy - 1) === taxYearStartForGia; });
      const cgtUsedSoFar = tyHistoryForGia.reduce((s, h) => s + (h.giaGainUsed || 0), 0) + (taxYearConfig.cgtExemptionUsed || 0);
      const isaSubscribedSoFar = tyHistoryForGia.reduce((s, h) => s + (h.recycleNet || 0) + (h.isaSubscribed || 0), 0);
      let giaDraw = 0, giaCgt = 0, giaNet = 0, giaGainUsed = 0, cgtUsedAfter = cgtUsedSoFar, topUpBand = 'basic';

      if (isTaxEfficientYear) {
        // TAX-EFFICIENT MODE: Use ISA to keep SIPP at/below BRL
        const monthlyFixedIncome = other / 12;

        // Calculate the STANDARD monthly SIPP (what we'd draw without protection)
        // This must be CONSISTENT regardless of prior protection draws
        //
        // Use the expectedMonthly.sipp.gross from tax year config (calculated by wizard)
        // This ensures stdSipp is always the same value regardless of protection history
        const thisTaxYearHistory = history.filter(h => h.taxYear === taxYear && h.date < dateStr);

        const monthlyTargetGross = target / 12;
        const isaBalance = deps.isaBalance || 0;
        let stdSipp, isaToUse;

        // The top-up pot is the ISA PLUS the taxable sleeve (split GIA-first below). With no GIA
        // this is exactly the old `isaBalance > 0` branch. An ISA on 'hold' is still never drawn;
        // a sleeve alongside it is drawn regardless (holding taxable money idle is not a policy).
        if (isaBalance + giaBalance > 0) {
          // ISA as a real pot via the shared DrawdownStrategy (Option A band management):
          // SIPP to BRL, ISA tops up the net gap tax-free, extra SIPP above BRL when the pot
          // can't cover it. Same engine as the Stress Tester (both call planDrawdown), which
          // is what lets a replayed Monte-Carlo trajectory agree with the Decision Tool.
          // Mid-year start: plan the REMAINING months only. Income earned before drawdown began
          // was spent in those months — it consumes this year's allowance and basic-rate band but
          // does not reduce what each remaining month needs (target/12). Both the target and the
          // other income are therefore pro-rated to the months left; the pre-start income is added
          // to both sides so the band arithmetic sees it. Full year, £0 before => identical to before.
          const share = deliverMonths / 12;
          const plan = planDrawdown({
            targetGross: target * share + preStartIncome, fixedIncome: other * share + preStartIncome, pa: PA, brl: BRL, hrl: HRL,
            taxFreeFraction: taxFreeF,
            isaBalance: holdIsa ? giaBalance : isaBalance + giaBalance,
            strategy: (holdIsa && giaBalance > 0) ? 'minimiseEarlyTax' : (settings.isaDrawdownStrategy || 'minimiseEarlyTax'),
            // yearsUntilSp only affects the maximiseLongevity ration cap. The Decision Tool has
            // no UI to select that strategy (always Option A / minimiseEarlyTax, which ignores
            // this), so 0 is safe today. If longevity is ever exposed here, compute real
            // years-until-SP from the SP start date — see tests/crossval/replay.test.js "KNOWN GAP".
            yearsUntilSp: 0
          });
          // Monthly NEED, not the annual target crammed into the remaining months: a September start
          // draws 1/12 of the year's target each month (the no-ISA path already did this); the tax
          // below is then worked out on the months actually drawn.
          stdSipp = plan.sippGross / deliverMonths;
          isaToUse = plan.isaDraw / deliverMonths;
          topUpBand = plan.taxable > BRL + 1 ? 'higher' : 'basic';
        } else {
          // Legacy per-tax-year ISA allocation path (unchanged when no ISA balance is set).
          if (taxYearConfig.expectedMonthly?.sipp?.gross > 0) {
            stdSipp = taxYearConfig.expectedMonthly.sipp.gross;
          } else {
            const brlHeadroom = Math.max(0, BRL - grossIncomeToDate - other);
            // headroom is TAXABLE capacity; under UFPLS a gross draw only counts (1-f) taxable
            const maxMonthlySippAtBrl = (brlHeadroom / (1 - taxFreeF)) / 12;
            stdSipp = Math.min(monthlyTargetGross - monthlyFixedIncome, maxMonthlySippAtBrl);
          }
          const monthlyTargetNet = grossToNet(target, PA, BRL, HRL) / 12;
          const grossAtBrl = Math.min(target, BRL);
          const monthlyNetAtBrl = grossToNet(grossAtBrl, PA, BRL, HRL) / 12;
          const isaNeeded = Math.max(0, monthlyTargetNet - monthlyNetAtBrl);
          isaToUse = Math.min(isaNeeded, monthlyIsaFromAllocation);
        }
        // Split the month's top-up: the taxable sleeve pays first (grossed up for the CGT so the
        // pocket still gets the full amount), the ISA only what is left.
        if (isaToUse > 0 && giaBalance > 0) {
          const t = topUpFromSleeve(giaSleeve, isaToUse, topUpBand, cgtUsedSoFar);
          giaDraw = t.taken; giaCgt = t.cgt; giaNet = t.net; cgtUsedAfter = t.cgtUsed; giaGainUsed = t.cgtUsed - cgtUsedSoFar;
          // Sub-penny residual from the gross-up iteration is not an ISA draw.
          isaToUse = holdIsa ? 0 : (isaToUse - giaNet < 0.005 ? 0 : isaToUse - giaNet);
        }
        isaSavingsUsedThisMonth = isaToUse;
        stdSippForHistory = stdSipp; // Capture for history (before protection reduction)

        if (inProtection) {
          // Protection = reduce SIPP draw by protection factor
          const deepMult = 1 - (settings.protectionFactor || 20) / 100;
          sipp = stdSipp * protectionMultForStreak(protStreak, deepMult, settings.protectionEscalateMonths);
          isa = isaToUse;
          note = 'Protection';
        } else {
          sipp = stdSipp;
          isa = isaToUse;
          note = 'Tax-Efficient';

          // TAX BOOST: Catch up on protection shortfall (existing logic)
          const taxYearStart = month >= 4 ? year : year - 1;
          const thisTaxYearHistory = priorHistory.filter(h => {
            const [hy, hm] = h.date.split('-').map(Number);
            const hTaxYearStart = hm >= 4 ? hy : hy - 1;
            return hTaxYearStart === taxYearStart;
          });

          let protectionShortfall = 0;
          let annualSippSoFar = 0;

          thisTaxYearHistory.forEach(h => {
            annualSippSoFar += h.sipp || 0;
            if (h.inProtection && h.stdSipp) {
              protectionShortfall += (h.stdSipp - h.sipp);
            }
            if (h.boostAmount > 0) {
              protectionShortfall -= h.boostAmount;
            }
          });

          // Shared tax-boost decision (same module the Stress engine uses). The per-month cap
          // inside planTaxBoost is what stops the old end-of-tax-year "draw £17k this month" cram.
          const projectedAnnualTaxable = (annualSippSoFar + sipp * effectiveRemainingMonths) * (1 - taxFreeF) + other;
          boostAmount = planTaxBoost({
            shortfall: protectionShortfall,
            standardMonthly: stdSipp,
            remainingMonths: effectiveRemainingMonths,
            surplus: totalGrowth - minGrowth - BOOST_DEFAULTS.SURPLUS_BUFFER,
            brlHeadroom: BRL - projectedAnnualTaxable
          });
          if (boostAmount > 50) {
            sipp += boostAmount;
            note = 'Tax Boost';
          }
        }
      } else {
        // TAX-INEFFICIENT MODE: full SIPP draw to the target, no ISA — via the SAME shared
        // planners as the efficient branch (planDrawdown with an empty ISA + planTaxBoost).
        // Folding this (Aug 2026) fixed three latent divergences of the old hand-rolled copy:
        // UFPLS was ignored (gross wasn't reduced by the tax-free quarter), the partial-year
        // frame was ignored (always /12), and the boosts had no per-month anti-cram cap.
        let stdSipp;
        if (taxYearConfig.expectedMonthly?.sipp?.gross > 0) {
          stdSipp = taxYearConfig.expectedMonthly.sipp.gross;
        } else {
          const plan = planDrawdown({
            targetGross: target, fixedIncome: other + preStartIncome, pa: PA, brl: BRL, hrl: HRL,
            taxFreeFraction: taxFreeF, isaBalance: 0,
            strategy: settings.isaDrawdownStrategy || 'minimiseEarlyTax', yearsUntilSp: 0
          });
          stdSipp = plan.sippGross / 12;   // monthly need (see the efficient branch)
        }
        stdSippForHistory = stdSipp; // Capture for history (before protection reduction)
        isa = 0; // No ISA in tax-inefficient mode

        // This tax year's history scan (same shape as the efficient branch)
        const taxYearStart = month >= 4 ? year : year - 1;
        const thisTaxYearHistory = priorHistory.filter(h => {
          const [hy, hm] = h.date.split('-').map(Number);
          return (hm >= 4 ? hy : hy - 1) === taxYearStart;
        });
        let protectionShortfall = 0;
        let annualSippSoFar = 0;
        thisTaxYearHistory.forEach(h => {
          annualSippSoFar += h.sipp || 0;
          if (h.inProtection && h.stdSipp) protectionShortfall += (h.stdSipp - h.sipp);
          if (h.boostAmount > 0) protectionShortfall -= h.boostAmount;
        });

        if (inProtection) {
          const deepMult = 1 - (settings.protectionFactor || 20) / 100;
          sipp = stdSipp * protectionMultForStreak(protStreak, deepMult, settings.protectionEscalateMonths);
          note = 'Protection';

          // Protection-induced tax efficiency: the reduced draw may bring the projected annual
          // taxable below the BRL — fill the freed headroom via the shared planner (shortfall =
          // the whole headroom; planTaxBoost spreads it over the remaining months, funds it from
          // growth surplus, and applies the per-month cap the old hand-rolled version lacked).
          const projectedAnnualTaxable = (annualSippSoFar + sipp * effectiveRemainingMonths) * (1 - taxFreeF) + other;
          const brlHeadroom = BRL - projectedAnnualTaxable;
          boostAmount = planTaxBoost({
            shortfall: brlHeadroom,
            standardMonthly: stdSipp,
            remainingMonths: effectiveRemainingMonths,
            surplus: totalGrowth - minGrowth - BOOST_DEFAULTS.SURPLUS_BUFFER,
            brlHeadroom
          });
          if (boostAmount > 0) {
            sipp += boostAmount;
            protectionInducedTaxEfficiency = true;
            note = 'Protection-Induced Efficiency';
          }
        } else {
          sipp = stdSipp;
          note = 'Tax-Inefficient';

          // Catch-up after protection months — the same shared decision the efficient branch
          // and the Stress engine use.
          const projectedAnnualTaxable = (annualSippSoFar + sipp * effectiveRemainingMonths) * (1 - taxFreeF) + other;
          boostAmount = planTaxBoost({
            shortfall: protectionShortfall,
            standardMonthly: stdSipp,
            remainingMonths: effectiveRemainingMonths,
            surplus: totalGrowth - minGrowth - BOOST_DEFAULTS.SURPLUS_BUFFER,
            brlHeadroom: BRL - projectedAnnualTaxable
          });
          if (boostAmount > 0) {
            sipp += boostAmount;
            note = 'Tax Boost';
          }
        }
      }

      // Band-fill-and-recycle (opt-in, locked with the plan): with unused basic-rate headroom,
      // draw extra SIPP up to the band and contribute the net to the ISA. Advised only while
      // fully taxable (no UFPLS quarter in play) and not in protection. The extra draw is added
      // to `sipp` BEFORE the tax section below, so all tax figures include it automatically.
      let recycleGross = 0, recycleNet = 0;
      if (settings.bandFillRecycle && taxFreeF === 0 && !inProtection) {
        const tyStartR = month >= 4 ? year : year - 1;
        const tyHistR = priorHistory.filter(h => {
          const [hy, hm] = h.date.split('-').map(Number);
          return (hm >= 4 ? hy : hy - 1) === tyStartR;
        });
        let sippSoFarR = 0, recycledSoFar = 0;
        tyHistR.forEach(h => { sippSoFarR += h.sipp || 0; recycledSoFar += h.recycleNet || 0; });
        const projectedTaxableR = sippSoFarR + sipp * effectiveRemainingMonths + other + preStartIncome;
        const r = planBandFillRecycle({
          brlHeadroom: BRL - projectedTaxableR,
          remainingMonths: effectiveRemainingMonths,
          isaAllowanceLeft: RECYCLE_DEFAULTS.ISA_ANNUAL_ALLOWANCE - recycledSoFar
        });
        recycleGross = r.gross;
        recycleNet = r.net;
        if (recycleGross > 0) sipp += recycleGross;
      }

      // (the form and what you take) what the person typed in "From your pension this period, before tax" is what is taken:
      // the month's draw is that sum, the pots pay it by the same rules and the tax below is worked out on it. Absent (null):
      // the month worked out exactly as before.
      const drawTyped = deps.drawTyped != null && Number.isFinite(+deps.drawTyped) && +deps.drawTyped >= 0 ? +deps.drawTyped : null;
      if (drawTyped != null) { sipp = drawTyped; boostAmount = 0; recycleGross = 0; recycleNet = 0; note = 'What you take'; }

      // The pension cannot be touched this month (7.4.1, services/PensionLock.js): its holder is under their minimum pension
      // age in this tax year (deps.pensionOpensTaxYear, MonthDecision.engineSetup). Nothing is drawn from it; what its
      // standard draw would have left in the hand on top of the other income is paid from the taxable account first and the
      // ISA last (a held ISA too: it is all there is), as the Stress engine pays a closed month. What they cannot pay is
      // said, never taken from the pension. Absent: every month worked out exactly as before.
      // (7.39.0, one clock in months) before the month the pension first pays (deps.pensionOpensOn); a reading with only the
      // tax year (older callers) closes the months before it
      const closedMonth = deps.pensionOpensOn && Number.isFinite(+deps.pensionOpensOn.year)
        ? year * 12 + (month - 1) < deps.pensionOpensOn.year * 12 + deps.pensionOpensOn.month
        : deps.pensionOpensTaxYear > 0 && (month >= 4 ? year : year - 1) < deps.pensionOpensTaxYear;
      let closedShort = 0;
      if (closedMonth) {
        const std = Math.max(0, stdSippForHistory || 0);
        let netNeed = std > 0 ? Math.max(0, grossToNet(other + std * 12, PA, BRL, HRL) - grossToNet(other, PA, BRL, HRL)) / 12 : 0;
        if (netNeed > 0 && giaSleeve.value > 0) {
          const t = topUpFromSleeve(giaSleeve, netNeed, topUpBand, cgtUsedAfter);
          giaDraw += t.taken; giaCgt += t.cgt; giaNet += t.net; cgtUsedAfter = t.cgtUsed; giaGainUsed = t.cgtUsed - cgtUsedSoFar;
          netNeed = Math.max(0, netNeed - t.net);
        }
        const isaLeft = Math.max(0, (deps.isaBalance || 0) - (isa || 0));
        const fromIsa = Math.min(isaLeft, netNeed);
        isa = (isa || 0) + fromIsa;
        isaSavingsUsedThisMonth = isa;
        closedShort = netNeed - fromIsa < 0.005 ? 0 : netNeed - fromIsa;
        sipp = 0; boostAmount = 0; recycleGross = 0; recycleNet = 0; pclsSuggestion = 0;   // nor the tax-free lump (above)
        note = 'Pension closed';
      }

      // Store stdSipp for future catch-up calculations
      const stdSippMonthly = (BRL - other) / 12;

      // Determine withdrawal source
      // Diversifiers sleeve (opt-in via deps.diversifier). Tapped as a crisis reserve in a
      // downturn BEFORE the depressed growth pots — the same rule the Stress engine uses. Absent/0 →
      // every branch below is byte-identical to the 3-bucket behaviour (golden-safe).
      const diversifier = diversifierNow;
      const sleeveTargetNow = diversifierGlideFor(diversifier);

      // ---- Which pot pays: the SHARED sourcing rules (WithdrawalSourcing) ----
      // Identical module and numbers to the Stress engine — one rules engine, two surfaces:
      // the sim EXECUTES this plan; here it becomes the month's recommendation.
      const sourcingInputs = {
        draw: sipp,
        equity, bond, cash,
        // The sleeve is ranked against its glidepath for this plan year — the same figure the
        // protection test above and the Stress engine use (a sleeve value entered on a plan with
        // no sleeve in its settings reads as exactly on target). Until 6.16.0 this was the value
        // held, so the sleeve always read as "on target" here while the Stress engine ranked it
        // against its flat starting value: the two could name different pots.
        diversifier, diversifierTarget: sleeveTargetNow,
        hodl: 0,
        eqMin: adjEquity, bdMin: adjBond, csTarget: adjCash,
        inProtection
      };
      // Buckets in order (deps.sourcingMode): equities pay while at/above their £ path — here the
      // plan's equity floor for the year, the same line the Stress engine's path depletes to.
      const sourcing = deps.sourcingMode === 'ordered'
        ? planSourcingOrdered({ ...sourcingInputs, eqPath: deps.equityPath != null ? deps.equityPath : adjEquity, bdTarget: adjBond, band: deps.bucketBand ?? 0.10 })
        : planSourcing(sourcingInputs);
      const source = sourcing.source;
      const reason = sourcing.reason;
      const dEquity = sourcing.fromEquity;
      const dBond = sourcing.fromBond;
      const dCash = sourcing.fromCash;
      const dDiversifier = sourcing.fromDiversifier;
      // Warn when the month needed to eat into pots BELOW their floors (or genuinely ran out):
      // the cascade will sell depressed sleeves rather than fail, but the user must know.
      const dippedBelowFloors = (sourcing.fromEquity + sourcing.fromBond > 1e-9)
        && (inProtection || totalGrowth < minGrowth + sipp);
      const warn = (sourcing.shortfall > 1e-6 || dippedBelowFloors) ? 'Cash low!' : '';

      // Rebalancing check
      let rebal = '';
      const pDev = equity - adjEquity;
      const cDev = bond - adjBond;
      if (pDev > 5000 && cDev < -5000) {
        const mv = Math.floor(Math.min(pDev, -cDev) / 1000) * 1000;
        if (mv >= 5000) rebal = `Move £${mv.toLocaleString()} Equity→Bond`;
      } else if (cDev > 5000 && pDev < -5000) {
        const mv = Math.floor(Math.min(cDev, -pDev) / 1000) * 1000;
        if (mv >= 5000) rebal = `Move £${mv.toLocaleString()} Bond→Equity`;
      }

      // Cash replenishment advice — the module's own figure, so the recommendation matches what
      // the stress tester actually executes (rounded to £1k for readability; ≥£1k to show).
      let cashReplenish = '';
      const repAmount = Math.floor((sourcing.replenish || 0) / 1000) * 1000;

      if (repAmount >= 1000 && !sourcing.transfers) {
        cashReplenish = `Replenish Cash: Move £${repAmount.toLocaleString()} from growth funds`;
      }

      // Build alerts array
      const alerts = [];
      if (sourcing.transfers) {
        const e2b = Math.floor((sourcing.transfers.equityToBond || 0) / 1000) * 1000, b2c = Math.floor((sourcing.transfers.bondToCash || 0) / 1000) * 1000;
        if (e2b >= 1000) alerts.push({ message: `Waterfall: move £${e2b.toLocaleString()} from equities (above their path) into bonds`, severity: 'info', type: 'cash-replenish' });
        if (b2c >= 1000) alerts.push({ message: `Waterfall: move £${b2c.toLocaleString()} from bonds (above target) into cash`, severity: 'info', type: 'cash-replenish' });
      }
      // Protection is cutting income while an ISA sits idle (policy never touches it below the BRL):
      // say what the cut is and how long the ISA could cover it. Advice, not an automatic draw.
      const protCut = inProtection ? Math.max(0, (stdSippForHistory || 0) - sipp) : 0;
      const isaIdle = (deps.isaBalance || 0);
      if (protCut > 1 && isaIdle > 0 && isa <= 0 && settings.isaDrawdownStrategy !== 'hold') {
        const yrs = isaIdle / (protCut * 12);
        alerts.push({ message: `Protection is cutting your draw by £${Math.round(protCut).toLocaleString()}/mo. Your ISA (£${Math.round(isaIdle).toLocaleString()}) could cover that cut for about ${yrs >= 10 ? '10+' : yrs.toFixed(1)} years, tax-free — your call.`, severity: 'info', type: 'isa-bridge' });
      }
      if (warn) {
        alerts.push({ message: warn, severity: 'danger', type: 'low-cash' });
      }
      if (closedMonth) {
        const age = deps.pensionAccessAge;
        // (7.39.0) the one sentence (PensionLock.closedMonthWords): what the plan does, or by how much this month falls short
        const L = { accessAge: age, ...(Number.isFinite(deps.pensionOpensTaxYear) ? { opensTaxYear: deps.pensionOpensTaxYear } : {}), ...(deps.pensionOpensOn ? { opensOn: deps.pensionOpensOn } : {}) };
        alerts.push({ message: closedMonthWords(L, closedShort > 0 ? closedShort : 0), severity: closedShort >= 1 ? 'danger' : 'info', type: 'pension-closed' });
      }
      if (boostAmount > 50) {
        alerts.push({ message: `Tax Boost: +£${Math.round(boostAmount).toLocaleString()}/mo catch-up from protection shortfall`, severity: 'success', type: 'tax-boost' });
      }
      if (rebal) {
        alerts.push({ message: rebal, severity: 'warning', type: 'rebalance' });
      }
      if (cashReplenish) {
        alerts.push({ message: cashReplenish, severity: 'info', type: 'cash-replenish' });
      }

      // Calculate annual tax based on ACTUAL income for the year
      // Sum up: history SIPP + this month's SIPP + projected remaining at stdSipp
      const taxYearStart = month >= 4 ? year : year - 1;
      const thisTaxYearHistory = priorHistory.filter(h => {
        const [hy, hm] = h.date.split('-').map(Number);
        const hTaxYearStart = hm >= 4 ? hy : hy - 1;
        return hTaxYearStart === taxYearStart;
      });

      // SIPP drawn so far this tax year (from history)
      const sippYTD = thisTaxYearHistory.reduce((sum, h) => sum + (h.sipp || 0), 0);

      // Calculate remaining months after this one (partial first year has fewer slots)
      const monthsPassedIncludingThis = thisTaxYearHistory.length + 1;
      const monthsRemaining = Math.max(0, deliverMonths - monthsPassedIncludingThis);

      // Project the remaining months at THIS month's draw (protection included): assuming a snap back
      // to the standard draw overstated the year's tax in every protection month (persona test B27).
      const projectedRemainingSipp = monthsRemaining * sipp;

      // Total annual SIPP = YTD + this month + projected remaining at standard rate
      const totalAnnualSipp = sippYTD + sipp + projectedRemainingSipp;

      // Annual taxable = total SIPP + Other + State Pension + income earned before drawdown
      // started (mid-year first year) — that income consumed personal allowance/band headroom,
      // so ignoring it under-taxes every drawn month.
      // In a partial first year the fixed incomes count only for the months left: the earlier months'
      // share is already inside the income to date (6.4.1 — it was double-counted before).
      const fixedShare = deliverMonths / 12;
      // The State Pension inside the months drawn this year (6.11.6): when it starts on or after the first
      // month drawn, the year's whole (partial) total lands in these months; when it was already in payment,
      // the monthly payment × the months drawn (the earlier months' share sits in the income to date). Plans
      // without the start month keep the old share.
      const firstDrawYm = (() => { const d = new Date(year, month - 1 - (monthsPassedIncludingThis - 1), 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); })();
      // (ruling Z6: the one function the tax year's set-up uses too)
      const spInDraws = spInMonthsDrawn({ yearTotal: STATE, monthlyFull: spInfo.monthlyFull, startYm: spInfo.startYm, firstYm: firstDrawYm, months: deliverMonths });
      const annualTaxable = totalAnnualSipp * (1 - taxFreeF) + OTHER * fixedShare + spInDraws + preStartIncome;

      // Proper HMRC bands: 20% to BRL, 40% to HRL, 45% above, plus PA taper over £100k.
      const annualTax = calculateTax(annualTaxable, PA, BRL, HRL);

      // Monthly tax: the drawdown months carry the year's tax NET of what the pre-start income
      // would owe on its own, spread evenly over the months actually drawn.
      const monthlyTax = Math.max(0, annualTax - priorTax) / deliverMonths;

      // Net = gross taxable this month - monthly tax + ISA (tax-free) + the sleeve's net of CGT
      const monthlyTaxable = sipp + OTHER / 12 + STATE_M;
      const monthlyNet = monthlyTaxable - monthlyTax + isa + giaNet;

      // ---- Windfalls & bed-and-ISA: ADVICE, never a silent move of money the user holds ----
      // A lump sum the plan expects this year: say where it can legally go (this year's unused ISA
      // allowance, the SIPP room, the rest to a taxable account) so the entered balances follow.
      const windfallAdvice = [];
      // ISA on 'hold': the plan moves nothing new into it (it would never be drawn), so a lump sum's
      // ISA slice is not advised and neither is bed-and-ISA — the same rule as the Stress engine.
      const isaAllowanceLeft = holdIsa ? 0 : Math.max(0, GIA_DEFAULTS.ISA_ALLOWANCE - isaSubscribedSoFar);
      // Plan year 0 is the plan's saved first tax year — the same anchor as yearNum (6.4.0).
      const planYear = yearNumSigned;
      for (const w of Array.isArray(settings.windfalls) ? settings.windfalls : []) {
        if (!(w.amount > 0) || w.year !== planYear) continue;
        const amount = Math.round(w.indexation === 'level' ? w.amount : w.amount * cumInf);   // today's money in the plan → this year's £
        const split = routeWindfall({ ...w, amount }, { isaAllowanceLeft, relevantEarnings: settings.relevantEarnings || 0 });
        windfallAdvice.push({ label: w.label || 'Lump sum', amount, ...split });
        const gbp = (v) => '£' + Math.round(v).toLocaleString();
        const parts = [];
        if (split.toIsa > 0) parts.push(gbp(split.toIsa) + ' into your ISA (this year\'s unused allowance)');
        if (split.toSipp > 0) parts.push(gbp(split.toSipp) + ' gross into your SIPP (the most the rules allow' + (settings.relevantEarnings > 0 ? '' : ' with no earnings') + ')');
        if (split.toGia > 0) parts.push(gbp(split.toGia) + ' has to stay in a taxable account (GIA' + (w.mix ? ', held as ' + ({ equity: 'shares', gilt: 'gilts, CGT-free', bond: 'bond funds', balanced: 'a 60/20/20 mix', cash: 'cash' })[w.mix] || w.mix : '') + ') — add it to the taxable balance you enter here; it is drawn before the ISA and moved into the ISA each April');
        alerts.push({ message: (w.label || 'Lump sum') + ' of ' + gbp(amount) + ' expected this plan year: ' + parts.join('; ') + '.' + (holdIsa && w.wrapper !== 'pension' && w.wrapper !== 'isa' ? ' (Your ISA is on hold, so none of it is advised into the ISA — money there would never be drawn.)' : ''), severity: 'info', type: 'windfall' });
      }
      // Bed-and-ISA: with money in the taxable account and ISA allowance unused, move it — advised
      // at the start of each tax year (the year's first entry), with the CGT the move would realise.
      let bedAndIsaSuggestion = null;
      if (giaSleeve.value > 0 && settings.bedAndIsa !== false && !holdIsa && tyHistoryForGia.length === 0) {
        const room = Math.max(0, isaAllowanceLeft - windfallAdvice.reduce((s, a) => s + (a.toIsa || 0), 0));
        const move = Math.min(room, giaSleeve.value);
        if (move >= 1000) {
          const probe = withdrawFromSleeve({ value: giaSleeve.value, basis: giaSleeve.basis, mix: giaSleeve.mix }, move, topUpBand, cgtUsedAfter);
          bedAndIsaSuggestion = { amount: move, cgt: probe.cgt };
          alerts.push({ message: 'Bed-and-ISA: you hold £' + Math.round(giaSleeve.value).toLocaleString() + ' in a taxable account. Move £' + Math.round(move).toLocaleString()
            + ' of it into your ISA before 5 April (this year\'s unused allowance) — CGT on the way about £' + Math.round(probe.cgt).toLocaleString()
            + (probe.cgt === 0 ? ' (nil: within the exemption, or gilts)' : '') + '. Then enter the new balances here.', severity: 'info', type: 'bed-and-isa' });
        }
      }

      // Calculate YTD tax paid (based on actual annual tax, distributed evenly)
      const taxPaidYTD = monthlyTax * monthsPassedIncludingThis;

      // Projected annual tax is now based on actual income profile
      const taxProjectedAnnual = annualTax;

      // Calculate tax saved vs inefficient scenario
      // Same basis as the actual: the months actually drawn this tax year (a September start is a
      // 7-month year), plus pre-start income and other taxable income, less what pre-start income
      // owes on its own. Comparing a full-year inefficient figure with a partial-year actual
      // roughly doubled the "saving" in a mid-year first year (persona test B32).
      // The SIPP part of the target only — the target already includes other income and the State Pension,
      // which are added on their own line below (6.4.2: they were counted twice, inventing a "saving").
      // 6.11.2: "saved" means: the money actually delivered this tax year, had ALL of it been taxable SIPP
      // income. Only tax-free money can save tax (an ISA draw, the GIA's net, the UFPLS slice); a smaller
      // SIPP draw for any other reason (protection, a month before the plan's year 0, a month already paid) is not a saving —
      // comparing with the TARGET drawn from the SIPP reported one whenever the draw fell short of it.
      const taxFreeThisMonth = (isa || 0) + (giaNet || 0);
      const taxFreeYTD = thisTaxYearHistory.reduce((s, h) => s + (h.isa || 0) + (h.giaNet != null ? h.giaNet : (h.giaDraw || 0)), 0);
      const inefficientTaxable = totalAnnualSipp + taxFreeYTD + taxFreeThisMonth * (1 + monthsRemaining) + OTHER * fixedShare + spInDraws + preStartIncome;
      const inefficientAnnualTax = calculateTax(inefficientTaxable, PA, BRL, HRL) - priorTax;
      const taxSavedMonthly = Math.max(0, (inefficientAnnualTax - (annualTax - priorTax)) / deliverMonths);

      // Calculate cumulative ISA used including this month
      const cumulativeIsaSavingsUsed = isaSavingsUsedSoFar + isaSavingsUsedThisMonth;

      // Return object matching renderDecisionPanel expectations
      return {
        // Context
        date: dateStr,
        taxYear,
        yearNumber: yearNum,
        // The pension cannot be touched this month (7.4.1): emitted only then, so every other month is as it was.
        ...(closedMonth ? { pensionClosed: { accessAge: deps.pensionAccessAge, opensTaxYear: deps.pensionOpensTaxYear, ...(deps.pensionOpensOn ? { opensOn: deps.pensionOpensOn } : {}), shortMonthly: closedShort } } : {}),
        remainingMonths: effectiveRemainingMonths,

        // Fund values
        equity,
        bond,
        cash,
        isa: 0, // Legacy field - ISA balance input not used
        // the ISA balance as typed this month (7.12.0), for the record; absent when the box was blank
        ...(deps.isaTyped != null && Number.isFinite(+deps.isaTyped) ? { isaBalanceTyped: +deps.isaTyped } : {}),

        // Glidepath minimums (match expected field names)
        adjEquityMin: adjEquity,
        adjBondMin: adjBond,
        adjCashTarget: adjCash,

        // Tax thresholds
        pa: PA,
        brl: BRL,

        // Income sources (monthly)
        other: OTHER / 12,
        statePension: STATE_M,

        // Recommended draws
        sippDraw: sipp,
        stdSipp: stdSippForHistory, // Standard SIPP before protection, for tax boost tracking
        isaDraw: isa,
        totalMonthlyNet: monthlyNet,
        monthlyTax,   // the engine's per-month tax (partial-year aware) — decisionToHistory prefers this
        taxFree: sipp * taxFreeF,          // UFPLS tax-free slice this month (0 for drawdown)
        accessMethod: ufpls ? 'ufpls' : 'drawdown',
        lsaRemaining: ufpls ? Math.max(0, LSA - lifetimeTaxFreeUsed) : null,
        pclsSuggestion,                    // switch-year advice: take this much tax-free into the ISA (£0 = n/a)
        recycleGross,                      // band-fill: extra monthly SIPP gross included in sippDraw (£0 = off/none)
        recycleNet,                        // band-fill: net of that to contribute to the ISA this month
        belowTrack,                        // Buckets in order: this month the whole SIPP sat below the whole track (drives its cut streak)
        belowGlide: vsGlide.below,         // Pots & Valves: this month the growth pots (shares + bonds + diversifiers) added up to less than their glidepaths — the month counts towards protection
        consecutiveBelowGlide: vsGlide.below ? consecBelowGlide + 1 : 0,   // the unbroken run of such months, this one included (protection starts when it reaches consecutiveLimit)
        // Taxable sleeve (GIA) — emitted ONLY when in use, so plans without one are byte-identical.
        ...(giaBalance > 0 || windfallAdvice.length ? {
          giaBalance,                      // what the taxable account held at the start of the month
          giaBasis: giaBasisStart,         // ...and what that cost
          giaDraw,                         // sold from it this month (gross)
          giaCgt,                          // CGT on that sale (nil on gilts / within the exemption)
          giaNet,                          // what reaches the pocket from it (included in totalMonthlyNet)
          giaGainUsed,                     // CGT exemption consumed this month
          cgtExemptionUsed: cgtUsedAfter,  // ...and in total this tax year
          giaBalanceAfter: giaSleeve.value,
          giaBasisAfter: giaSleeve.basis,  // carried to next month's entry (persisted in history)
          giaIncomeTaxAnnual: incomeTaxOnSleeve(giaSleeve, topUpBand),   // dividend/interest tax the account suffers a year (paid from it)
          windfallAdvice,
          bedAndIsaSuggestion
        } : {}),

        // Year-level tax efficiency
        isTaxEfficientYear,
        yearlyIsaSavingsAllocation,
        cumulativeIsaSavingsUsed,
        isaSavingsUsedThisMonth,

        // Tax tracking
        taxPaidYTD,
        taxProjectedAnnual,
        taxSavedMonthly,
        taxSavedYTD: taxSavedMonthly * monthsPassedIncludingThis,
        taxSavedProjectedAnnual: taxSavedMonthly * 12,

        // Status flags
        taxEfficient: isTaxEfficientYear && !protectionInducedTaxEfficiency,
        inProtection,
        protectionReason: inProtection ? reason : null,
        consecutiveCashDraws: consec,
        protectionInducedTaxEfficiency,

        // Tax boost
        boostAmount: boostAmount > 50 ? boostAmount : 0,
        boostEligible: boostAmount > 50,

        // Withdrawal source
        source,
        drawFromEquity: dEquity,
        drawFromBond: dBond,
        drawFromCash: dCash,
        // Diversifier fields emitted ONLY when the sleeve is in use, so 3-bucket (golden) output
        // is byte-identical.
        ...(diversifier > 0 ? { drawFromDiversifier: dDiversifier, diversifier, diversifierTarget: sleeveTargetNow } : {}),

        // Rebalancing
        rebalanceNeeded: rebal !== '',
        rebalanceActions: rebal ? [rebal] : [],

        // Alerts
        alerts,

        // Calculation details for debug
        calculationDetails: {
          mode: note,
          reason: reason === note ? reason : `${reason} | ${note}`,
          totalGrowth,
          minGrowth,
          consec,
          growthPots: vsGlide.growth,      // shares + bonds + diversifiers: what protection compares…
          growthGlide: vsGlide.glide,      // …with the sum of their glidepaths
          consecBelowGlide,                // recorded months in a row below, before this one
          stdSipp: sipp, // Current SIPP draw
          // Input values for debugging
          inputs: {
            baseSalary: settings.baseSalary,
            confirmedSalary,
            targetGross: target,
            cumInf,
            yearNum,
            taxYear,
            OTHER,
            STATE,
            PA,
            BRL,
            isTaxEfficientYear,
            yearlyIsaSavingsAllocation,
            grossIncomeToDate
          },
          taxInfo: {
            annualTaxable: annualTaxable,
            headroomToBRL: BRL - annualTaxable,
            annualTax,
            monthlyNet: monthlyNet
          }
        }
      };
    }

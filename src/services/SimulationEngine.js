/**
 * Simulation Engine
 * Monte Carlo and historical simulation for pension stress testing
 *
 * Matches PWA logic for accurate simulation results
 */

import { EQUITY_RETURNS, INFLATION, ISA_DEFAULTS } from '../constants.js';
import { seededRng, gaussianRandom } from '../utils/MathUtils.js';
import { newSleeve, addToSleeve, growSleeve, chargeSleeve, withdrawFromSleeve, incomeTaxOnSleeve, bedAndIsa, payTaxFromSleeve, topUpFromSleeve, routeWindfall, sippRoomFor, GIA_DEFAULTS } from './TaxableSleeve.js';
import { monthlyCostFactor } from './Charges.js';
import { calculateGlidepath, glideShareForYear } from './GlidepathService.js';
import { calculateTax, grossToNet } from './TaxCalculator.js';
import { cappedInflation } from './InflationModel.js';
import { planDrawdown } from './DrawdownStrategy.js';
import { applyIsaGrowthMonthly } from './IsaDrawdown.js';
import { isaGrowthWeights, glidedIsaWeights, investedIsaFactor } from './IsaGrowth.js';
import { assessProtection, growthVsGlide, diversifierGlidepath, isBelow, PROTECTION_DEFAULTS, protectionMultForStreak } from './ProtectionStrategy.js';
import { planTaxBoost, BOOST_DEFAULTS, planBandFillRecycle, RECYCLE_DEFAULTS } from './TaxBoostStrategy.js';
import { planSourcing, planSourcingOrdered } from './WithdrawalSourcing.js';
import { bondBucketReturn, diversifierBucketReturn, updateTrendMomentum, trendSignalFromMomentum } from './SubAssetReturns.js';
import { spendingSmileFactor } from './SpendingModel.js';

// Cash / money-market real return spread. Short-term rates LAG inflation (they reset off roughly
// last year's inflation), so in an inflation spike the realised real return (rate − this-year
// inflation) goes sharply negative — the 1970s cash-erosion dynamic — while cash gains in
// disinflation. The long-run average real return ≈ this spread. −1% matches the FCA's prescribed
// cash projection rate (the only asset class the regulator projects as a real-terms loss), the
// deliberately-conservative choice. Replaces the old +1.2% guaranteed real return, under which
// cash could never lose to inflation and an all-cash pot looked unrealistically safe.
export const CASH_REAL_SPREAD = -0.01;

// Monte-Carlo block length (years). Each MC path is stitched from random CONSECUTIVE runs of this
// many historical years, so regimes (e.g. a sustained 1970s inflation stretch) stay intact instead
// of being averaged away by independent single-year resampling. ~5y balances regime realism
// against path variety (cf. Portfolio Visualizer's block bootstrap).
export const MC_BLOCK_YEARS = 5;

/**
 * Nominal annual cash return: roughly last year's inflation plus the (negative) real spread,
 * floored at 0% (retail deposit rates don't go negative). Depends on the inflation PATH, so cash
 * carries genuine inflation/sequence risk instead of a fixed positive real return.
 * @param {number} prevInflation - previous year's inflation (the rate cash reprices off)
 * @returns {number} nominal annual cash return
 */
function cashNominalReturn(prevInflation) {
  return Math.max(0, prevInflation + CASH_REAL_SPREAD);
}

/**
 * Runs a single simulation with given returns
 * @param {object} config - Simulation configuration
 * @param {object} returns - Yearly returns { equity: {}, inflation: {} }
 * @param {number} seed - Random seed
 * @returns {object} Simulation result
 */
export function simulate(config, returns, seed = 0) {
  const rng = seededRng(seed);
  // Fund and platform charges (6.19.0, services/Charges.js): the plan's percent a year, as a monthly factor taken off
  // every charged pot straight after the month's growth. A config without `chargesPct` (a plan locked before charges,
  // every golden and pin) gets exactly 1 and the charge block below is skipped — the run it always was. A row of "Try the bad
  // years" (7.9.0) may add `returnDragPct`, taken off the same pots the same way (Charges.monthlyCostFactor: without it, the
  // charge's factor exactly).
  const chargeM = monthlyCostFactor(config);
  // How the ISA grows (6.22.0, services/IsaGrowth.js): 'cash' — by the month's cash factor, the pension's own; 'invested'
  // — by the pension's three factors weighted by its mix (worked out once here). A config without the choice (a plan
  // locked before it, every golden and pin) grows the ISA at the fixed `isaReturn` below — the run it always was. The
  // tagged ISA funds (config.isaMix) still win.
  const isaGrowthKind = config.isaMix ? null : (config.isaGrowth === 'cash' || config.isaGrowth === 'invested' ? config.isaGrowth : null);
  const isaW = isaGrowthKind === 'invested' ? isaGrowthWeights(config) : null;

  // Initialize fund values
  let equity = config.equityStart;
  let bond = config.bondStart;
  let cash = config.cashStart;
  // A HOLDING OF THE PERSON'S OWN inside the shares pot (the test as held: strategies/AsHeld.js heldPotsPlan, services/
  // OwnHolding.js): each holding's share of the pot, moved only by the month's growth — each by its own yearly return
  // (returns.own[j][year], nominal; none given: it keeps its real value) — so every draw, transfer, rebalance and charge takes it in
  // proportion with the shares beside it, and money paid into the pot is shares. No random draw is read for it. Absent (every
  // plan, every golden): null, and nothing below reads it.
  const ownCfg = Array.isArray(config.own) && config.own.length && config.equityStart > 0 ? config.own : null;
  let ownW = ownCfg ? ownCfg.map((h) => Math.min(1, Math.max(0, +h.amount || 0) / config.equityStart)) : null;
  const ownReturnOf = (j, year, inf) => { const r = returns.own && returns.own[j] ? returns.own[j][year] : undefined; return Number.isFinite(r) ? r : inf; };

  // HODL (Break Glass) - emergency reserve
  let hodl = config.hodlEnabled ? (config.hodlStart !== undefined ? config.hodlStart : config.hodlValue) : 0;
  let hodlUsed = 0;

  // Diversifiers pot (gold + trend/macro) — the 4th bucket, held flat and tapped as a crisis
  // reserve. 0 unless the run opts in via config.diversifierStart, so every legacy/golden run
  // keeps a byte-identical instruction + RNG stream. `trendMom` carries trend's path-memory.
  let diversifier = config.diversifierStart || 0;
  let divUsed = 0;
  let trendMom = 0;
  let trendSignal = 0;

  // ISA pot (tax-free top-up; grows at the money-market rate, depletes as drawn)
  let isa = config.isaBalance || 0;
  // Taxable sleeve (GIA). A windfall cannot legally be put in a pension or ISA at any useful
  // speed — £20k/yr ISA, £3,600/yr SIPP without earnings — so the balance has to live here and
  // be taxed. See src/services/TaxableSleeve.js. Gilts held here are CGT-exempt.
  const gia = newSleeve(config.taxableStart || 0, config.taxableMix || null);
  let giaCgtUsedThisYear = 0, giaTaxReal = 0, giaDrawnReal = 0;
  // ISA subscriptions are capped at £20,000 a TAX YEAR across everything that feeds the ISA — a
  // windfall's ISA slice, a bed-and-ISA transfer and band-fill recycling all share the one
  // allowance. Tracked here so the three cannot each spend the whole allowance in the same year.
  let isaLumpsThisYear = 0, isaRecycledThisYear = 0, sippRoomUsedThisYear = 0;
  const isaHeld = config.isaDrawdownStrategy === 'hold';
  // The months the pension cannot be touched (7.4.1, services/PensionLock.js): its holder is under their minimum pension
  // age. In them nothing is taken from the pension's pots, which grow untouched; the month's whole need is paid from the
  // money outside it, the taxable account first and the ISA last (a held ISA too: it is all there is), exactly as a month
  // whose pots have run dry is rescued below; what that money cannot pay is income cut, counted as every other cut is
  // (cutYears, cutReal) — never a run out, since the pension is still there. Absent or 0 (every plan whose holder can
  // already draw, every golden and pin): the run it always was.
  const closedMonths = config.pensionLockedMonths > 0 ? Math.floor(config.pensionLockedMonths) : 0;
  // Year 0 for the months it has (7.12.0, PlanTiming.year0MonthsOf): a first plan year that starts in the month work stops
  // pays from that month to March. The months of year 0 before it take nothing from the pots or the ISA (the person is still
  // at work): no draw, no protection, no tax-boost, no pot moved, no tax counted. Absent or 12: the run it always was.
  // The pots are the pots' day's, in today's money, so those months give them no return and take no charge: each month they
  // move only with prices, by the twelfth of the rise counted at the start of year 1 (cumInf below), so at year 1 they are
  // worth, in today's money, what the months from the pots' day gave them (answers/shared/fastEngine.js does the same).
  const notYetMonths = config.year0Months > 0 && config.year0Months < 12 ? 12 - Math.round(config.year0Months) : 0;
  const notYetPriceM = notYetMonths > 0 ? Math.pow(1 + (returns.inflation[1] || 0.025), 1 / 12) : 1;
  // UFPLS lifetime Lump Sum Allowance headroom (nominal, frozen). Irrelevant (0) for drawdown.
  let lsaRemaining = config.accessMethod === 'ufpls' ? 268275 : 0;
  // Phased access: PCLS-at-switch. UFPLS never crystallises the untouched pot, so at the end of
  // the UFPLS phase 25% of whatever remains can still be taken tax-free (capped by the remaining
  // LSA) and moved into the ISA before the plan reverts to fully-taxable drawdown.
  let pclsTaken = 0;
  let pclsDone = false;
  let hodlUsedMonth = null;

  // ISA stats tracking (for the stress-page ISA analytics)
  const startIsa = config.isaBalance || 0;
  // "Used up" = the REAL (today's-money) balance falls below 5% of the starting balance (or £1k).
  // NOT exactly £0: money-market growth always leaves a nominal sliver, so an exactly-£0 test would
  // never fire and wrongly report "lasts the full term" even as the ISA's real value drains away.
  const isaUsedUpFloor = Math.max(1000, startIsa * 0.05);
  let isaDepletedMonth = null;         // first month the ISA is used up (null = never / not funded)
  let higherRateMonths = 0;            // months of inefficient drawdown (SIPP forced above BRL)
  let totalTaxReal = 0;                // lifetime income tax paid, in today's money
  // Per-year series in TODAY'S money (deflated by cumulative inflation). isaByYear is null after a
  // run fails (no data — never zero-fill dead runs, the old artifact). potByYear carries £0 after a
  // failure because a busted plan genuinely has nothing left — used for the honest outcome fan chart.
  const isaByYear = new Array(config.years + 1).fill(null);
  const potByYear = new Array(config.years + 1).fill(null);

  // State tracking
  let protMonths = 0;
  // Income actually CUT (6.12.0): protection trims the SIPP draw and the tax boost catches it up later in the
  // tax year; only what is never caught up by the year's end is income the future did without. Being "in
  // protection" is a state the glidepath criterion puts most futures into at some point — not a cut.
  let cutYears = 0, cutReal = 0, lastYearStdAnnual = 0;
  let maxConsec = 0;
  let curStreak = 0;
  let consecBelowGlide = 0; // Pots & Valves: consecutive months BEFORE this one in which the growth pots (shares + bonds + diversifiers) sat below the sum of their glidepaths
  let consecBelowTrack = 0; // Buckets in order: trailing consecutive months the WHOLE SIPP sat below the whole glidepath track
  let prot = false;  // Protection mode flag
  let failed = false;
  let failMonth = null;

  // Tax boost tracking: shortfall + SIPP drawn within current tax year
  let taxYearShortfall = 0;
  // (7.39.0) what the money outside the pension could not pay in a closed month of the tax year: cut, counted at the year's end
  // with the rest, and never caught up from the pension in the year's open months (a pension opens partway through a tax year)
  let closedYearShortfall = 0;
  let annualSippSoFar = 0;
  let lastTaxYearStart = -1;

  // History for analysis
  const hist = [];

  // Optional per-month trace (opt-in via config.trace) for the cross-validation harness:
  // records the exact start-of-month state and standard draws so the same trajectory can be
  // replayed through the Decision engine and compared. Off by default → no behaviour change.
  const trace = config.trace ? [] : null;

  // Inflation tracking
  const yearlyInf = [];
  let cumInf = 1;

  // Record initial state
  hist.push({
    year: 0,
    month: 0,
    equity,
    bond,
    cash,
    hodl,
    total: equity + bond + cash + gia.value,
    draw: 0,
    source: 'None',
    inProtection: false,
    equityMin: config.equityMin,
    bondMin: config.bondMin,
    cashMax: config.cashTarget
  });

  // Run simulation month by month
  for (let month = 0; month < config.years * 12; month++) {
    const year = Math.floor(month / 12);
    const monthInYear = month % 12;
    const closed = month < closedMonths;   // the pension cannot be touched this month (above)
    const notYet = month < notYetMonths;   // year 0 before the month the plan starts paying (above)

    // Tax year is aligned with the simulation year (annual cycle == tax year), so the shortfall
    // reset, target-inflation and boost remaining-months all share ONE boundary — matching the
    // Decision engine (which uses the 6-April tax year for all three). Previously the shortfall
    // reset used monthInYear>=3, a latent 3-month offset from the year-based target inflation.
    const taxYearStart = year;

    // Reset shortfall + annual SIPP accumulator at start of new tax year
    if (taxYearStart !== lastTaxYearStart) {
      const yearShort = taxYearShortfall + closedYearShortfall;
      if (yearShort > 1e-6 && lastYearStdAnnual > 0) {
        cutReal += yearShort / cumInf;
        if (yearShort > 0.01 * lastYearStdAnnual) cutYears++;   // more than 1% of the year's planned draw went unpaid
      }
      taxYearShortfall = 0;
      closedYearShortfall = 0;
      annualSippSoFar = 0;
      lastTaxYearStart = taxYearStart;
    }

    // Track yearly inflation for Other calc (matches PWA timing)
    if (month > 0 && month % 12 === 0) {
      const infForYear = returns.inflation[year] || 0.025;
      yearlyInf.push(infForYear);
      cumInf *= (1 + infForYear);
    }
    if (year === 0 && month === 0) {
      // Reset yearlyInf at simulation start
    }

    // Rising-equity glidepath ("bond tent") target equity share for this year, or null when off.
    // The share RISES over retirement — least equity early (the vulnerable "red zone" when the pot
    // is largest), more later once sequence risk has passed (Pfau & Kitces 2014).
    const glideShare = glideShareForYear(config.equityGlide, year, config.duration);

    // When the glidepath is on it OWNS the equity/bond split: rebalance the growth pots to the
    // target share once a year. So only the TOTAL of the entered equity + bond minimums matters;
    // the glide, not the entered split, decides how it's divided. Cash is left alone.
    if (glideShare != null && monthInYear === 0) {
      const growth = equity + bond;
      if (growth > 0) { equity = growth * glideShare; bond = growth * (1 - glideShare); }
      if (ownW && !(equity > 0)) ownW = ownW.map(() => 0);
    }

    // Diversifiers: refresh trend's LAGGED position once a year. Fold LAST year's equity return
    // into the momentum state, then derive this year's position from it — so trend is short after
    // a sustained fall (profits if it continues, whipsawed if it reverses). Only runs when the
    // pot is funded, so the legacy RNG/instruction stream is untouched.
    if (diversifier > 0 && monthInYear === 0) {
      if (year > 0) trendMom = updateTrendMomentum(trendMom, returns.equity[year - 1] || 0);
      trendSignal = trendSignalFromMomentum(trendMom);
    }

    // Get this year's returns
    const eqReturn = returns.equity[year] || 0;
    const inf = returns.inflation[year] || 0.025;
    // Previous year's inflation for bond model (matches PWA)
    const prevInf = year > 0 ? (returns.inflation[year - 1] || 0.025) : inf;

    // Glidepath depletion floors. With the rising-equity glidepath on, split the TOTAL growth floor
    // by the same glide share, so the floors track the glided allocation instead of the entered
    // equity/bond split (which the glide overrides) — keeping protection and draws consistent.
    let eqMin = calculateGlidepath(config.equityMin, year, config.duration, cumInf, true);
    let bdMin = calculateGlidepath(config.bondMin, year, config.duration, cumInf, true);
    if (glideShare != null) {
      const growthMin = eqMin + bdMin;
      eqMin = growthMin * glideShare;
      bdMin = growthMin * (1 - glideShare);
    }
    const csTarget = calculateGlidepath(config.cashTarget, year, config.duration, cumInf, false);
    // The diversifiers sleeve's glidepath: its starting value inflated and run down exactly as the
    // shares and bonds floors above (the bond tent only re-divides those two, so it leaves this alone).
    const dvGlide = diversifierGlidepath(config.diversifierStart, year, config.duration, cumInf);

    // Assess protection for THIS month on the start-of-month pot values (before this month's
    // returns) — the same inputs and rule the Decision engine uses (shared ProtectionStrategy).
    // Our rule: a month counts when the growth pots — shares + bonds + diversifiers — add
    // up to less than the sum of their glidepaths; protection starts in the month that completes
    // consecutiveLimit such months in a row. Which pot paid the income plays no part. Compared in
    // whole pennies (sourcing leaves pots exactly on their floors, so equality is routine).
    const vsGlide = growthVsGlide({
      equity, bond, diversifier,
      equityGlide: eqMin, bondGlide: bdMin, diversifierGlide: dvGlide
    });
    const minGrowth = eqMin + bdMin;   // shares + bonds floors only: the tax-boost surplus test below
    const wasInProtection = prot;
    // Buckets in order spends cash first BY DESIGN, so the per-pot floors carry no distress signal
    // (cash below target is the plan working). Its health is the whole SIPP against the whole
    // track — all three inflated, depleting minimums — and the persistence test counts months
    // below that track. Same buffer on exit.
    // The pot starts ON the track, so a dead band of one recovery buffer is applied on the way in as
    // well as on the way out (enter below track − buffer, exit above track): no cut in a benign market.
    const ordered = config.sourcingMode === 'ordered';
    const buffer = config.recoveryBuffer ?? PROTECTION_DEFAULTS.RECOVERY_BUFFER;
    const trackLine = eqMin + bdMin + csTarget - buffer;
    if (ordered) consecBelowTrack = isBelow(equity + bond + cash, trackLine) ? consecBelowTrack + 1 : 0;
    // A closed month (7.4.1) is never in protection: its need is paid from the money outside the pension, which a slump in the
    // pension's pots does not touch, so no protection month is counted and no streak carries into the month the pension opens.
    prot = config.disableProtection || closed || notYet ? false : assessProtection({
      totalGrowth: ordered ? equity + bond + cash : vsGlide.growth,
      minGrowth: ordered ? trackLine : vsGlide.glide,
      consecBelowGlide: ordered ? Math.max(0, consecBelowTrack - 1) : consecBelowGlide,
      wasInProtection,
      consecutiveLimit: config.consecutiveLimit,
      recoveryBuffer: config.recoveryBuffer ?? PROTECTION_DEFAULTS.RECOVERY_BUFFER
    });
    // The run carried into next month: this month joins it when below, and breaks it when not.
    const belowGlideRunBefore = consecBelowGlide;
    consecBelowGlide = vsGlide.below ? consecBelowGlide + 1 : 0;
    if (prot) { protMonths++; curStreak++; }
    else { maxConsec = Math.max(maxConsec, curStreak); curStreak = 0; }

    // A new tax year: the ISA allowance, the SIPP contribution room and the CGT exemption reset.
    if (monthInYear === 0) { isaLumpsThisYear = 0; isaRecycledThisYear = 0; sippRoomUsedThisYear = 0; giaCgtUsedThisYear = 0; }

    // Windfalls ({year, amount, toIsa?, wrapper?, indexation?}): money arriving at the start of a
    // plan year — an inheritance, a downsizing, or (survivor stress) the deceased partner's pots.
    // Amounts are TODAY'S money unless indexation is 'level' (nominal as entered; the survivor
    // check pre-converts). Where it lands depends on what it IS (routeWindfall): an inherited
    // pension stays in the SIPP pots, an inherited ISA passes by APS, and CASH is limited to this
    // year's remaining ISA allowance and SIPP room — the rest goes to the taxable sleeve, whatever
    // the user ticked. Fires once per run per entry (config is shared across MC runs; never mutated).
    if (Array.isArray(config.windfalls) && monthInYear === 0) {
      for (const w of config.windfalls) {
        if (w.year === year && w.amount > 0) {
          const amount = w.indexation === 'level' ? w.amount : w.amount * cumInf;
          // ISA on 'hold': nothing NEW is moved into it by the plan — a cash lump's £20k slice
          // stays taxable where the plan can spend it. (An inherited ISA still joins it: it IS ISA
          // money already — routeWindfall ignores the allowance for wrapper 'isa'.)
          const split = routeWindfall({ ...w, amount }, {
            isaAllowanceLeft: isaHeld ? 0 : GIA_DEFAULTS.ISA_ALLOWANCE - isaLumpsThisYear - isaRecycledThisYear,
            sippRoomLeft: sippRoomFor({ relevantEarnings: config.relevantEarnings || 0 }) - sippRoomUsedThisYear,
            relevantEarnings: config.relevantEarnings || 0
          });
          isaLumpsThisYear += split.usesIsaAllowance; sippRoomUsedThisYear += split.usesSippRoom;
          isa += split.toIsa;
          if (split.toSipp > 0) {
            const tot = equity + bond + cash;
            const eqBefore = equity;
            if (tot <= 0) cash += split.toSipp;
            else { equity += split.toSipp * (equity / tot); bond += split.toSipp * (bond / tot); cash += split.toSipp * (cash / tot); }
            if (ownW && equity > 0) ownW = ownW.map((w) => w * eqBefore / equity);   // what is paid in is shares
          }
          addToSleeve(gia, split.toGia, w.mix || null);   // held as the lump says, else like the existing account
        }
      }
    }


    // Phased-access switch event: in the first month after the UFPLS phase ends, optionally take
    // 25% of the remaining (still-uncrystallised) SIPP as a tax-free lump sum into the ISA, capped
    // by the remaining LSA. Trimmed proportionally across the SIPP pots (HODL, a deliberately
    // ring-fenced emergency reserve, is left alone). Happens BEFORE this month's draw is computed.
    if (config.accessMethod === 'ufpls' && config.ufplsThenPcls && config.ufplsYears > 0
        && year >= config.ufplsYears && monthInYear === 0 && !pclsDone && !closed) {
      pclsDone = true;
      const sippTotal = equity + bond + cash + diversifier;
      const pcls = Math.max(0, Math.min(0.25 * sippTotal, lsaRemaining));
      if (pcls > 0 && sippTotal > 0) {
        const keep = 1 - pcls / sippTotal;
        equity *= keep; bond *= keep; cash *= keep; diversifier *= keep;
        isa += pcls;
        lsaRemaining -= pcls;
        pclsTaken = pcls;
      }
    }

    // Calculate required draw (SIPP + top-up to hit the target via band management). The top-up
    // pot is the ISA PLUS the taxable sleeve: the sleeve is spent first (the least tax-efficient
    // money, taxed on its income every year it sits there), the ISA last. An ISA held aside
    // (policy 'hold') stays untouched — a taxable sleeve never is.
    const topUpPot = isaHeld ? gia.value : isa + gia.value;
    const topUpStrategy = (isaHeld && gia.value > 0) ? 'minimiseEarlyTax' : null;
    const monthDrawPlan = calculateMonthlyDraw(
      config, year, cumInf, yearlyInf, topUpPot, lsaRemaining,
      Math.max(0, RECYCLE_DEFAULTS.ISA_ANNUAL_ALLOWANCE - isaLumpsThisYear), topUpStrategy);
    const { sippMonthly, isaMonthly, planInputs, taxAnnual, higherRate, taxFreeMonthly, recycleGrossMonthly, recycleNetMonthly } = notYet
      ? { ...monthDrawPlan, sippMonthly: 0, isaMonthly: 0, taxAnnual: 0, higherRate: false, taxFreeMonthly: 0, recycleGrossMonthly: 0, recycleNetMonthly: 0 }
      : monthDrawPlan;

    // ISA analytics: capture start-of-year ISA balance, accumulate projected income tax (in
    // today's money) and count inefficient-drawdown months (SIPP forced into the higher-rate band).
    if (monthInYear === 0) {
      isaByYear[year] = isa / cumInf;                       // today's money
      potByYear[year] = (equity + bond + cash + diversifier + gia.value) / cumInf;    // today's money (GIA included)
    }
    // A closed month draws nothing taxable from the pension: the tax is on the other income alone.
    if (!notYet) totalTaxReal += ((closed ? calculateTax(planInputs.fixed, planInputs.pa, planInputs.brl, planInputs.hrl) : taxAnnual) / 12) / cumInf;
    if (higherRate && !closed) higherRateMonths++;

    const draw = sippMonthly;
    const standardMonthDraw = draw;
    // A pension draw said in pounds (the test as held: config.pensionDraw, calculateMonthlyDraw) is taken whatever happens: the
    // way's cut rule does not cut it and nothing is caught up on top of it. Absent: false, and the month is as it always was.
    const fixedDraw = !!monthDrawPlan.fixedDraw;
    // G-K-aligned escalation: the first year of a protection episode cuts half as deep as the
    // configured multiplier; only persistent stress reaches the full cut (research: a single
    // 20% cut is double the published guardrail norm).
    // A closed month's need is paid from other savings (above), so protection, which spares the pension's pots, trims nothing.
    const protMult = prot && !closed && !fixedDraw ? protectionMultForStreak(Math.max(0, curStreak - 1), config.protectionMult, config.protectionEscalateMonths) : 1;
    let effectiveDraw = prot && !closed && !fixedDraw ? draw * protMult : draw;
    let monthDraw = effectiveDraw;
    // Band-fill recycle executes only OUTSIDE protection months (conserve during a downturn;
    // matches the Decision engine's advice gate). Extra gross leaves the SIPP pots with the
    // normal draw; the net lands in the ISA below; the tax difference is real tax paid.
    const recycleThisMonth = (!prot && !closed && recycleGrossMonthly > 0) ? recycleGrossMonthly : 0;
    const recycleNetThisMonth = recycleThisMonth > 0 ? recycleNetMonthly : 0;
    if (recycleThisMonth > 0) {
      monthDraw += recycleThisMonth;
      totalTaxReal += (recycleThisMonth - recycleNetThisMonth) / cumInf;
    }
    // Protection reduces ONLY the SIPP draw — that's what pulls on the growth/cash pots that
    // are under stress in a downturn. The ISA top-up is a stable money-market fund, so it is
    // drawn at its full non-protected value (matches the Decision engine). Unifies finding (B).
    // The month's top-up comes from the taxable sleeve first — net of CGT, grossed up so the
    // pocket still receives the full amount — and from the ISA only for what is left.
    let giaTopNet = 0;
    if (isaMonthly > 0 && gia.value > 0) {
      const t = topUpFromSleeve(gia, isaMonthly, config.giaTaxBand || 'basic', giaCgtUsedThisYear);
      giaCgtUsedThisYear = t.cgtUsed; giaTaxReal += t.cgt / cumInf; giaDrawnReal += t.taken / cumInf; giaTopNet = t.net;
    }
    const isaDrawThisMonth = isaHeld ? 0 : Math.max(0, isaMonthly - giaTopNet);

    // Record start-of-month state + the standard (pre-protection) draws for the replay harness.
    // equity/bond/cash/isa here are still start-of-month values (returns applied below).
    // `effectiveSipp` is finalised after the tax-boost block below (traceRow mutation).
    const traceRow = trace ? {
      month, year, monthInYear, cumInf,
      equityStart: equity, bondStart: bond, cashStart: cash, isaStart: isa,
      sippMonthly, isaMonthly,        // standard draws (before protection scaling)
      effectiveSipp: effectiveDraw,   // updated to include tax-boost after the boost block
      effectiveIsa: isaDrawThisMonth,
      giaNet: giaTopNet,              // net paid from the taxable sleeve this month (top-up; rescue added below)
      boostAmount: 0,
      inProtection: prot,
      diversifierStart: diversifier,  // start-of-month diversifiers sleeve
      diversifierGlide: dvGlide,      // the sleeve's glidepath this month (inflated, run down like shares and bonds)
      growthPots: vsGlide.growth, growthGlide: vsGlide.glide, belowGlide: vsGlide.below,   // the protection comparison, as judged this month (whole pennies)
      consecBelowGlideBefore: belowGlideRunBefore,   // the unbroken run of below-glide months before this one
      planInputs,                     // exact planDrawdown inputs used this month
      charge: 0,                      // fund and platform charges taken this month, every charged pot (set after the growth below)
      chargeIsa: 0,                   // the ISA's part of `charge`
      isaFactor: 1                    // the factor the ISA grew by this month, before the charge (1 when it was empty); set below
    } : null;
    if (traceRow) trace.push(traceRow);

    // Track protection shortfall for tax boost
    if (prot && !closed) {
      taxYearShortfall += (standardMonthDraw - monthDraw);
    }
    lastYearStdAnnual = standardMonthDraw * 12;

    // Apply monthly returns (compounded from annual). Clamp the annual return to > -100%
    // so an extreme synthetic bond return (r < -1) can't make (1+r)^(1/12) = NaN — which
    // would otherwise propagate to `final` and be miscounted as a successful full-term run.
    // BONDS-bucket return. When a run opts into sub-asset modelling (config.subAsset), the bond
    // bucket is driven by the labelled sub-classes + the derived gilt-yield path (SubAssetReturns);
    // otherwise the legacy blended model runs, unchanged. Gating on config.subAsset keeps the RNG
    // stream and every golden fixture byte-identical for legacy runs.
    const prevEqReturn = year > 0 ? (returns.equity[year - 1] || 0) : eqReturn;
    const annualBondReturn = config.subAsset
      ? bondBucketReturn({ inf, prevInf, eqReturn, prevEqReturn }, rng, config.subAsset.bondWeights)
      : calculateBondReturn(inf, eqReturn, prevInf, rng);
    const annualCashReturn = cashNominalReturn(prevInf);
    // A not-yet month (above): every pot moves by prices only. The month's random draws are taken all the same, so the
    // months after it see the future they always saw.
    const monthly = notYet ? () => notYetPriceM : (r) => Math.pow(1 + (Number.isFinite(r) ? Math.max(-0.99, r) : -0.99), 1 / 12);

    // The month's three pension factors, worked out once: the pots below, and an ISA "invested like my pension", read them.
    const fE = monthly(eqReturn);
    const fB = monthly(annualBondReturn);
    const fC = monthly(annualCashReturn);
    if (ownW) {
      // the shares pot as held: its shares by the month's share factor, each own holding by its own
      const e0 = equity;
      let ownNow = 0, grown = 0;
      const parts = ownW.map((w, j) => { const v = w * e0; ownNow += v; const g = v * monthly(ownReturnOf(j, year, inf)); grown += g; return g; });
      equity = Math.max(0, e0 - ownNow) * fE + grown;
      ownW = equity > 0 ? parts.map((g) => g / equity) : ownW.map(() => 0);
    } else equity *= fE;
    bond *= fB;
    cash *= fC;
    // The taxable sleeve grows at ITS OWN mix — a GIA gilt ladder and a GIA equity portfolio
    // behave completely differently, which is the whole reason this is modelled rather than
    // haircut. (Income tax and any bed-and-ISA transfer are applied annually, above.)
    if (gia.value > 0) {
      const gm = gia.mix;
      const giaAnnual = (gm.equity || 0) * eqReturn + (gm.bond || 0) * annualBondReturn
        + (gm.gilt || 0) * annualBondReturn + (gm.cash || 0) * annualCashReturn;
      growSleeve(gia, monthly(giaAnnual));
    }
    if (config.isaMix && isa > 0) {
      // Own-funds mode: the ISA is modelled at ITS tagged asset mix through the same driver
      // machinery as the taxable pots (equity path, sub-asset bonds, diversifiers, cash model).
      // Gated on config.isaMix so legacy runs keep the flat rate AND an untouched RNG stream.
      const m = config.isaMix;
      let isaAnnual = (m.shares || 0) * eqReturn + (m.cash || 0) * annualCashReturn;
      if (m.bonds) {
        isaAnnual += m.bonds * bondBucketReturn({ inf, prevInf, eqReturn, prevEqReturn }, rng, m.bondWeights);
      }
      if (m.diversifiers) {
        isaAnnual += m.diversifiers * diversifierBucketReturn({ inf, eqReturn }, rng, trendSignal, m.diversifierWeights);
      }
      const isaF = monthly(isaAnnual);
      isa *= isaF;
      if (traceRow) traceRow.isaFactor = isaF;
    } else if (isaGrowthKind === 'cash') {
      // "Mostly cash" (6.22.0): the very factor the pension's cash grew by this month — last year's rise in prices less 1%,
      // never below nothing. No random draw.
      if (isa > 0) {
        isa = isa * fC;
        if (traceRow) traceRow.isaFactor = fC;
      }
    } else if (isaGrowthKind === 'invested') {
      // "Invested like my pension" (6.22.0): the pension's three factors this month, weighted by its mix (the bond tent
      // re-splits shares and bonds as it does the pension's). No random draw: fB is the one the pension's bonds drew.
      if (isa > 0) {
        const isaF = notYet ? notYetPriceM : investedIsaFactor(glideShare != null ? glidedIsaWeights(isaW, glideShare) : isaW, fE, fB, fC);
        isa = isa * isaF;
        if (traceRow) traceRow.isaFactor = isaF;
      }
    } else {
      // No choice on the plan (a plan locked before 6.22.0, every golden and pin): the fixed rate, as always.
      const rate = config.isaReturn ?? ISA_DEFAULTS.RETURN;   // ?? not ||: an explicit 0% must mean 0% (caught by the conservation test)
      if (traceRow && isa > 0) traceRow.isaFactor = notYet ? notYetPriceM : Math.pow(1 + rate, 1 / 12);
      isa = notYet ? isa * notYetPriceM : applyIsaGrowthMonthly(isa, rate);
    }

    // HODL fund return (Ruffer-style absolute return)
    if (hodl > 0) {
      const ricaBase = 0.069; // 6.9% mean annual return
      const ricaVol = 0.06;   // 6% annual volatility
      const ricaRandom = (rng() - 0.5) * 2 * ricaVol;

      // Defensive boost when equities fall
      let defensiveBoost = 0;
      if (eqReturn < -0.10) {
        defensiveBoost = Math.min(0.15, Math.abs(eqReturn) * 0.4);
      } else if (eqReturn < -0.05) {
        defensiveBoost = Math.abs(eqReturn) * 0.2;
      }

      let hodlR = ricaBase + ricaRandom + defensiveBoost;
      hodlR = Math.max(-0.08, Math.min(0.18, hodlR));
      hodl *= monthly(hodlR);
    }

    // Diversifiers pot growth (gold + trend). Computed AFTER the HODL block so its RNG draws are
    // appended to the existing stream — guarded on diversifier > 0, so nothing fires for legacy runs.
    if (diversifier > 0) {
      const annualDivReturn = diversifierBucketReturn(
        { inf, eqReturn }, rng, trendSignal, config.subAsset && config.subAsset.diversifierWeights
      );
      diversifier *= monthly(annualDivReturn);
    }

    // FUND AND PLATFORM CHARGES (6.19.0): every pot held in funds or cash — shares, bonds, cash, the ISA, the
    // break-glass reserve, the diversifiers, and the taxable account except the gilts it holds directly — is multiplied
    // by the month's charge factor, straight after its growth. Each multiply is its own statement, in this order, so the
    // V7 replica (answers/shared/fastEngine.js) can do exactly the same arithmetic. No random draw happens here, so the
    // random stream is untouched. Skipped entirely at 0% (chargeM === 1): an uncharged run is unchanged to the bit.
    if (chargeM !== 1 && !notYet) {   // a not-yet month (above) is before the pots' day: nothing charged
      const e0 = equity, b0 = bond, c0 = cash, i0 = isa, h0 = hodl, d0 = diversifier, g0 = gia.value;
      equity *= chargeM;
      bond *= chargeM;
      cash *= chargeM;
      if (isa > 0) isa *= chargeM;
      if (hodl > 0) hodl *= chargeM;
      if (diversifier > 0) diversifier *= chargeM;
      if (g0 > 0) chargeSleeve(gia, chargeM);
      if (traceRow) {
        traceRow.chargeIsa = i0 - isa;
        traceRow.charge = (e0 - equity) + (b0 - bond) + (c0 - cash) + (i0 - isa) + (h0 - hodl) + (d0 - diversifier) + (g0 - gia.value);
      }
    }

    const totalGrowth = equity + bond;
    // (protection was assessed at the top of the month via the shared ProtectionStrategy)

    // TAX BOOST: catch up on protection shortfall via the shared TaxBoostStrategy (same module,
    // per-month cap and BRL headroom as the Decision engine). Months remaining in the tax year =
    // 12 - monthInYear (April..March under the year-aligned tax year).
    let boostAmount = 0;
    if (!prot && !closed && !notYet && !fixedDraw) {
      const monthsRemaining = 12 - monthInYear;
      const projectedAnnualTaxable = annualSippSoFar + standardMonthDraw * monthsRemaining + planInputs.fixed;
      boostAmount = planTaxBoost({
        shortfall: taxYearShortfall,
        standardMonthly: standardMonthDraw,
        remainingMonths: monthsRemaining,
        surplus: totalGrowth - minGrowth - BOOST_DEFAULTS.SURPLUS_BUFFER,
        brlHeadroom: planInputs.brl - projectedAnnualTaxable
      });
      if (boostAmount > 50) {
        monthDraw += boostAmount;
        taxYearShortfall -= boostAmount;
      }
    }
    // Accumulate this month's effective SIPP for the tax year (for next month's BRL headroom).
    if (!closed) annualSippSoFar += monthDraw;

    // Finalise the trace row's effective SIPP now that protection scaling + tax-boost are set.
    if (traceRow) {
      traceRow.effectiveSipp = monthDraw;
      traceRow.boostAmount = boostAmount > 50 ? boostAmount : 0;
    }

    // A non-finite draw means a broken config (e.g. missing tax bands) — fail loudly instead
    // of letting NaN silently poison every pot (or, worse, read as a masked 'failure').
    if (!Number.isFinite(monthDraw)) {
      failed = true;
      failMonth = month;
      break;
    }

    // ---- Which pot pays: the SHARED sourcing rules (WithdrawalSourcing) ----
    // Same module the Decision tool advises from — one engine, two surfaces.
    const sourcingInputs = {
      draw: monthDraw,
      equity, bond, cash,
      // The sleeve is ranked against its glidepath for the month (dvGlide: inflated and run down
      // like the two floors beside it) — the figure the protection test above uses. Until 6.16.0
      // it was ranked against its starting value, flat in pounds.
      diversifier, diversifierTarget: dvGlide,
      hodl,
      eqMin, bdMin, csTarget,
      inProtection: prot
    };
    // "Buckets in order": equities pay while at/above their absolute £ trajectory (the opening
    // equity pot inflated and depleted like the floors); else cash, then the defensive sleeve.
    if (traceRow) traceRow.diversifierTarget = sourcingInputs.diversifierTarget;   // what the sleeve was ranked against
    // A closed month takes nothing from the pension's pots: the whole draw is a shortfall the money outside it pays below.
    const sourcing = notYet
      ? { fromEquity: 0, fromBond: 0, fromCash: 0, fromDiversifier: 0, fromHodl: 0, shortfall: 0, replenish: 0, transfers: { equityToBond: 0, bondToCash: 0 }, source: 'Not yet', reason: 'before the plan starts' }
      : closed
      ? { fromEquity: 0, fromBond: 0, fromCash: 0, fromDiversifier: 0, fromHodl: 0, shortfall: monthDraw, replenish: 0, transfers: { equityToBond: 0, bondToCash: 0 }, source: 'Other savings', reason: 'pension closed' }
      : config.sourcingMode === 'ordered'
      ? planSourcingOrdered({ ...sourcingInputs, eqPath: calculateGlidepath(config.equityStart || 0, year, config.duration, cumInf, true), bdTarget: calculateGlidepath(config.bondStart || 0, year, config.duration, cumInf, true), band: config.bucketBand ?? 0.10 })
      : planSourcing(sourcingInputs);
    equity -= sourcing.fromEquity;
    bond -= sourcing.fromBond;
    cash -= sourcing.fromCash;
    if (sourcing.fromDiversifier > 0) { diversifier -= sourcing.fromDiversifier; divUsed += sourcing.fromDiversifier; }
    if (sourcing.fromHodl > 0) {
      hodl -= sourcing.fromHodl;
      hodlUsed += sourcing.fromHodl;
      if (hodlUsedMonth === null) hodlUsedMonth = month;
    }
    // The SIPP pots could not meet the draw. Before calling that failure, the ISA pays the
    // shortfall (tax-free, so it needs only the NET of what the SIPP would have delivered).
    // Previously the run was marked failed with money still in the ISA — a plan with £600k
    // of ISA 'ran out' the month its SIPP did. Only when the ISA is empty too has it failed.
    // GIA FIRST, ISA LAST: the taxable sleeve is the least tax-efficient money, so it funds any
    // shortfall before the ISA is touched. What reaches the pocket is net of CGT on the realised
    // gain (nil on gilts, which are CGT-exempt).
    // In a closed month the money outside the pension pays what the pension's draw would have left in the hand: its draw
    // on top of the other income, net of the tax it would have paid — worked out exactly, not by the year's average rate.
    const closedNetFactor = closed && sippMonthly > 0
      ? Math.max(0, grossToNet(planInputs.fixed + sippMonthly * 12, planInputs.pa, planInputs.brl, planInputs.hrl) - grossToNet(planInputs.fixed, planInputs.pa, planInputs.brl, planInputs.hrl)) / (sippMonthly * 12)
      : null;
    let giaRescue = 0;
    if (sourcing.shortfall > 1e-6 && gia.value > 0) {
      const grossYear0 = sippMonthly * 12;
      const netFactor0 = closedNetFactor != null ? closedNetFactor : grossYear0 > 0 && taxAnnual > 0 ? Math.max(0.55, 1 - taxAnnual / grossYear0) : 1;
      const netShort0 = sourcing.shortfall * netFactor0;
      const w = withdrawFromSleeve(gia, netShort0, config.giaTaxBand || 'basic', giaCgtUsedThisYear);
      giaCgtUsedThisYear = w.cgtUsed; giaTaxReal += w.cgt / cumInf; giaDrawnReal += w.taken / cumInf; giaRescue = w.net;
      sourcing.shortfall = Math.max(0, sourcing.shortfall - giaRescue / netFactor0);
      if (traceRow) { traceRow.giaRescue = giaRescue; traceRow.giaNet = (traceRow.giaNet || 0) + giaRescue; traceRow.effectiveSipp = Math.max(0, traceRow.effectiveSipp - giaRescue / netFactor0); }
    }

    let isaRescue = 0;
    if (sourcing.shortfall > 1e-6 && isa > 0) {
      const grossYear = sippMonthly * 12;
      const netFactor = closedNetFactor != null ? closedNetFactor : grossYear > 0 && taxAnnual > 0 ? Math.max(0.55, 1 - taxAnnual / grossYear) : 1;
      const netShort = sourcing.shortfall * netFactor;
      isaRescue = Math.min(isa, netShort);
      sourcing.shortfall = Math.max(0, sourcing.shortfall - isaRescue / netFactor);
      if (traceRow) { traceRow.isaRescue = isaRescue; traceRow.effectiveIsa = isaDrawThisMonth + isaRescue; traceRow.effectiveSipp = Math.max(0, traceRow.effectiveSipp - isaRescue / netFactor); }
    }
    if (sourcing.shortfall > 1e-6 && closed) {
      // The other savings could not pay a closed month: that income is cut (the year's cut, counted at its end), and the
      // pension pays nothing towards it, then or later in the year.
      closedYearShortfall += sourcing.shortfall;
    } else if (sourcing.shortfall > 1e-6) {
      failed = true;
      failMonth = month;
    }
    if (config.sourcingMode === 'ordered') {
      // Ordered buckets: the waterfall — equity surplus into bonds, bond surplus into cash.
      const tr = sourcing.transfers || { equityToBond: 0, bondToCash: 0 };
      const e2b = Math.min(tr.equityToBond || 0, equity); equity -= e2b; bond += e2b;
      const b2c = Math.min(tr.bondToCash || 0, bond); bond -= b2c; cash += b2c;
    } else if (sourcing.replenish > 0) {
      // Refill cash from growth surplus, proportionally from the overweight growth pots
      const eqS = Math.max(0, equity - eqMin), bdS = Math.max(0, bond - bdMin);
      const tot = eqS + bdS;
      if (tot > 0) {
        equity -= sourcing.replenish * eqS / tot;
        bond -= sourcing.replenish * bdS / tot;
        cash += sourcing.replenish;
      }
    }
    const source = sourcing.source;
    // A closed month paid nothing from the pension, whatever the rescues' sums leave in their last digits.
    if (closed && traceRow) traceRow.effectiveSipp = 0;

    // Deplete the ISA pot by this month's tax-free top-up (bounded by the balance).
    // When it empties, planDrawdown() draws more taxable SIPP next month, so the SIPP
    // pots bear the full load — a plan only survives on real, finite ISA, never phantom.
    isa = Math.max(0, isa - Math.min(isaDrawThisMonth + isaRescue, isa)) + recycleNetThisMonth;
    isaRecycledThisYear += recycleNetThisMonth;

    // Year-end housekeeping for the taxable sleeve: income tax on what it threw off this year
    // (paid out of the sleeve — a sale, so the cost basis falls with it), then bed-and-ISA
    // whatever ISA allowance is still unused this tax year. Year-END rather than year-start: the
    // tax is on income already earned, and the ISA move is not credited before it could happen.
    if (gia.value > 0 && monthInYear === 11) {
      giaTaxReal += payTaxFromSleeve(gia, incomeTaxOnSleeve(gia, config.giaTaxBand || 'basic')) / cumInf;
      const allowanceLeft = GIA_DEFAULTS.ISA_ALLOWANCE - isaLumpsThisYear - isaRecycledThisYear;
      // No bed-and-ISA into a HELD ISA: the plan would be moving spendable money into a pot it has
      // promised never to draw (it would then only ever come back out as a last-resort rescue),
      // drawing more SIPP above the basic-rate limit in its place. The toggle is ignored under 'hold'.
      if (config.bedAndIsa !== false && !isaHeld && allowanceLeft > 0 && gia.value > 0) {
        const r = bedAndIsa(gia, allowanceLeft, config.giaTaxBand || 'basic', giaCgtUsedThisYear);
        isa += r.moved; giaCgtUsedThisYear = r.cgtUsed; giaTaxReal += r.cgt / cumInf; isaLumpsThisYear += r.moved;
      }
    }
    if (lsaRemaining > 0 && !closed) lsaRemaining = Math.max(0, lsaRemaining - (taxFreeMonthly || 0));
    if (isaDepletedMonth === null && startIsa > 0 && isa / cumInf < isaUsedUpFloor) isaDepletedMonth = month;

    // Ensure no negative values
    equity = Math.max(0, equity);
    bond = Math.max(0, bond);
    cash = Math.max(0, cash);
    diversifier = Math.max(0, diversifier);
    if (ownW && !(equity > 0)) ownW = ownW.map(() => 0);

    // Record history (yearly snapshots)
    if (monthInYear === 0 || month === config.years * 12 - 1 || failed) {
      hist.push({
        year: year + (monthInYear / 12),
        month,
        equity,
        bond,
        cash,
        hodl,
        diversifier,
        total: equity + bond + cash + diversifier + gia.value,
        draw: closed ? 0 : monthDraw,
        boostAmount,
        source,
        inProtection: prot,
        equityMin: eqMin,
        bondMin: bdMin,
        cashMax: csTarget
      });
    }

    if (failed) break;
  }

  maxConsec = Math.max(maxConsec, curStreak);
  // End-of-plan values (today's money) for finished runs; £0 pot carried forward after a failure.
  if (!failed) {
    isaByYear[config.years] = isa / (cumInf || 1);
    potByYear[config.years] = (equity + bond + cash + diversifier + gia.value) / (cumInf || 1);
  } else {
    for (let y = Math.floor(failMonth / 12) + 1; y <= config.years; y++) potByYear[y] = 0;
  }

  // Per-run environment drivers, for failure-severity diagnosis (sequence risk vs inflation vs
  // weak overall markets) + cumulative inflation for real-terms (today's money) conversion.
  let infSum = 0, eqSum = 0, earlySum = 0, earlyN = 0, cumInfl = 1;
  for (let y = 0; y < config.years; y++) {
    const inflY = returns.inflation[y] ?? 0.025;
    infSum += inflY;
    cumInfl *= (1 + inflY);
    eqSum += (returns.equity[y] ?? 0);
    if (y < 5) { earlySum += (returns.equity[y] ?? 0); earlyN++; }
  }
  const lastShort = taxYearShortfall + closedYearShortfall;
  if (lastShort > 1e-6 && lastYearStdAnnual > 0) {   // the last tax year's uncaught shortfall
    cutReal += lastShort / cumInfl;
    if (lastShort > 0.01 * lastYearStdAnnual) cutYears++;
  }
  const finalNominal = equity + bond + cash + diversifier + gia.value;

  return {
    failed,
    duration: config.years,
    years: failed ? failMonth / 12 : config.years,
    failMonth,
    avgInflation: infSum / config.years,
    avgEquityReturn: eqSum / config.years,
    earlyEquityReturn: earlyN ? earlySum / earlyN : 0,
    cumInflation: cumInfl,
    finalReal: finalNominal / cumInfl,   // end pot in today's money
    final: finalNominal,
    finalEquity: equity,
    finalBond: bond,
    finalCash: cash,
    finalHodl: hodl,
    finalDiversifier: diversifier,
    divUsed,
    protMonths,
    cutYears,            // tax years in which more than 1% of the planned draw went unpaid (protection not caught up)
    cutReal,             // the income done without over the run, today's money
    maxConsec,
    hodlUsed,
    hodlUsedMonth,
    // ISA analytics
    startIsa,
    finalIsa: isa,
    pclsTaken,                                         // PCLS moved SIPP→ISA at the phase switch (0 if none)
    isaDepletedMonth,                                  // null if it survived the full plan
    isaLastedYears: isaDepletedMonth === null ? config.years : isaDepletedMonth / 12,
    higherRateYears: higherRateMonths / 12,            // years of inefficient (40%-band) drawdown
    totalTaxReal: totalTaxReal + giaTaxReal,           // lifetime tax (income tax + the sleeve's dividend/CGT), today's money
    // Taxable sleeve (GIA) analytics: what it ended with, what it cost in tax and what was drawn.
    finalGia: gia.value,
    giaTaxReal,
    giaDrawnReal,
    isaByYear,
    potByYear,                                         // pot value by year, today's money (£0 after fail)
    hist,
    trace,
    seed
  };
}

/**
 * Calculates bond return using multi-asset model
 * Matches PWA logic with randomized reaction quality
 */
function calculateBondReturn(inf, eqReturn, prevInf, rng) {
  // Base allocation (normal times)
  let linkerWeight = 0.15;    // Index-linked gilts
  let nomBondWeight = 0.30;   // Nominal bonds
  let propertyWeight = 0.20;  // Property
  let commodityWeight = 0.10; // Commodities
  let cashWeight = 0.10;      // Cash
  let equityWeight = 0.15;    // Partial equity exposure

  // Regime detection - use lagged inflation (models delayed recognition)
  const laggedInf = prevInf !== undefined ? prevInf : inf;
  const highInflation = laggedInf > 0.045;  // > 4.5%
  const veryHighInflation = laggedInf > 0.07; // > 7%

  if (highInflation) {
    // Shift towards inflation protection - but not perfectly
    // 30% chance they're slow to react or get it partially wrong
    const reactionQuality = rng() > 0.30 ? 1.0 : 0.5;

    if (veryHighInflation) {
      // Aggressive shift to linkers
      linkerWeight = 0.15 + (0.35 * reactionQuality);   // Up to 50%
      nomBondWeight = 0.30 - (0.20 * reactionQuality);  // Down to 10%
      equityWeight = 0.15 - (0.10 * reactionQuality);   // Down to 5%
      commodityWeight = 0.10 + (0.05 * reactionQuality); // Up slightly
    } else {
      // Moderate shift
      linkerWeight = 0.15 + (0.20 * reactionQuality);   // Up to 35%
      nomBondWeight = 0.30 - (0.10 * reactionQuality);  // Down to 20%
      equityWeight = 0.15 - (0.05 * reactionQuality);   // Down to 10%
    }
  }

  // 15% chance of mistimed reversion (shift back too early even if inflation still high)
  if (highInflation && rng() < 0.15) {
    linkerWeight = 0.20;
    nomBondWeight = 0.25;
    equityWeight = 0.12;
  }

  // Asset returns (matches PWA formulas)
  const linkerReturn = inf + 0.005 + gaussianRandom(0, 0.03, rng);  // Inflation + small real + low vol
  const nomBondReturn = 0.04 - (inf > 0.04 ? (inf - 0.04) * 0.5 : 0) + gaussianRandom(0, 0.05, rng);
  const propertyReturn = 0.03 + inf * 0.3 + gaussianRandom(0, 0.08, rng);  // Partial inflation hedge
  const commodityReturn = inf * 0.8 + gaussianRandom(0, 0.15, rng);  // Good inflation hedge, volatile
  const cashReturn = cashNominalReturn(prevInf); // lag model — cash reprices off last year's inflation
  const equityReturn = eqReturn * 0.5 + gaussianRandom(0, 0.02, rng);  // Dampened equity exposure

  // Weighted return
  const bondReturn = linkerWeight * linkerReturn +
         nomBondWeight * nomBondReturn +
         propertyWeight * propertyReturn +
         commodityWeight * commodityReturn +
         cashWeight * cashReturn +
         equityWeight * equityReturn;

  // Equity–bond correlation (regime-based). The model review flagged that bonds were sampled
  // INDEPENDENTLY of equities, overstating diversification. Impose a co-movement between the bond
  // return and this year's equity shock: bonds usually rally when equities crash (flight to
  // quality) but in an inflation shock BOTH fall together (2022) — the dangerous case for a
  // drawdown retiree. Mean-preserving (E[equity shock] = 0); scale ≈ bond vol so the imposed
  // correlation ≈ rho. See docs/model-review-feb-2026.md.
  const rho = equityBondRho(inf, eqReturn);
  const eqZ = (eqReturn - 0.10) / 0.17;                 // standardised equity shock (mean 10%, sd 17%)
  return bondReturn + rho * eqZ * 0.055;
}

/**
 * Regime-dependent equity–bond correlation. High inflation → both fall together (2022-style);
 * an equity crash in normal inflation → bonds rally (flight to quality); otherwise mild positive.
 */
function equityBondRho(inf, eqReturn) {
  if (inf > 0.045) return 0.4;        // high-inflation regime — joint down moves
  if (eqReturn < -0.15) return -0.3;  // equity crash, normal inflation — flight to quality
  return 0.1;                          // long-run mild positive
}

// Retirement spending profile. 'flat' (default, pessimistic) holds real spending level for life.
// 'declining' uses the shared spending smile (level years 0-4, ~1%/yr decline years 5-24, level after
// — see SpendingModel). Both engines consume the SAME curve so Stress and Decision agree. Opt-in, so
// the conservative flat profile stays the default.
export function extraWithdrawalFor(config, year, cumInf = 1) {
  let t = 0;
  for (const w of config.extraWithdrawals || []) {
    if (!(w.amount > 0) || w.year == null) continue;
    const runs = Math.max(1, w.years || 1);
    if (year >= w.year && year < w.year + runs) t += (w.indexation === 'level') ? w.amount : w.amount * cumInf;
  }
  return t;
}

function spendingFactor(config, year) {
  return spendingSmileFactor(year, config.spendingProfile || 'flat');
}

/**
 * Number of whole simulation years until State Pension starts (0 = already in payment).
 */
function yearsUntilStatePension(config, year) {
  if (config.spStartYear !== undefined) return Math.max(0, config.spStartYear - year);
  if (config.statePensionYear !== undefined) return Math.max(0, config.statePensionYear - year);
  return 0;
}

/**
 * The income that comes whatever the markets do, in plan year `year` (nominal pounds a year): other income, the State
 * Pension, a final-salary (defined-benefit) pension and any extra income floors. Lifted out of calculateMonthlyDraw
 * unchanged (it is what that draw counts as fixed income) so a run that has run out of money can still say what the person
 * lives on after that (incomeAnywayByMonth).
 */
export function fixedIncomeFor(config, year, cumInf, yearlyInf) {
  // Other income with CPI cap (4%)
  const other = cappedInflation(config.other, yearlyInf);

  // State pension - supports both legacy (year number) and new (date-based) formats
  let statePension = 0;

  if (config.spStartYear !== undefined) {
    // New format: spStartYear is the simulation year (0-indexed) when SP starts
    // spWeeklyAmount is the weekly amount in today's money
    if (year >= config.spStartYear && config.spWeeklyAmount > 0) {
      const spAnnual = config.spWeeklyAmount * 52;
      // First year might be partial
      if (year === config.spStartYear && config.spFirstYearRatio !== undefined) {
        statePension = spAnnual * config.spFirstYearRatio * cumInf;
      } else {
        statePension = spAnnual * cumInf;
      }
    }
  } else if (config.statePensionYear !== undefined) {
    // Legacy format: statePensionYear and statePension (annual)
    statePension = year >= config.statePensionYear
      ? (config.statePension || 0) * cumInf
      : 0;
  }

  // Defined-benefit pension floor: a guaranteed income stream from a chosen plan year.
  // Indexation mirrors real schemes: 'lpi5' (CPI capped at 5%, the common LPI promise — default),
  // 'cpi' (full CPI), or 'level' (no increases, so real value erodes with inflation).
  let dbPension = 0;
  if (config.dbAmount > 0 && year >= (config.dbStartYear || 0)) {
    const mode = config.dbIndexation || 'lpi5';
    if (mode === 'level') dbPension = config.dbAmount;
    else if (mode === 'cpi') dbPension = config.dbAmount * cumInf;
    else dbPension = cappedInflation(config.dbAmount, yearlyInf, 0.05); // lpi5
  }

  // Generalised extra income floors ({startYear, annual, indexation}) — same semantics as the
  // DB pension (which could fold into this list); used e.g. by the survivor stress to add a
  // deceased partner's DB at its survivor rate from the year of death.
  let extraIncome = 0;
  for (const inc of config.extraIncomes || []) {
    if (inc.annual > 0 && year >= (inc.startYear || 0) && (inc.endYear == null || year <= inc.endYear)) {
      const mode = inc.indexation || 'lpi5';
      if (mode === 'level') extraIncome += inc.annual;
      else if (mode === 'cpi') extraIncome += inc.annual * cumInf;
      else extraIncome += cappedInflation(inc.annual, yearlyInf, 0.05);
    }
  }

  return { other, statePension, dbPension, extraIncome, fixed: other + statePension + dbPension + extraIncome };
}

/**
 * The income that comes anyway, month by month, in today's money (a year's worth divided by twelve, deflated by the run's
 * own inflation): the same inflation walk as simulate() on the same returns, the same fixed income it counts each month.
 * It does not depend on the pots, so it is what a person lives on in the months after a run has run out of money.
 */
export function incomeAnywayByMonth(config, returns, months) {
  const yearlyInf = [];
  let cumInf = 1;
  const out = [];
  for (let month = 0; month < months; month++) {
    const year = Math.floor(month / 12);
    if (month > 0 && month % 12 === 0) {
      const inf = (returns && returns.inflation && returns.inflation[year]) || 0.025;
      yearlyInf.push(inf);
      cumInf *= (1 + inf);
    }
    out.push(fixedIncomeFor(config, year, cumInf, yearlyInf).fixed / 12 / cumInf);
  }
  return out;
}

/**
 * Monthly SIPP + ISA draw to deliver the target income via band management, given the
 * current ISA balance (see DrawdownStrategy.planDrawdown). Replaces the old draw-to-BRL
 * (which under-drew the target and ignored the ISA).
 * @returns {{sippMonthly:number, isaMonthly:number}}
 */
function calculateMonthlyDraw(config, year, cumInf, yearlyInf, isaBalance = 0, lsaRemaining = 0, isaAllowanceLeft = RECYCLE_DEFAULTS.ISA_ANNUAL_ALLOWANCE, topUpStrategy = null) {
  // Adjust tax thresholds
  const pa = config.taxMode === 'frozen' ? config.pa : config.pa * cumInf;
  const brl = config.taxMode === 'frozen' ? config.brl : config.brl * cumInf;
  const hrl = config.taxMode === 'frozen' ? config.hrl : (config.hrl || 125140) * cumInf;
  const pd = config.pensionDraw;
  if (pd && pd.annual > 0 && year < pd.years) return fixedPensionDraw(config, pd, year, cumInf, yearlyInf, pa, brl, hrl, lsaRemaining);

  // Target income
  // Per-year target schedule (today's money, from the Budget tool's dated lines + one-offs):
  // when present it replaces the flat baseSalary anchor for the year — temporary items end when
  // they end, lumpy costs land in their year. The spending profile still applies on top (it is
  // a separate, generic age-decline assumption the user opted into).
  const scheduledTarget = Array.isArray(config.targetSchedule) && config.targetSchedule[year] != null
    ? config.targetSchedule[year]
    : config.baseSalary;
  // Extra withdrawals ({year, amount, years?, indexation?}): a one-off or a run of years of extra
  // gross spending on top of the target — a car, a roof, a wedding. Today's money by default
  // (inflation-adjusted); 'level' = fixed nominal £. Drawn like any other income need (taxable).
  const target = scheduledTarget * cumInf * spendingFactor(config, year) + extraWithdrawalFor(config, year, cumInf);

  const { other, statePension, fixed } = fixedIncomeFor(config, year, cumInf, yearlyInf);
  const yearsUntilSp = yearsUntilStatePension(config, year);
  // UFPLS: a quarter of each withdrawal is tax-free until the lifetime Lump Sum Allowance is
  // used up (tracked by the caller in nominal £; the LSA is a frozen nominal figure).
  // Phased access: config.ufplsYears limits the UFPLS phase to the first N plan years; after
  // that the plan reverts to fully-taxable drawdown (blank/0 = UFPLS for the whole plan).
  const inUfplsPhase = !config.ufplsYears || year < config.ufplsYears;
  const taxFreeFraction = (config.accessMethod === 'ufpls' && inUfplsPhase && lsaRemaining > 0) ? 0.25 : 0;
  const plan = planDrawdown({
    targetGross: target,
    fixedIncome: fixed,
    pa, brl, hrl,
    isaBalance,   // the whole tax-free(ish) top-up pot: ISA + taxable sleeve (the caller splits the draw)
    strategy: topUpStrategy || config.isaDrawdownStrategy || ISA_DEFAULTS.DRAWDOWN_STRATEGY,
    yearsUntilSp,
    taxFreeFraction
  });

  // Band-fill-and-recycle (opt-in): with unused basic-rate headroom, draw extra SIPP gross and
  // route the net (after 20% tax) into the ISA. Only while fully taxable (taxFreeFraction 0 —
  // the UFPLS quarter already beats recycling) — the caller additionally skips it in protection
  // months. Spread over 12 months, net capped at the £20k/yr ISA allowance.
  let recycleGrossMonthly = 0, recycleNetMonthly = 0;
  if (config.bandFillRecycle && taxFreeFraction === 0) {
    const r = planBandFillRecycle({
      brlHeadroom: brl - plan.taxable,
      remainingMonths: 12,
      isaAllowanceLeft   // the £20k allowance less whatever a windfall / bed-and-ISA already used this year
    });
    recycleGrossMonthly = r.gross;  // already monthly (remainingMonths = 12)
    recycleNetMonthly = r.net;
  }

  return {
    sippMonthly: plan.sippGross / 12,
    isaMonthly: plan.isaDraw / 12,
    taxFreeMonthly: (plan.taxFree || 0) / 12,
    recycleGrossMonthly,
    recycleNetMonthly,
    taxAnnual: plan.tax,                 // income tax the plan pays this year (nominal)
    higherRate: plan.taxable > brl + 1,  // SIPP forced above the basic-rate limit → 40% band
                                         // (inefficient drawdown: happens once the ISA can't cover the gap)
    // Exact planDrawdown inputs, surfaced so the cross-validation harness can build
    // Decision-engine tax-year configs that reproduce this call rather than re-deriving them.
    planInputs: { target, other, statePension, fixed, pa, brl, hrl, yearsUntilSp }
  };
}

/**
 * A PENSION DRAW SAID IN POUNDS (the test as held: strategies/AsHeld.js heldPotsPlan → config.pensionDraw = { annual, rises,
 * years }): for the plan's first `years` years the pension pays `annual` a year before tax (today's money; rising with prices,
 * or with `rises` 'none' the same pounds every year, so its real value falls with the future's own prices), whatever the
 * plan's target says. The income that year is that and the other income, taxed as usual (UFPLS: a quarter of it tax-free
 * while the allowance lasts); the ISA tops nothing up and no band is filled to recycle. Same shape as calculateMonthlyDraw's.
 */
function fixedPensionDraw(config, pd, year, cumInf, yearlyInf, pa, brl, hrl, lsaRemaining) {
  const draw = pd.rises === 'none' ? pd.annual : pd.annual * cumInf;
  const { other, statePension, fixed } = fixedIncomeFor(config, year, cumInf, yearlyInf);
  const inUfplsPhase = !config.ufplsYears || year < config.ufplsYears;
  const f = (config.accessMethod === 'ufpls' && inUfplsPhase && lsaRemaining > 0) ? 0.25 : 0;
  const taxable = draw * (1 - f) + fixed;
  return {
    sippMonthly: draw / 12, isaMonthly: 0, taxFreeMonthly: (draw * f) / 12, recycleGrossMonthly: 0, recycleNetMonthly: 0,
    taxAnnual: taxable - grossToNet(taxable, pa, brl, hrl), higherRate: taxable > brl + 1, fixedDraw: true,
    planInputs: { target: draw + fixed, other, statePension, fixed, pa, brl, hrl, yearsUntilSp: yearsUntilStatePension(config, year) }
  };
}

/**
 * Runs Monte Carlo simulation
 * @param {object} config - Simulation configuration
 * @param {number} runs - Number of simulation runs
 * @returns {object[]} Array of simulation results
 */
export function runMonteCarlo(config, runs = 1000) {
  const results = [];
  for (let i = 0; i < runs; i++) {
    results.push(simulate(config, monteCarloReturns(config, i), i));
  }
  return results;
}

/**
 * Builds the exact random return sequence Monte-Carlo run `i` uses (seed = i * 12345,
 * sampling years from history). Exported so the cross-validation harness can reproduce a
 * single trajectory deterministically and replay it through the Decision engine.
 * @param {object} config - Simulation configuration (uses config.years)
 * @param {number} i - Monte-Carlo run index
 * @returns {{equity: object, inflation: object}} Yearly returns
 */
export function monteCarloReturns(config, i) {
  const years = Object.keys(EQUITY_RETURNS).map(Number).sort((a, b) => a - b);
  const H = years.length;
  const rng = seededRng(i * 12345);
  const returns = { equity: {}, inflation: {} };
  // BLOCK BOOTSTRAP (circular): stitch the future from random CONSECUTIVE blocks of history
  // rather than independent single years. This preserves autocorrelation / regimes — a block
  // that lands in the 1970s drags the whole sustained-inflation run along — so sequence-of-
  // returns and inflation risk show up in the headline number (iid resampling averaged them away).
  const blockYears = config.blockYears || MC_BLOCK_YEARS;
  let y = 0;
  while (y < config.years) {
    const start = Math.floor(rng() * H);
    for (let b = 0; b < blockYears && y < config.years; b++, y++) {
      const hy = years[(start + b) % H]; // circular wrap around the historical record
      returns.equity[y] = EQUITY_RETURNS[hy];
      returns.inflation[y] = INFLATION[hy] || 0.025;
    }
  }
  return returns;
}

/**
 * Runs Monte-Carlo trajectory `i` with the per-month trace enabled (config.trace).
 * @returns {object} Simulation result including a `.trace` array (one row per month).
 */
export function simulateTraced(config, i) {
  return simulate({ ...config, trace: true }, monteCarloReturns(config, i), i);
}

/**
 * Runs historical simulation (all possible start years)
 * @param {object} config - Simulation configuration
 * @returns {object[]} Array of simulation results with start years
 */
export function runHistorical(config) {
  const years = Object.keys(EQUITY_RETURNS).map(Number).sort((a, b) => a - b);
  const maxYear = Math.max(...years);
  const results = [];

  for (const startYear of years) {
    // Skip if not enough history for full simulation
    if (startYear + config.years - 1 > maxYear) continue;

    // Build sequential return sequence
    const returns = { equity: {}, inflation: {} };
    for (let y = 0; y < config.years; y++) {
      returns.equity[y] = EQUITY_RETURNS[startYear + y] || 0;
      returns.inflation[y] = INFLATION[startYear + y] || 0.025;
    }

    const result = simulate(config, returns, startYear);
    result.startYear = startYear;
    results.push(result);
  }

  return results;
}

/**
 * Runs scenario simulation
 * @param {object} config - Simulation configuration
 * @param {object} scenario - Scenario definition { equity: [], inflation: [] }
 * @returns {object} Simulation result
 */
export function runScenario(config, scenario) {
  const returns = { equity: {}, inflation: {} };

  for (let y = 0; y < config.years; y++) {
    returns.equity[y] = scenario.equity[y % scenario.equity.length];
    returns.inflation[y] = scenario.inflation[y % scenario.inflation.length];
  }

  return simulate(config, returns, 999);
}

/**
 * Calculates success rate from results
 * @param {object[]} results - Array of simulation results
 * @returns {number} Success rate as percentage
 */
export function calculateSuccessRate(results) {
  const failures = results.filter(r => r.failed).length;
  return ((results.length - failures) / results.length) * 100;
}

/**
 * Analyzes simulation results for statistics
 * @param {object[]} results - Array of simulation results
 * @returns {object} Statistics summary
 */
/**
 * Plain-English diagnosis of WHY runs fail, from the per-run environment drivers. Ranks the
 * failed-vs-survived gaps in early-market returns (sequence risk), overall returns, and inflation.
 */
function buildFailureDiagnosis(sev) {
  if (!sev || sev.failCount === 0) return 'No shortfalls: every simulated future funded the whole plan.';
  const pct = (x) => (x * 100).toFixed(1) + '%';

  // WHEN — adapt to whether shortfalls cluster late (a near-miss, funds most of retirement) or
  // early (the dangerous kind). The old text always said "most failures are late", which was wrong
  // whenever they weren't and just echoed the coverage number.
  const my = Math.round(sev.medianFailYear), dur = sev.duration, nm = Math.round(sev.pctNearMiss);
  let timing;
  if (sev.pctNearMiss >= 60) {
    timing = `and when they do it's usually late — the typical shortfall is at year ${my} of ${dur}, and ${nm}% happen only in the final years, after funding almost the whole of retirement`;
  } else if (sev.pctNearMiss <= 30) {
    timing = `and they tend to come EARLY — the typical shortfall is at year ${my} of ${dur}, with only ${nm}% holding on to the final years. An early shortfall is the serious kind, with little retirement left to adjust`;
  } else {
    timing = `spread through retirement — the typical shortfall is at year ${my} of ${dur}`;
  }

  // WHY — rank the failed-vs-survived gaps in the market environment.
  const candidates = [
    { mag: sev.succEarlyEq - sev.failEarlyEq, text: `a poor first few years of markets (sequence-of-returns risk): the futures that fell short averaged ${pct(sev.failEarlyEq)} equity in the opening 5 years versus ${pct(sev.succEarlyEq)} for those that lasted` },
    { mag: sev.succAvgEq - sev.failAvgEq, text: `weak markets across the whole plan: ${pct(sev.failAvgEq)} average equity return versus ${pct(sev.succAvgEq)} for those that lasted` },
    { mag: sev.failAvgInf - sev.succAvgInf, text: `higher inflation eroding spending power: ${pct(sev.failAvgInf)} a year versus ${pct(sev.succAvgInf)} for those that lasted` }
  ].filter(c => c.mag > 0.005).sort((a, b) => b.mag - a.mag);

  const lead = `About ${Math.round(sev.failRate || 0)}% of futures fall short`;
  if (!candidates.length) return `${lead}, ${timing}. No single market driver stands out — the shortfalls come down to broadly bad luck across returns and inflation.`;
  let reason = `The common thread is ${candidates[0].text}`;
  if (candidates[1] && candidates[1].mag > candidates[0].mag * 0.5) reason += `. A secondary factor is ${candidates[1].text}`;
  return `${lead}, ${timing}. ${reason}.`;
}

export function analyzeResults(results) {
  const successful = results.filter(r => !r.failed);
  const failed = results.filter(r => r.failed);

  const survivalYears = results.map(r => r.years).sort((a, b) => a - b);
  const finals = successful.map(r => r.final).sort((a, b) => a - b);
  const protMonths = results.map(r => r.protMonths).sort((a, b) => a - b);

  // Helper for percentile calculation
  const percentile = (arr, p) => arr[Math.floor(arr.length * p)] || 0;

  return {
    total: results.length,
    successCount: successful.length,
    failCount: failed.length,
    successRate: calculateSuccessRate(results),

    // 7-point survival percentiles
    survival: {
      p5: percentile(survivalYears, 0.05),
      p10: percentile(survivalYears, 0.10),
      p25: percentile(survivalYears, 0.25),
      p50: percentile(survivalYears, 0.50),
      p75: percentile(survivalYears, 0.75),
      p90: percentile(survivalYears, 0.90),
      p95: percentile(survivalYears, 0.95),
      min: survivalYears[0],
      max: survivalYears[survivalYears.length - 1]
    },

    // 7-point final value percentiles (successful runs only)
    finalValue: {
      p5: percentile(finals, 0.05),
      p10: percentile(finals, 0.10),
      p25: percentile(finals, 0.25),
      p50: percentile(finals, 0.50),
      p75: percentile(finals, 0.75),
      p90: percentile(finals, 0.90),
      p95: percentile(finals, 0.95),
      min: finals[0] || 0,
      max: finals[finals.length - 1] || 0,
      avg: successful.reduce((a, r) => a + r.final, 0) / (successful.length || 1)
    },

    // Legacy format for backward compatibility
    minYears: survivalYears[0],
    p10Years: percentile(survivalYears, 0.10),
    medianYears: percentile(survivalYears, 0.50),
    medianFinal: percentile(finals, 0.50),
    p10Final: percentile(finals, 0.10),
    p90Final: percentile(finals, 0.90),
    avgFinal: successful.reduce((a, r) => a + r.final, 0) / (successful.length || 1),

    // Income actually cut (6.12.0): futures where a tax year's planned income was not paid in full and never
    // caught up — the honest "had to cut back". A failed future counts too (it ran out).
    cuts: (() => {
      const cut = results.filter(r => r.failed || (r.cutYears || 0) > 0);
      const reals = cut.map(r => r.cutReal || 0).sort((a, b) => a - b);
      return { runsWithCut: cut.length, pctWithCut: (cut.length / (results.length || 1)) * 100, medianCutReal: percentile(reals, 0.5) || 0, avgCutYears: cut.reduce((a, r) => a + (r.cutYears || 0), 0) / (cut.length || 1) };
    })(),

    // Protection statistics with percentiles
    protection: {
      runsWithProtection: results.filter(r => r.protMonths > 0).length,
      pctWithProtection: (results.filter(r => r.protMonths > 0).length / results.length) * 100,
      avgMonths: protMonths.reduce((a, b) => a + b, 0) / results.length,
      maxMonths: Math.max(...protMonths),
      maxConsecutive: Math.max(...results.map(r => r.maxConsec)),
      avgConsecutive: results.reduce((a, r) => a + r.maxConsec, 0) / results.length,
      p50Months: percentile(protMonths, 0.50),
      p90Months: percentile(protMonths, 0.90),
      p95Months: percentile(protMonths, 0.95)
    },

    // Legacy protection format
    runsWithProtection: results.filter(r => r.protMonths > 0).length,
    avgProtMonths: protMonths.reduce((a, b) => a + b, 0) / results.length,
    maxProtMonths: Math.max(...protMonths),
    maxConsecutive: Math.max(...results.map(r => r.maxConsec)),
    avgConsecutive: results.reduce((a, r) => a + r.maxConsec, 0) / results.length,

    // HODL statistics
    hodl: {
      runsUsingHodl: results.filter(r => r.hodlUsed > 0).length,
      pctUsingHodl: (results.filter(r => r.hodlUsed > 0).length / results.length) * 100,
      avgUsed: results.filter(r => r.hodlUsed > 0).length > 0
        ? results.filter(r => r.hodlUsed > 0).reduce((a, r) => a + r.hodlUsed, 0) /
          results.filter(r => r.hodlUsed > 0).length
        : 0,
      maxUsed: Math.max(...results.map(r => r.hodlUsed || 0))
    },

    // Legacy HODL format
    runsUsingHodl: results.filter(r => r.hodlUsed > 0).length,
    avgHodlUsed: results.filter(r => r.hodlUsed > 0).length > 0
      ? results.filter(r => r.hodlUsed > 0).reduce((a, r) => a + r.hodlUsed, 0) /
        results.filter(r => r.hodlUsed > 0).length
      : 0,
    maxHodlUsed: Math.max(...results.map(r => r.hodlUsed || 0)),

    // Failure SEVERITY + reason diagnosis. Binary success is too crude — a failure at year 34
    // is a near-success, a failure at year 5 is a collapse. "Coverage" is the average share of
    // retirement-years funded across all runs; the diagnosis explains what drives the failures.
    severity: (() => {
      const duration = Math.max(...results.map(r => r.duration || r.years), 1);
      const failedRuns = results.filter(r => r.failed);
      const successRuns = results.filter(r => !r.failed);
      const failYears = failedRuns.map(r => r.years).sort((a, b) => a - b);
      const nearMissYear = duration * 0.85;
      const meanBy = (arr, k) => arr.length ? arr.reduce((s, r) => s + (r[k] || 0), 0) / arr.length : 0;
      const sev = {
        duration,
        coverage: results.reduce((a, r) => a + Math.min(1, (r.years || 0) / duration), 0) / results.length * 100,
        failCount: failedRuns.length,
        failRate: results.length ? failedRuns.length / results.length * 100 : 0,
        medianFailYear: failYears.length ? percentile(failYears, 0.5) : 0,
        pctNearMiss: failedRuns.length ? failedRuns.filter(r => r.years >= nearMissYear).length / failedRuns.length * 100 : 0,
        failEarlyEq: meanBy(failedRuns, 'earlyEquityReturn'), succEarlyEq: meanBy(successRuns, 'earlyEquityReturn'),
        failAvgEq: meanBy(failedRuns, 'avgEquityReturn'), succAvgEq: meanBy(successRuns, 'avgEquityReturn'),
        failAvgInf: meanBy(failedRuns, 'avgInflation'), succAvgInf: meanBy(successRuns, 'avgInflation')
      };
      sev.diagnosis = buildFailureDiagnosis(sev);
      // Dominant driver of failure, for a targeted "what you could do" hint in the UI.
      const gaps = [
        { k: 'sequence', m: sev.succEarlyEq - sev.failEarlyEq },
        { k: 'market', m: sev.succAvgEq - sev.failAvgEq },
        { k: 'inflation', m: sev.failAvgInf - sev.succAvgInf }
      ].filter(g => g.m > 0.005).sort((a, b) => b.m - a.m);
      sev.primaryDriver = (sev.failCount > 0 && gaps.length) ? gaps[0].k : null;
      return sev;
    })(),

    // End-of-plan pot in TODAY'S money across ALL runs (a run that ran out counts as £0). The
    // honest "what's typically left" figure — free of the survivorship bias + future-pounds
    // inflation in `finalValue` (which is successful-runs-only and nominal).
    finalReal: (() => {
      const reals = results.map(r => (r.failed ? 0 : (r.finalReal || 0))).sort((a, b) => a - b);
      return {
        p5: percentile(reals, 0.05), p10: percentile(reals, 0.10), p25: percentile(reals, 0.25),
        p50: percentile(reals, 0.50), p75: percentile(reals, 0.75), p90: percentile(reals, 0.90),
        p95: percentile(reals, 0.95), min: reals[0] || 0, max: reals[reals.length - 1] || 0
      };
    })(),

    // Per-year data for the charts (today's money): the outcome fan (pot-value percentile bands,
    // busted runs counted as £0 — no survivorship) and the plan-survival curve (% still solvent).
    chartData: (() => {
      const duration = Math.max(...results.map(r => r.duration || r.years), 1);
      const nY = duration + 1;
      const potBand = { p10: [], p25: [], p50: [], p75: [], p90: [] };
      const solvency = [];
      for (let y = 0; y < nY; y++) {
        const vals = results.map(r => (r.potByYear && r.potByYear[y] != null) ? r.potByYear[y] : 0).sort((a, b) => a - b);
        potBand.p10.push(percentile(vals, 0.10)); potBand.p25.push(percentile(vals, 0.25));
        potBand.p50.push(percentile(vals, 0.50)); potBand.p75.push(percentile(vals, 0.75));
        potBand.p90.push(percentile(vals, 0.90));
        const alive = results.filter(r => (r.failed ? r.failMonth / 12 : duration) >= y).length;
        solvency.push(results.length ? alive / results.length * 100 : 0);
      }
      return { years: nY, potBand, solvency };
    })(),

    // ISA analytics (only meaningful when the plan is funded with an ISA)
    // Everything left, all wrappers (6.11.5): the pension pot above EXCLUDES the ISA, so a plan whose
    // windfall or bed-and-ISA moves built a large ISA while the SIPP was drawn to nil read "£0 typically
    // left" with £400k in the ISA. Failed futures count as £0; today's money.
    finalAllReal: (() => {
      const reals = results.map(r => (r.failed ? 0 : ((r.finalReal || 0) + ((r.finalIsa || 0) / (r.cumInflation || 1))))).sort((a, b) => a - b);
      return {
        p5: percentile(reals, 0.05), p10: percentile(reals, 0.10), p25: percentile(reals, 0.25),
        p50: percentile(reals, 0.50), p75: percentile(reals, 0.75), p90: percentile(reals, 0.90),
        p95: percentile(reals, 0.95), min: reals[0] || 0, max: reals[reals.length - 1] || 0
      };
    })(),

    isa: (() => {
      const funded = results.filter(r => (r.startIsa || 0) > 0);
      if (!funded.length) return { funded: false };
      const lasted = funded.map(r => r.isaLastedYears).sort((a, b) => a - b);
      const finalsIsa = funded.map(r => r.finalIsa).sort((a, b) => a - b);
      const hrYears = funded.map(r => r.higherRateYears);
      const taxes = funded.map(r => r.totalTaxReal).sort((a, b) => a - b);
      // ISA chart series, by year (today's money, so not inflated by future pounds). Two honest series:
      //  • pctHoldingByYear — share of ALL funded plans that still have ISA money (a survival curve)
      //  • medianIsaByYear — typical ISA balance across ALL funded plans, counting failed/spent as £0
      const nYears = Math.max(...funded.map(r => (r.isaByYear || []).length));
      const pctHoldingByYear = [], medianIsaByYear = [];
      for (let y = 0; y < nYears; y++) {
        const holding = funded.filter(r => r.isaByYear && r.isaByYear[y] > 0).length;
        pctHoldingByYear.push(funded.length ? holding / funded.length * 100 : 0);
        // Median across ALL funded runs — a run whose plan has failed (isaByYear null) or whose ISA
        // is spent counts as £0, exactly like the pot fan chart. Taking the median only over runs
        // still alive would let the surviving pool get richer as poorer runs drop out, so the line
        // spuriously RISES in the final years (the "£484k in year 35" survivorship artifact).
        const vals = funded
          .map(r => (r.isaByYear && r.isaByYear[y] != null) ? r.isaByYear[y] : 0)
          .sort((a, b) => a - b);
        medianIsaByYear.push(vals[Math.floor(vals.length / 2)]);
      }
      return {
        funded: true,
        runs: funded.length,
        startBalance: funded[0].startIsa,
        medianLastedYears: percentile(lasted, 0.50),
        minLastedYears: lasted[0],
        pctSurviveFullTerm: (funded.filter(r => r.isaDepletedMonth === null).length / funded.length) * 100,
        finalBalance: {
          p10: percentile(finalsIsa, 0.10),
          p50: percentile(finalsIsa, 0.50),
          p90: percentile(finalsIsa, 0.90)
        },
        avgHigherRateYears: hrYears.reduce((a, b) => a + b, 0) / funded.length,
        maxHigherRateYears: Math.max(...hrYears),
        pctEverHigherRate: (funded.filter(r => r.higherRateYears > 0).length / funded.length) * 100,
        medianTotalTax: percentile(taxes, 0.50),
        p90TotalTax: percentile(taxes, 0.90),
        pctHoldingByYear,
        medianIsaByYear
      };
    })(),

    // Failed runs detail (for worst periods table)
    failures: failed.map(r => ({
      seed: r.seed,
      startYear: r.startYear,
      years: r.years,
      failMonth: r.failMonth,
      protMonths: r.protMonths
    }))
  };
}

/**
 * Optimizes fund allocation for best success rate
 * @param {object} baseConfig - Base simulation configuration
 * @param {function} simulationFn - Simulation function (runMonteCarlo or runHistorical)
 * @returns {object} Optimization result
 */
export function optimizeAllocation(baseConfig, simulationFn) {
  const total = baseConfig.equityStart + baseConfig.bondStart + baseConfig.cashStart;
  const results = [];

  // Test different allocations
  for (let eqPct = 20; eqPct <= 80; eqPct += 10) {
    for (let bdPct = 10; bdPct <= 80 - eqPct + 10; bdPct += 10) {
      const csPct = 100 - eqPct - bdPct;
      if (csPct < 5) continue;

      const config = {
        ...baseConfig,
        equityStart: total * eqPct / 100,
        bondStart: total * bdPct / 100,
        cashStart: total * csPct / 100
      };

      const simResults = simulationFn(config, 500); // Reduced runs for speed
      const stats = analyzeResults(simResults);

      results.push({
        equityPct: eqPct,
        bondPct: bdPct,
        cashPct: csPct,
        successRate: stats.successRate,
        medianFinal: stats.medianFinal,
        avgProtMonths: stats.avgProtMonths
      });
    }
  }

  // Sort by success rate
  results.sort((a, b) => b.successRate - a.successRate);

  return {
    best: results[0],
    all: results
  };
}

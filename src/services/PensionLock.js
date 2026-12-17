/**
 * The years a plan cannot take money from a pension (7.4.1, research design section 7 "Risks": early retirement before
 * 55/57). A defined-contribution pension cannot be drawn in a plan year in which its holder is younger than their minimum
 * pension age (services/PensionAge.js, the one rule; PlanTiming.accessAgeOf, their own, and pensionOpensOf, the first
 * year it pays). Until 7.4.1 no engine held it back: a plan that started at 50 drew its pension from year 0 and only said
 * so in words (7.4.0). Every engine that draws a pension year by year now reads the one helper here and keeps its pension
 * untouched (and growing) in those years:
 *
 *   pensionLockOf(settings, { now, fromTaxYear, pensionPot })   the closed years of one person's plan, or null
 *   payClosedYears(needByYear, years, money)                    those years paid in order from the money outside the pension
 *   closedShortYearsOf(lock)                                    the closed years that are short: THE measure every count reads
 *   closedYearsWords(lock)                                      what the plan does, or the warning when the money runs short
 *
 * What pays the closed years is the money outside the pension, in the plan's own order: the taxable account and lump sums
 * first, then the ISA (a held ISA too: in those years it is the only money there is, as a held ISA always rescues a plan
 * whose pension has run out). When it cannot pay a year's need the year's income is cut to what it can pay — each engine
 * through its own cut, never a new one — and the plan says by how much. A final-salary pension and the State Pension are
 * not touched; they start when they start. Couples: each plan is one person's, so each is closed by its own holder's age.
 *
 * Every plan whose holder is at or past their access age in the run's first year gets null, and every engine runs exactly
 * as before: the figures cannot move.
 *
 * Pure: no storage, no DOM; the clock only as `now`.
 */
import { deriveTiming, pensionOpensOf, taxYearLabel, sippTodayOf, pensionOpensSentence } from './PlanTiming.js';

/**
 * The closed years of one person's plan, counted from the tax year its run starts in (`fromTaxYear`: the plan's year 0, or
 * the plan year a run seen from today starts in — PlanFromToday). Plan years are whole tax years: a year is closed while its
 * holder is under their access age on its first day (PlanTiming.pensionOpensOf; the tax year we are in, on today), so the
 * year their birthday falls in stays closed and the first year the pension pays is the first that starts with them at the
 * age. Slightly cautious by design: a plan never draws in a year that begins before the pension can be touched. Null without
 * an age, for a plan with no pension to draw (`pensionPot`, the pension the run starts from; when not given, the plan's own
 * pots today or at retirement), and when nothing is closed.
 * @returns {null | { accessAge: number, years: number, fromTaxYear: number, opensTaxYear: number }}
 */
export function pensionLockOf(settings, { now = new Date(), fromTaxYear = null, pensionPot = null } = {}) {
  const s = settings || {};
  if (!(+s.currentAge > 0)) return null;
  let t = null; try { t = deriveTiming(s, now); } catch { t = null; }
  if (!t || t.mode === 'legacy') return null;
  let pot = 0;
  if (pensionPot != null) pot = +pensionPot || 0;
  else { try { pot = sippTodayOf(s); } catch { pot = 0; } if (!(pot > 0)) pot = +(s.potAtRetirement && s.potAtRetirement.sipp) || 0; }
  if (!(pot > 0)) return null;
  const from = fromTaxYear != null && Number.isFinite(+fromTaxYear) ? +fromTaxYear : +t.firstTaxYear;
  const o = pensionOpensOf(s, from, now);
  if (!o || !(o.opensTaxYear > from)) return null;
  return { accessAge: o.accessAge, years: o.opensTaxYear - from, fromTaxYear: from, opensTaxYear: o.opensTaxYear };
}

/** The pension an engine config's run starts from: its pots (shares, bonds, cash and the diversifiers sleeve). */
export function pensionPotOf(cfg) {
  const c = cfg || {};
  return (+c.equityStart || 0) + (+c.bondStart || 0) + (+c.cashStart || 0) + (+c.diversifierStart || 0);
}

/**
 * The closed years paid in order from the money outside the pension, held at its real value until it is spent (the bought
 * strategies' own assumption for money parked to pay a later year: stressTest.applyWindfallsToNeed). `needByYear[y]` is
 * what the pots must pay in run year y, before tax, today's money; `money` what there is outside the pension.
 *
 * That money is tax-free in the hand, so it need only pay what the pension's pounds would have left after tax: `costOf(y, g)`
 * is what paying `g` of the year's need costs it, and `grossFor(y, m)` how much of the need `m` of it pays (the inverse).
 * Without them a pound pays a pound.
 * @returns {{ paid: number[], unpaid: number[], spent: number[], used: number, left: number }}   paid and unpaid in the
 *   need's terms; spent (each year's), used and left in the money's
 */
export function payClosedYears(needByYear, years, money, { costOf = null, grossFor = null } = {}) {
  const start = Math.max(0, +money || 0);
  let left = start;
  const paid = [], unpaid = [], spent = [];
  for (let y = 0; y < Math.max(0, years); y++) {
    const need = Math.max(0, +(needByYear && needByYear[y]) || 0);
    const cost = costOf ? Math.max(0, costOf(y, need)) : need;
    let p;
    if (cost <= left) { p = need; spent.push(cost); left -= cost; }
    else { p = grossFor ? Math.min(need, Math.max(0, grossFor(y, left))) : left; spent.push(left); left = 0; }
    paid.push(p); unpaid.push(need - p);
  }
  return { paid, unpaid, spent, used: start - left, left };
}

/**
 * The closed years that are short (7.39.0): THE measure of a year before the pension opens that is not paid, the one every
 * count reads (stressTest.js closedYearsCount for the Stress tester, From here, the Review, the plan document, the weighted
 * chance and the household; the planner's keep reading, keep/planPath.js) and the words (closedYearsShort below). A closed
 * year is short when what the money outside the pension leaves unpaid is more than £1 and more than 1% of the year's need
 * from the pots (`paid` + `unpaid`, the pounds of its months). [] when none is, or there is no lock.
 * @param {{ paid?: number[], unpaid?: number[] }} lock
 * @returns {Array<{ y: number, unpaid: number, need: number }>}   y the run year
 */
export function closedShortYearsOf(lock) {
  if (!lock || !Array.isArray(lock.unpaid)) return [];
  const out = [];
  lock.unpaid.forEach((v, y) => {
    const unpaid = Math.max(0, +v || 0);
    const need = unpaid + Math.max(0, +(Array.isArray(lock.paid) && lock.paid[y]) || 0);
    if (unpaid > 1 && unpaid > 0.01 * need) out.push({ y, unpaid, need });
  });
  return out;
}

/**
 * What a plan's closed years leave unpaid, for the words: the years short (from the run's first tax year, by the one measure:
 * closedShortYearsOf), about how much a year (the average over those years' months, to the nearest £100) and how much a month
 * on average (to the pound: the words say it as it is, never "about"). Null when every closed year is paid.
 * @param {{ fromTaxYear: number, unpaid: number[] }} lock
 */
export function closedYearsShort(lock) {
  const short = closedShortYearsOf(lock).map((x) => ({ y: x.y, v: x.unpaid }));
  if (!short.length) return null;
  // a year's worth: the pounds short over the months they fall in (a part year 0 has fewer than twelve: lock.months)
  const months = short.reduce((a, x) => a + ((Array.isArray(lock.months) && lock.months[x.y] > 0) ? lock.months[x.y] : 12), 0);
  const total = short.reduce((a, x) => a + x.v, 0);
  const perYear = total * 12 / months;
  const first = lock.fromTaxYear + short[0].y, last = lock.fromTaxYear + short[short.length - 1].y;
  return { perYear: Math.max(100, Math.round(perYear / 100) * 100), perMonth: Math.max(1, Math.round(total / months)), firstTaxYear: first, lastTaxYear: last, years: short.length };
}

/** The tax years of a shortfall, as the plan names them: "2027/28", or "2027/28 to 2029/30". */
export function shortYearsWords(short) {
  return short.firstTaxYear === short.lastTaxYear ? taxYearLabel(short.firstTaxYear) : taxYearLabel(short.firstTaxYear) + ' to ' + taxYearLabel(short.lastTaxYear);
}

/**
 * The words for a plan's closed years, on every page that says them (the one sentence: From here, the Review, This period, the
 * Stress tester's starting pots, the tax year's set-up): what the plan does, or — when the money outside the pension cannot pay
 * them — which tax years are not paid in full, by about how much a month, and the tax year the plan first takes from the
 * pension (7.39.0: until now a year's figure, with no year the pension opens).
 * @param {{ accessAge: number, fromTaxYear?: number, opensTaxYear?: number, unpaid?: number[] }} lock
 */
export function closedYearsWords(lock) {
  const short = closedYearsShort(lock);
  // (what the plan does, ruling G: the law's age and the plan's own first open year; without that year, the age alone)
  if (!short) return Number.isFinite(lock.opensTaxYear) ? pensionOpensSentence(lock) : 'Before ' + lock.accessAge + ', this plan pays you from your other savings, not your pension.';
  const one = short.firstTaxYear === short.lastTaxYear;
  return 'Before ' + lock.accessAge + ' your plan can’t take money from your pension, and your other savings run short: ' + (one ? 'the tax year ' : 'the tax years ') + shortYearsWords(short)
    + (one ? ' is' : ' are') + ' not paid in full, by £' + short.perMonth.toLocaleString('en-GB') + ' a month on average.'
    + (Number.isFinite(lock.opensTaxYear) ? ' Your plan first takes from your pension in ' + taxYearLabel(lock.opensTaxYear) + '.' : '');
}

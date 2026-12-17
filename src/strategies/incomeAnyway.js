/**
 * The income that comes anyway: the State Pension, a final-salary pension, other income and any extra income streams.
 * It is paid whatever the markets do and whether or not the pots have run out, so:
 *  - "worst 12 months" counts it after a run has run out of money (it was £0 there: a run that ran out read as a
 *    person living on nothing, beside a sentence saying the State Pension still comes);
 *  - the guaranteed line names every source of it (it said "State Pension only" beside a final-salary pension).
 * One reader for the Pots & Valves family's histories, futures and named starts (stressTest.js pnvRun) and the compare's
 * canned decades (compareRunner.js runPnvWindows).
 */
import { incomeAnywayByMonth } from '../services/SimulationEngine.js';

/**
 * A run's monthly income (today's money) carried on to `months` months: the months after the run ran out of money are
 * the income that comes anyway, read from the engine's own fixed income on the same returns.
 */
export function withIncomeAnyway(inc, cfg, returns, months) {
  if (inc.length >= months) return inc;
  const anyway = incomeAnywayByMonth(cfg, returns, months);
  return inc.concat(anyway.slice(inc.length));
}

/** The lowest sum of any 12 months running, or 0 when there are fewer than 12. */
export function worstTwelveOf(inc) {
  let worst = Infinity, run = 0;
  for (let i = 0; i < inc.length; i++) {
    run += inc[i];
    if (i >= 12) run -= inc[i - 12];
    if (i >= 11) worst = Math.min(worst, run);
  }
  return Number.isFinite(worst) ? worst : 0;
}

/**
 * The months of year 0 before the plan starts paying (a first year that starts in the month work stops: the engine's
 * `year0Months`, SimulationEngine.simulate): 12 − its months, else 0.
 */
export const notYetMonthsOf = (cfg) => (cfg && cfg.year0Months > 0 && cfg.year0Months < 12 ? 12 - Math.round(cfg.year0Months) : 0);

/** The words for a plan with no income that comes anyway. */
export const NO_INCOME_ANYWAY = 'None — market-dependent';

const pounds = (v) => '£' + Math.round(v).toLocaleString('en-GB');

/**
 * Every source of income that comes anyway, in words, State Pension first (the full view marks its "from age N").
 * `p` is the plan from planFromSettings: its State Pension (spAnnual, spStartYear, spFirstYearRatio, spAssumed), its
 * start (startAge, yearsToStart), spPaidNow, and the engine config (pnvCfg: dbAmount, dbStartYear, dbIndexation, other, extraIncomes).
 * A source already paid in the plan's first year, with the plan running now, is "being paid now".
 */
/**
 * (7.36.0, one clock) The guaranteed line as it is said for a plan: its State Pension's "from age N" (the plan year's age, as
 * the run counts it) said with `words`, the age the hub says it starts at (StatePensionStart.spAgeSaidOf), where it gives
 * one. The run's line is left as it is; the words are put in where it is said.
 */
export function withSpAgeSaid(text, words) {
  if (typeof text !== 'string' || typeof words !== 'string' || !words) return text;
  return text.replace(/State Pension \(from age \d+(?: and \d+ months?)?/, 'State Pension (from age ' + words);
}

export function incomeAnywayWords(p) {
  const cfg = p.pnvCfg || {};
  // (7.36.0) a plan whose first payment is later this tax year (work stops then) pays nothing yet: never "being paid now"
  const startsNow = !(p.yearsToStart > 0) && !p.firstPaymentAhead;
  const when = (year) => (year <= 0 && startsNow ? 'being paid now' : 'from age ' + (p.startAge + Math.max(0, year || 0)));
  const parts = [];
  if (p.spAnnual > 0) {
    parts.push('State Pension (' + (p.spPaidNow ? 'being paid now' : 'from age ' + (p.spAgeWords || (p.startAge + (p.spStartYear || 0)))) + (p.spAssumed ? ', assumed — none entered' : '') + ')');
  }
  if (cfg.dbAmount > 0) {
    parts.push('final-salary pension ' + pounds(cfg.dbAmount) + ' a year' + (cfg.dbIndexation === 'level' ? ', not rising with prices' : '') + ' (' + when(cfg.dbStartYear || 0) + ')');
  }
  for (const s of cfg.extraIncomes || []) {
    if (!(s.annual > 0)) continue;
    const to = s.endYear != null ? ' to age ' + (p.startAge + s.endYear) : '';
    parts.push((s.label ? String(s.label) : 'income') + ' ' + pounds(s.annual) + ' a year (' + when(s.startYear || 0) + to + ')');
  }
  if (cfg.other > 0) parts.push('other income ' + pounds(cfg.other) + ' a year');
  if (!parts.length) return NO_INCOME_ANYWAY;
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}

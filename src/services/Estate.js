/**
 * "After you both" (7.21.0): what the two of you typically leave, and a rough inheritance tax figure at the second death.
 * Pure functions: the household run's combined money (HouseholdService.combineHouseholdStrategies potFan and its end values)
 * arrives, figures go out. Nothing here runs the test or writes.
 *
 *   IHT_RULES                         the rules counted, each with its gov.uk source and the day we read it
 *   leftByYear(potFan, rows)          what is typically left in the years asked: worst 1 in 10, middle, best 1 in 10
 *   shareLeaving(ends, sum)           how many of the futures counted leave at least `sum` at the end: { k, n }
 *   ihtAt({ pots, married, home, homeToDescendants, other, taxYear })
 *                                     a rough inheritance tax figure on one estate at the second death
 *
 * Rough, by design. The pensions and ISAs are counted together: the test holds one figure for both, not one for each account.
 * A home and other money are held at today's value. Never counted: gifts made in the seven years before a death, trusts,
 * charity gifts, business and farm reliefs, anything abroad, and the income tax the people who inherit a pension may pay on
 * it. Nothing here suggests a way to pay less tax.
 */

/** The rules counted, each with its gov.uk source and the day we read it. They can change. */
export const IHT_RULES = Object.freeze({
  read: '2026-12-14',
  /** The nil-rate band: £325,000, held at that until the end of the 2030 to 2031 tax year. */
  nilRateBand: Object.freeze({ amount: 325000, heldUntil: '2031-04-05',
    source: 'https://www.gov.uk/government/publications/inheritance-tax-thresholds/inheritance-tax-thresholds' }),
  /**
   * The residence nil-rate band: £175,000 when a home passes to children (adopted, foster and stepchildren included) or
   * grandchildren; never more than the home's value; reduced by £1 for every £2 the estate is worth over £2 million.
   */
  residenceNilRateBand: Object.freeze({ amount: 175000, taperFrom: 2000000, taperPerPound: 0.5,
    source: 'https://www.gov.uk/guidance/inheritance-tax-residence-nil-rate-band' }),
  /** The rate above the bands. */
  rate: Object.freeze({ value: 0.40, source: 'https://www.gov.uk/inheritance-tax' }),
  /** Married or civil partners: what passes to the other is exempt, and the unused bands pass to the one who is left. */
  spouseTransfer: Object.freeze({ source: 'https://www.gov.uk/inheritance-tax' }),
  /** Unused pension funds and death benefits count in the estate for deaths on or after 6 April 2027. */
  pensionsInEstate: Object.freeze({ from: '2027-04-06',
    source: 'https://www.gov.uk/government/publications/inheritance-tax-unused-pension-funds-and-death-benefits/inheritance-tax-unused-pension-funds-and-death-benefits' }),
  /** ISAs count in the estate. */
  isasInEstate: Object.freeze({ source: 'https://www.gov.uk/individual-savings-accounts/if-you-die' })
});

/** The things the figure leaves out, in the order the page says them (copy keys in src/v7/copy/household.js estate.leftOut). */
export const LEFT_OUT = Object.freeze(['gifts', 'trusts', 'charity', 'reliefs', 'abroad', 'pensionIncomeTax']);

const n = (v) => (Number.isFinite(+v) ? +v : 0);
const pct = (arr, q) => { if (!arr.length) return 0; const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

/**
 * What is typically left at each calendar year asked (`years`: years from this tax year), read off the household's combined
 * money by year (potFan: { year, p10, p50, p90 }; a year past its last row reads its last row). Today's money.
 */
export function leftByYear(potFan, years) {
  const fan = Array.isArray(potFan) ? potFan : [];
  if (!fan.length) return [];
  const last = fan[fan.length - 1];
  return (years || []).map((y) => {
    const row = fan.find((f) => f.year === y) || (y > last.year ? last : null);
    return row ? { year: y, low: row.p10, middle: row.p50, high: row.p90 } : null;
  }).filter(Boolean);
}

/** How many of the futures counted (`ends`: what each leaves at the end) leave at least `sum`: { k, n }. */
export function shareLeaving(ends, sum) {
  const e = Array.isArray(ends) ? ends : [];
  const s = n(sum);
  return { k: e.filter((v) => n(v) >= s).length, n: e.length };
}

/** The ends' worst 1 in 10, middle and best 1 in 10. */
export function endsFan(ends) {
  const e = (Array.isArray(ends) ? ends : []).map(n);
  return { low: pct(e, 0.10), middle: pct(e, 0.50), high: pct(e, 0.90) };
}

/**
 * A rough inheritance tax figure on the estate at the second death (or, for two people not married or in a civil partnership,
 * at either death: each has their own bands and nothing passes free between them — the figure is for one estate holding what
 * the pots hold, and tax at the first death is not counted).
 *   estate  = the pensions and ISAs (counted only for a death on or after 6 April 2027, `taxYear` 2027 or later) + the home
 *             + other money
 *   bands   = the nil-rate band (two when married or civil partners: the first's unused band passes on) + the residence band
 *             when the home goes to children or grandchildren (two when married), never more than the home is worth, reduced
 *             by £1 for every £2 the estate is over £2 million
 *   tax     = 40% of what is over the bands
 * @param {{ pots: number, married: boolean, home?: number, homeToDescendants?: boolean, other?: number, taxYear: number }} o
 */
export function ihtAt({ pots, married = false, home = 0, homeToDescendants = false, other = 0, taxYear }) {
  const R = IHT_RULES;
  const potsIn = n(taxYear) >= 2027 ? Math.max(0, n(pots)) : 0;
  const homeV = Math.max(0, n(home)), otherV = Math.max(0, n(other));
  const estate = potsIn + homeV + otherV;
  const people = married ? 2 : 1;
  const nrb = R.nilRateBand.amount * people;
  const rnrbFull = homeToDescendants && homeV > 0 ? Math.min(R.residenceNilRateBand.amount * people, homeV) : 0;
  const taper = Math.max(0, estate - R.residenceNilRateBand.taperFrom) * R.residenceNilRateBand.taperPerPound;
  const rnrb = Math.max(0, rnrbFull - taper);
  const over = Math.max(0, estate - nrb - rnrb);
  return { estate, pots: potsIn, home: homeV, other: otherV, nrb, rnrb, tapered: rnrbFull - rnrb, over, tax: Math.round(over * R.rate.value), potsCounted: potsIn > 0 || n(pots) <= 0 };
}

/**
 * (7.36.0) A way's "only rule" as the strategy card and the plan document say it: what the way does, told, never an order. The
 * rule a run carries (its signature's `rule`, kept as it was in every stored plan document) is read here and said in telling
 * words; a rule this does not know is said as it is.
 *
 *   ruleWords(rule) → string
 *   FULL_LADDER_RULE  the full ladder's own rule
 */

export const FULL_LADDER_RULE = 'a standing monthly withdrawal at the planned amount; each March you can check that twelve months of cash is there.';

const SAID = [
  // Floor the schedule
  [/^Once a year: if the reserve is more than double its glide line \(([^)]*)\), spend the excess on rungs beyond the horizon or on raising the later years; otherwise leave it\.$/,
    (m, glide) => 'Once a year: if the reserve is more than double its glide line (' + glide + '), the excess can go on rungs beyond the horizon or on raising the later years; otherwise it is left as it is.'],
  // Floor to an age, then decide
  [/^Nothing to decide until (\d+)\. At \1: price the remaining years on that day's real-yield curve \(or an RPI annuity quote\); buy the schedule if the reserve covers it, otherwise the level income it does cover\.$/,
    (m, age) => 'Nothing to decide until ' + age + '. At ' + age + ' the remaining years can be priced on that day\'s real-yield curve (or an RPI annuity quote): the reserve buys the schedule if it covers it, otherwise the level income it does cover.']
];

export function ruleWords(rule) {
  const t = String(rule == null ? '' : rule);
  for (const [re, said] of SAID) { const m = re.exec(t); if (m) return said(...m); }
  return t;
}

/**
 * What the note list's piece A moves in the earlier identity tests (src/reading/heldGilts.js: a fixed-interest gilt ending before
 * a plan's first rung year is counted with the cash at what it is worth today, the rest of what it pays coming into the cash in
 * the tax year each payment is paid). Read on the base and after (the readings themselves, side by side). Made-up Pat and Kim.
 */
// Pat's gilt ends in June 2028 (2028/29) and pays a coupon in 2027/28: counted at £15,944 today (it was £16,221, all it pays),
// £12 coming in 2027/28 and £265 in 2028/29; with less cash in the first years, the one future that falls short is short by
// £5,877 in 2039/40 (it was £6,088), 27.997 of the 28 years paid on average (27.996), and what is left at the end moves by £1,000
export const PAT_SHORT_GILT = '(the note list, A) the short gilt counted with the cash at what it is worth today, £15,944 (it was all it pays, £16,221), the rest coming in the years it is paid: the one future that falls short is short by £5,877 in 2039/40 (it was £6,088), the years paid and what is left move a little';
export const PAT_SHORT_GILT_MOVES = Object.freeze({ review: PAT_SHORT_GILT, stress: PAT_SHORT_GILT, lead: PAT_SHORT_GILT, fromHere: PAT_SHORT_GILT, ladder: PAT_SHORT_GILT + '; the table says the £12 and £265 in their years, and the cash held is £18,044' });
// Kim's gilt ends in January 2027, in the tax year she is in: the same money in the same year, so her count does not move; the words
// say it at what it is worth today, £20,994 (they said £21,343 with its interest), and the £350 above it coming in 2026/27
export const KIM_SHORT_GILT = '(the note list, A) the short gilt said at what it is worth today, £20,994 (it said £21,343 with its interest), the £350 above it coming into the cash in 2026/27; the count does not move';
export const KIM_SHORT_GILT_MOVES = Object.freeze({ review: KIM_SHORT_GILT, ladder: KIM_SHORT_GILT + '; the cash held is £20,998 (it was £21,347)' });
/** `moves` with the readings of `add` named too (a reading already named keeps its own words, and these after them). */
export const withShortGilt = (moves, add) => {
  const out = { ...(moves || {}) };
  for (const [k, v] of Object.entries(add)) out[k] = out[k] ? out[k] + '; and ' + v : v;
  return out;
};

/**
 * The plain half of the one market (src/reading/market.js): the folder and the one label. Imports nothing, so the simple
 * view's shell can hand the folder to its worker and draw the label without carrying the market data itself.
 *
 *   marketFolderOf(pageUrl, dataPath)   the site's one data folder as an absolute address, from the page's own address and
 *                                       its layout's data path (src/appLayout.js); null when either is missing
 *   marketLabel(stamp)                  the ONE label both views draw beside a figure with a ladder in it (stamp: marketStamp)
 */
export function marketFolderOf(pageUrl, dataPath) {
  if (!pageUrl || !dataPath) return null;
  try { return new URL(dataPath, pageUrl).href; } catch { return null; }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayWords = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? (+m[3]) + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : null;
};

const pctWords = (y) => (Math.round(y * 1000) / 10).toFixed(1) + '%';
const FROM_WORDS = {
  plan: 'your plan’s own',
  cost: 'the one that keeps your saved plan’s ladder at what it cost',
  assumption: 'our assumption'
};

/**
 * The one line both views draw beside a figure with a ladder in it (7.15.0: no gilt prices are read): the yield it is priced
 * from and where that came from; without a yield on the stamp, the rule. The assumption's date is said with it.
 */
export function marketLabel(stamp) {
  const g = stamp && stamp.gilts;
  if (!g) return '';
  const day = dayWords(g.asOf);
  const set = 'set by hand' + (day ? ' on ' + day : '');
  if (Number.isFinite(g.yield)) {
    const from = FROM_WORDS[g.source] || FROM_WORDS.assumption;
    return 'Ladders priced from one yield, ' + pctWords(g.yield) + ' a year above inflation: ' + from + (g.source === 'plan' || g.source === 'cost' ? '' : ', ' + set) + '. You can change it in Settings.';
  }
  return 'Ladders are priced from one yield, not from gilt prices: the plan’s own, else our assumption, ' + set + '.';
}

/**
 * Tools (7.23.0): "Kinds of investment" — the classes the planner knows and the kinds under each, each in a plain sentence
 * (no product, fund, index product or ticker). Figures only where the planner already reads them: shares as a whole from
 * the Assumptions page's own reader (services/AssumptionsFacts.js, in its words), cash and bonds as that page describes
 * them. No new sum. Pure: HTML strings.
 *
 *   KIND_CLASSES      the classes, in the mix editor's words (MovingByClass.CLASS_WORDS), and the kinds under each
 *   KIND_WORDS        a plain name and sentence for every kind (SubAssetModel.SUB_ASSET_PROFILES: every one, tests say so)
 *   kindsHtml({ links })   the page; `links`: which places the mix is set to link to ({ allocation, saving, moving })
 */
import { CLASS_WORDS } from '../services/MovingByClass.js';
import { SUB_ASSET_PROFILES, BUCKETS } from '../services/SubAssetModel.js';
import { assumptionsFacts } from '../services/AssumptionsFacts.js';
import { ASSUMPTIONS } from '../v7/copy/assumptions.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const pc = (v, d = 1) => (v * 100).toFixed(d) + '%';

export const KIND_WORDS = Object.freeze({
  worldGrowth: ['World shares', 'Shares in companies across the world’s markets, held in proportion to their size.'],
  ukEquityIncome: ['UK shares chosen for income', 'Shares in UK companies that pay out more of their profits as dividends.'],
  globalEquityIncome: ['World shares chosen for income', 'Shares in companies across the world that pay larger dividends.'],
  globalSmallCap: ['Smaller companies', 'Shares in smaller companies around the world; they tend to swing further than large ones.'],
  emEquity: ['Emerging markets', 'Shares in companies in faster-growing, less settled economies; they tend to swing further.'],
  reit: ['Listed property', 'Shares in companies that own and let property; rents partly rise with prices, and their prices move with interest rates.'],
  shortGilts: ['Short gilts', 'Loans to the UK government repaid within about five years; their prices move little.'],
  longGilts: ['Long gilts', 'Loans to the UK government repaid in fifteen years or more; their prices fall when interest rates rise, as in 2022.'],
  indexLinked: ['Index-linked gilts', 'Loans to the UK government whose payments rise with prices; long ones still fall in price when interest rates rise.'],
  corporateIG: ['Company bonds', 'Loans to large, sound companies, paying a little more than gilts for the risk of not being repaid.'],
  globalAggHedged: ['World bonds, held in pounds', 'Loans to governments and companies across the world, with the currency risk taken out.'],
  usTreasHedged: ['US government bonds, held in pounds', 'Loans to the US government, with the currency risk taken out.'],
  infraDebt: ['Infrastructure loans', 'Loans to projects such as roads and power networks; harder to sell, and paying a little more for that.'],
  highYield: ['High-yield bonds', 'Loans to weaker companies; they pay more, and fall with shares in a crash, when some are not repaid.'],
  moneyMarket: ['Money-market funds', 'Very short loans to banks and governments, held like cash.'],
  savings: ['Savings accounts', 'Money held in a bank or savings account.'],
  gold: ['Gold', 'Held for itself and paying nothing; it has risen when shares and bonds fell together, as in 2022, and swings on its own.'],
  trendMacro: ['Trend-following', 'Investments that follow markets up or down; they have done well in long falls, as in 2008 and 2022, and badly in sharp rebounds.'],
  commodities: ['Commodities', 'Raw materials such as energy, metals and crops; they rose most with prices in 2022, and fell with shares when demand dropped in 2008.']
});

/** The classes in the mix editor's order and words, and the kinds the planner holds under each. */
export const KIND_CLASSES = Object.freeze([
  { cls: 'shares', bucket: BUCKETS.SHARES },
  { cls: 'bonds', bucket: BUCKETS.BONDS },
  { cls: 'cash', bucket: BUCKETS.CASH },
  { cls: 'other', bucket: BUCKETS.DIVERSIFIERS }
].map((c) => ({ ...c, name: CLASS_WORDS[c.cls], kinds: Object.keys(SUB_ASSET_PROFILES).filter((k) => SUB_ASSET_PROFILES[k].bucket === c.bucket) })));

/** What each class does in the planner, with the figures the Assumptions page already reads (shares, cash). */
function classLine(cls, f) {
  const S = ASSUMPTIONS.sections;
  if (cls === 'shares') return 'From ' + f.shares.from + ' to ' + f.shares.to + ', shares grew ' + pc(f.shares.real, 2) + ' a year above prices on average (the geometric average, after the world adjustment). The worst year was ' + f.shares.worstYear + ' (' + pc(f.shares.worst) + '), the year shares fell furthest.';
  if (cls === 'bonds') return 'Unless your mix names kinds of bond, the planner’s bonds are one pot: ' + S.pots.bonds.value.replace(/^A blend: /, 'a blend of ') + '. ' + S.pots.bonds.note;
  const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  if (cls === 'cash') return 'Cash ' + lower(S.pots.cash.value) + ': ' + lower(S.pots.cash.note.replace(/^Cash /, 'it '));
  return 'Held beside shares and bonds for the years when both fall together: the planner’s gold and trend pot.';
}

export const KINDS_WORDS = Object.freeze({
  intro: 'The classes your mix is made of, and the kinds of investment the planner knows under each. No product, fund or index is named.',
  shares: 'Every kind of share rests on a stated assumption about how it moves with world shares: how closely, and how much further it swings. In the futures the planner tries, every kind of share moves with world shares, year for year.',
  ways: 'Only two ways of drawing, Pots & Valves and Buckets in order, read the mix beyond shares; the others count what is not in their ladder or floor as all in shares.',
  where: 'Where your mix is set:',
  allocation: 'Stress tester → Settings, “Your allocation”',
  saving: 'Saving tab: your mix while saving',
  moving: 'Moving tab: the move from one mix to the next'
});

/** The page. `links` says which places the mix is set to link to (the planner only; none in the dialog). */
export function kindsHtml({ links = {} } = {}) {
  const W = KINDS_WORDS;
  const f = assumptionsFacts();
  let h = '<p class="hint" style="margin:0 0 8px;">' + esc(W.intro) + '</p>';
  for (const c of KIND_CLASSES) {
    h += '<div data-kind-class="' + c.cls + '" style="margin:0 0 10px;"><div class="section-title" style="font-size:13px;">' + esc(c.name) + '</div>'
      + '<p style="margin:2px 0 4px;">' + esc(classLine(c.cls, f)) + '</p><ul style="margin:0 0 0 18px;">'
      + c.kinds.map((k) => '<li data-kind="' + k + '"><strong>' + esc(KIND_WORDS[k][0]) + '</strong>: ' + esc(KIND_WORDS[k][1]) + '</li>').join('') + '</ul></div>';
  }
  h += '<p data-testid="tools-kinds-shares" style="margin:0 0 6px;">' + esc(W.shares) + '</p>';
  h += '<p data-testid="tools-kinds-ways" style="margin:0 0 6px;">' + esc(W.ways) + '</p>';
  const go = ['allocation', 'saving', 'moving'].filter((k) => links[k]);
  if (go.length) {
    h += '<p class="hint" style="margin:6px 0 2px;">' + esc(W.where) + '</p><div>' + go.map((k) => '<button type="button" class="secondary" style="padding:3px 10px;margin:2px 4px 2px 0;font-size:13px;" data-testid="tools-go-' + k + '" data-on-click="toolsGo(this, \'' + k + '\')">' + esc(W[k]) + '</button>').join('') + '</div>';
  }
  return h;
}

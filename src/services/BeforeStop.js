/**
 * Before you stop (7.17.0): a short list of facts for the plan open, each with its date or figure and the gov.uk page
 * where there is one, each optional to tick and each dismissible for good. Facts only ("you can", never "you should");
 * each rule carries the tax year it is true for. No arithmetic: the dates and figures are the plan's own readings (the
 * life timeline's marks, the State Pension reader, the plan's way of taking the tax-free part).
 *
 *   BEFORE_STOP_RULES_YEAR          the tax year the rules below are said for
 *   beforeStopOf(plan, T, { now })  → [{ id, title, text, link?: { href, words }, ticked: string|null }] (dismissed left out)
 *   beforeStopPatch(transition, id, what, { at })  → the plan's `transition` with `beforeStop[id]` ticked, unticked or gone
 *                                                    for good: { ticked: 'YYYY-MM-DD' } | { gone: 'YYYY-MM-DD' }
 *
 * Pure: no storage, no DOM, the clock is `now`.
 */
import { accessOf } from '../reading/access.js';
import { statePensionOf } from '../reading/statePension.js';

export const BEFORE_STOP_RULES_YEAR = '2026/27';
/** The figures the rules name, as they stand in BEFORE_STOP_RULES_YEAR. */
export const RULE_FIGURES = Object.freeze({ lumpSumAllowance: 268275, moneyPurchaseAllowance: 10000, taxFreeShare: 0.25 });
export const BEFORE_STOP_IDS = Object.freeze(['opens', 'taxFree', 'payInLimit', 'emergencyTax', 'statePension', 'passesTo']);

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const Y = BEFORE_STOP_RULES_YEAR;

/**
 * (7.32.0) "As the rules stand in 2026/27" in that tax year (or before it); read in a later year, the rules are said as they
 * stood, with when they were checked, never as if they were this year's.
 */
export function rulesAsWords(now = new Date(), { short = false } = {}) {
  const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : null;
  if (!d) return 'As the rules stand in ' + Y;
  const ty = d.getMonth() > 3 || (d.getMonth() === 3 && d.getDate() >= 6) ? d.getFullYear() : d.getFullYear() - 1;
  // (F2) `short`: inside a block whose heading says when they were checked, once (Before you stop), the year alone
  return ty <= +Y.slice(0, 4) ? 'As the rules stand in ' + Y : 'As the rules stood in ' + Y + (short ? '' : ' (the last tax year we checked them; they may have changed since)');
}

/** What the plan has saved for each fact: { ticked } or { gone }. */
const savedOf = (plan) => (plan && isObj(plan.transition) && isObj(plan.transition.beforeStop) ? plan.transition.beforeStop : {});

export function beforeStopOf(plan, T, { now = new Date() } = {}) {
  const saved = savedOf(plan);
  // (F2) each fact says the year its rule is for; when they were checked is said once, above the facts (beforeStopView.js)
  const R = rulesAsWords(now, { short: true });
  const out = [];
  const add = (id, title, text, link = null) => {
    const s = isObj(saved[id]) ? saved[id] : {};
    if (s.gone) return;
    out.push({ id, title, text, ...(link ? { link } : {}), ticked: typeof s.ticked === 'string' ? s.ticked : null });
  };
  const opens = T && T.ok ? T.marks.find((m) => m.kind === 'pensionOpens') : null;
  add('opens', 'When your pension opens',
    (opens ? opens.words + ' ' : '') + R + ', the earliest age most people can take money from a personal or workplace pension is 55, rising to 57 on 6 April 2028; some schemes have a protected age that is lower. Your provider can tell you the age for your own pension.',
    { href: 'https://www.gov.uk/early-retirement-pension', words: 'Early retirement and your pension (gov.uk)' });
  const a = accessOf(plan);
  add('taxFree', 'Tax-free cash: at once or in stages',
    R + ', you can usually take a quarter of a pension tax-free, up to ' + gbp(RULE_FIGURES.lumpSumAllowance) + ' in all for most people. You can take it at once when you start drawing, or in stages as you go. Your plan has it as: ' + (a.method === 'drawdown' ? 'the tax-free part taken at once or kept separate, every pound drawn after it taxed' : 'a quarter of each payment tax-free') + (a.chosen ? '' : ' (assumed, as nothing was chosen)') + '.',
    { href: 'https://www.gov.uk/tax-on-pension', words: 'Tax when you get a pension (gov.uk)' });
  add('payInLimit', 'The £10,000 limit on paying in',
    R + ', once you take taxable money from a pension (beyond the tax-free part), the most you can pay into pensions each year with tax relief falls to ' + gbp(RULE_FIGURES.moneyPurchaseAllowance) + '. Taking only the tax-free part does not start it.',
    { href: 'https://www.gov.uk/tax-on-your-private-pension/annual-allowance', words: 'Annual allowance (gov.uk)' });
  add('emergencyTax', 'Tax on the first payment',
    'The first taxable payment from a pension is often taxed on an emergency tax code, so more tax can be taken than is due. ' + R + ', you can claim the extra back from HMRC, or it is put right later in the tax year.',
    { href: 'https://www.gov.uk/claim-tax-refund', words: 'Claim a tax refund (gov.uk)' });
  let sp = null;
  try { sp = statePensionOf(plan, { now }); } catch { sp = null; }
  const spWords = sp && sp.kind !== 'none' && +sp.startAge > 0
    ? 'Your plan has your State Pension from ' + Math.round(sp.startAge) + (sp.startWords ? ' (' + sp.startWords + ')' : '') + (sp.assumed ? ', assumed as none was entered' : '') + '. '
    : 'Your plan has no State Pension in it. ';
  add('statePension', 'Your State Pension forecast and National Insurance record',
    spWords + 'You can check your own forecast, and any gaps in your National Insurance record, online.',
    { href: 'https://www.gov.uk/check-state-pension', words: 'Check your State Pension forecast (gov.uk)' });
  add('passesTo', 'Who your pension passes to',
    'Pension providers usually ask who you would like your pension to go to if you die (often called an expression of wish or a nomination). You can tell them, and change it at any time.',
    { href: 'https://www.gov.uk/tax-on-pension-death-benefits', words: 'Pensions when someone dies (gov.uk)' });
  return out;
}

/** The plan's `transition` with one fact ticked ('tick'), unticked ('untick') or dismissed for good ('gone'). */
export function beforeStopPatch(transition, id, what, { at } = {}) {
  if (!BEFORE_STOP_IDS.includes(id)) throw new Error('beforeStop: no fact called "' + id + '"');
  const t = isObj(transition) ? { ...transition } : {};
  const b = isObj(t.beforeStop) ? { ...t.beforeStop } : {};
  const day = typeof at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(at) ? at : null;
  if (what === 'tick') b[id] = { ticked: day };
  else if (what === 'untick') delete b[id];
  else if (what === 'gone') b[id] = { gone: day };
  else throw new Error('beforeStop: "' + what + '" is not tick, untick or gone');
  t.beforeStop = b;
  return t;
}

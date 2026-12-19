/**
 * The Review on the page (7.14.0): the review object (services/Review.js reviewBaseOf, with the runs src/ui/reviewUi.js adds)
 * as one document, top to bottom. Pure: HTML strings. Each section opens with one plain sentence that carries the finding,
 * then the figures, then a link to the tab where the detail lives; a section with nothing to say is left out. A section
 * still waiting for its run says so in one line (never an empty box). Charts never rely on colour alone.
 *
 *   reviewHtml(rv)            the whole page (the two buttons, then the nine sections)
 *   sectionsOf(rv)            the sections as [{ id, title, html }] (the page and the tests read the same list)
 *   ladderRowWords(row, rv)   the words of one row of "Other amounts"
 *   levelWords(lv, rv)        the words of one level of sureness
 */
import { inShortOf, monthWords, dayWords, monthsAt, LEVELS, testWordsOf, saverSentenceOf, roundMoney, paysRecordWords, closedNowWords } from '../services/Review.js';
import { countSentenceOf, yearsPaidWords, closedShortWords, shortTimingWords, cannotRowWords, howShortWords, oneFutureWords } from './fromHereView.js';
import { pctText, CHANCE_BARS, chancePct, leftText } from '../services/OneAnswer.js';
import { barChartSvg, lineChartSvg, linesChartSvg } from './lineChart.js';
import { incomeLayersSvg } from './incomeLayersGraphic.js';
import { timelineHtml } from './lifeTimelineView.js';
import { mixText } from './wayChangeView.js';
import { potsFromWords } from '../reading/potsFrom.js';
import { OWN_PRESETS, OWN_PRESETS_AS_OF } from '../services/OwnHolding.js';
import { OTHER_AS } from '../services/HeldForTest.js';
import { ASSUMES } from '../services/AsHeldInput.js';
import { TRY_DEFAULT, tryDefaultYearsOf } from './heldTest.js';
import { factWhereHtml, comingFactLink, shortFactLink, timelineFactLink } from './factReviewView.js';
import { levelBuysOf } from '../services/TakingNow.js';
import { takeCountWords } from '../reading/takeFromPension.js';
import { TAKEN_LABELS, incomeFigureWords } from '../reading/takenThisYear.js';
import { SP_AGE_WHY } from '../answers/plan/income.js';
import { payInFromWords, payInBasisWords } from '../reading/payInNow.js';

/** 'YYYY-MM-DD' → a local Date at noon (the review's own day), or null. */
const dateOfDay = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null; };

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
import { heldListFoldedHtml } from './heldListView.js';
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
/** A range's figure: to the nearest £1,000 (£100 under £10,000), never to the pound. */
const rounded = (v) => pounds(roundMoney(v));
const n0 = (v) => Math.round(+v || 0).toLocaleString('en-GB');
const d1 = (v) => (Math.round((+v || 0) * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 });
const pc = (v) => chancePct(v);   // (7.35.0) the one way a chance is said (OneAnswer.chancePct)
const points = (d) => { const a = Math.abs(d); const s = (Math.round(a * 10) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 }); return a < 0.05 ? 'no change' : s + (s === '1' ? ' point ' : ' points ') + (d > 0 ? 'higher' : 'lower'); };
const POT_NAMES = { pension: 'Pension', isa: 'ISA', gia: 'Taxable account', diversifiers: 'Diversifiers', all: 'All pots' };
const STAGE_PHRASE = { saving: 'still saving', drawing: 'living on it', closed: 'closed', new: 'getting started' };
/** (F1b) The header's stage: the one reader the plan's chip says (rv.stageWord), else the phase's words. */
const stagePhraseOf = (rv) => (rv.stageWord ? String(rv.stageWord).toLowerCase() : STAGE_PHRASE[rv.phase] || '');

/** A link to the tab where a section's detail lives (index.html reviewGo). */
const go = (tab, sub, words) => '<p class="rv-go rv-noprint"><a href="#" data-on-click="reviewGo(\'' + tab + '\',\'' + (sub || '') + '\'); return false;">' + esc(words) + ' &rarr;</a></p>';
const lead = (text, attrs = '') => '<p class="rv-lead"' + attrs + '>' + esc(text) + '</p>';
const working = (text) => '<p class="hint rv-working" role="status">' + esc(text) + '</p>';
const table = (head, rows, attrs = '') => '<div class="rv-tablewrap"><table class="rv-table"' + attrs + '><thead><tr>' + head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';

// ---- 2. Where you are now ------------------------------------------------------------------------------------------------

/**
 * (F2) What goes in each month this year, as the plan's test counts it (src/reading/payInNow.js, the reader the Saving and
 * Moving tabs read): the figure, where it came from and in which money.
 */
export function payInLine(sv) {
  const P = sv && sv.payIn;
  const tail = ' goes into your pension' + (sv.employer > 0 ? ', your employer\'s ' + pounds(sv.employer) + ' included' : '');
  if (!P) return 'Each month ' + pounds(sv.monthly) + tail + ', as the plan says.';
  return 'Each month this year ' + pounds(P.monthly) + tail + ', ' + payInFromWords(P) + ', ' + payInBasisWords(P) + '.';
}

export function figuresLead(rv) {
  const F = rv.figures;
  if (!F || !F.pots.length) return null;
  const total = pounds(F.total);
  if (F.from === 'record') return 'Your figures are from your record for ' + monthWords(F.month) + ': ' + total + ' in all.';
  if (F.from === 'holdings') return 'Your figures are the amounts you last saved' + (F.month ? ', dated ' + monthWords(F.month) : '') + ': ' + total + ' in all.';
  if (F.from === 'potRecord') return 'Your figures are from your pot record' + (F.month ? ' for ' + monthWords(F.month) : '') + ': ' + total + ' in all.';
  if (F.from === 'today') return 'Your pots today, as you entered them: ' + total + ' in all.';
  // (7.26.0) a plan that has stopped and is not locked: what is held, in the words every page says it (src/reading/potsFrom.js)
  if (F.from === 'held') { const w = potsFromWords(F.held, { now: dateOfDay(rv.today) }); return 'Your figures are what you hold, ' + w.said + ': ' + total + ' in all.' + (w.line ? ' ' + w.line : ''); }
  const why = PLAN_FIGURES_WHY[F.why] || PLAN_FIGURES_WHY[rv.hasRecords ? 'noPots' : 'none'];
  // (7.26.0) a locked plan still on the pots it was priced on, which its document dates: said where they came from
  if (F.priced) return why + ', so these are the figures the plan was ' + (F.priced.tested ? 'tested' : 'priced') + ' on, ' + potsFromWords(F.priced, { now: dateOfDay(rv.today) }).said + ': ' + total + ' in all.';
  return why + ', so these are the plan\'s own starting figures: ' + total + ' in all.';
}

/** Why the figures are the plan's own (services/Review.js figuresOf `why`), as the lead says it. */
export const PLAN_FIGURES_WHY = Object.freeze({
  none: 'There are no records yet',
  unlocked: 'Your plan is not locked',
  noPots: 'Your records hold no pot figures',
  notStarted: 'Your plan has not started yet'
});

export function bandWords(b) {
  if (!b) return null;
  if (b.verdict === 'start') return 'The plan has only just begun, so there is no range to set today\'s figures against yet.';
  if (b.verdict === 'not-open') return 'The plan\'s range has not opened up yet: its bad and middle lines are still the same figure.';
  if (b.verdict === 'gilts-held-to-pay') return b.heldDiffers ? 'Your plan’s ladder is read against its schedule of payments, not a range of pots: the plan document shows where each of its rungs stands. What you hold is not that ladder alone (below).' : 'A ladder held to pay is read against its schedule of payments, not a range of pots: the plan document shows where each rung stands.';
  if (b.verdict !== 'band') return null;
  const since = b.pricesSince ? ' in the prices of ' + monthWords(b.pricesSince) : '';
  const range = rounded(b.p10) + ' to ' + rounded(b.p90) + since + ', middle ' + rounded(b.p50);
  if (b.where === 'within') return 'That is within the range the plan expected for this point (' + range + ').';
  return 'That is about ' + rounded(b.by) + (b.where === 'above' ? ' above' : ' below') + ' the range the plan expected for this point (' + range + ').';
}

const SAVER_BAND = (band) => (/below p10|below the cautious/.test(band) ? 'below' : /above p90|above the strong/.test(band) ? 'above' : band === 'start' ? 'start' : 'within');

/**
 * A fixed-interest gilt on the list ending before the plan's first rung year (HeldForTest `fromList.forCash`): counted with the cash
 * for the cash years, and the payments before the day it ends come from what else is held — never "cash from the day it ends"
 * where the test counts it with the cash from the start.
 */
function forCashWords(FL) {
  const G = Array.isArray(FL.forCash) ? FL.forCash : [];
  const one = G.length === 1 ? G[0] : null;
  return (one ? 'A fixed-interest gilt on your list that ends before your plan’s first rung year is' : 'Fixed-interest gilts on your list that end before your plan’s first rung year are') + ' counted with your cash for the years before your first gilt pays, at what ' + (one ? 'it is' : 'they are') + ' worth today (' + pounds(FL.cashYearsStart != null ? FL.cashYearsStart : FL.cashYears) + (FL.cashYearsStart != null && FL.cashYears - FL.cashYearsStart >= 0.5 ? '; with ' + (one ? 'its' : 'their') + ' interest ' + (one ? 'it pays ' : 'they pay ') + pounds(FL.cashYears) + ', the rest coming into your cash in the year it is paid' : '') + ')'
    + (one ? ': ' + one.name + ' ends on ' + dayWords(one.ends) + ', and payments before that day come from what else you hold.' : G.length ? ': ' + G.map((g) => g.name + ' ends on ' + dayWords(g.ends)).join('; ') + '. Payments before each day come from what else you hold.' : '.');
}

/** An ISA the plan keeps aside, said beside its figure: it is held, and the plan does not draw it. */
export const KEPT_ASIDE = ', kept aside: your plan does not draw it';

function whereSection(rv) {
  const text = figuresLead(rv);
  if (!text) return '';
  let h = lead(text, ' data-rv-figures="1"');
  const F = rv.figures;
  // (G) an ISA the test counts from the list, where the row would say the plan's figure: the list's figure, said so
  const L = rv.isaFromList && +rv.isaFromList.amount >= 0 ? rv.isaFromList : null;
  const planFig = (x) => !x.month && (F.from === 'plan' || x.source === 'plan');
  const listIsa = (x) => !!L && x.key === 'isa' && planFig(x);
  const total = F.total + F.pots.reduce((t, x) => t + (listIsa(x) ? L.amount - x.value : 0), 0);
  h += table(['Pot', 'Value', 'As of'], [...F.pots.map((x) => '<tr><td>' + esc(POT_NAMES[x.key] || x.key) + '</td><td>' + pounds(listIsa(x) ? L.amount : x.value) + '</td><td>' + esc((listIsa(x) ? 'from your list' : x.month ? monthWords(x.month) : (planFig(x) ? 'the plan\'s figure' : 'today')) + (x.keptAside ? KEPT_ASIDE : '')) + '</td></tr>'),
    F.pots.length > 1 ? '<tr class="rv-total"><td>Total</td><td>' + pounds(total) + '</td><td></td></tr>' : '']);
  // the pension by class (7.15.0), where the latest record holds it; (7.27.0) a statement newer than it on a contract way
  if (F.byClass) h += '<p data-rv-byclass="1">' + esc((F.byClass.from ? 'Your pension by class, ' + potsFromWords({ from: F.byClass.from, asOf: F.byClass.asOf }).said + ': ' : 'Your pension by class in ' + monthWords(F.byClass.month) + ': ') + [['shares', 'shares'], ['bonds', 'bonds'], ['cash', 'cash'], ['other', 'other']].filter(([k]) => +F.byClass[k] > 0).map(([k, w]) => w + ' ' + pounds(F.byClass[k])).join(', ') + '.') + '</p>';
  // (7.28.0) the schedule bought up front holds no ladder to set what is held against, so its test cannot be run on what is held
  if (F.byClass && rv.strategyId === 'floor-the-schedule' && (+F.byClass.shares >= 0.5 || +F.byClass.other >= 0.5)) h += '<p data-rv-held-cannot="1">' + esc(HELD_CANNOT) + '</p>';
  const bw = bandWords(rv.band);
  if (bw) h += '<p data-rv-band="' + esc(rv.band.where || rv.band.verdict) + '">' + esc(bw) + '</p>';
  if (rv.taken) {
    const t = rv.taken;
    // (7.32.0) the figure under its one label (src/reading/takenThisYear.js), with what came from the pots and other income
    let s = 'This tax year (' + t.taxYear + ') you have recorded ' + t.recorded + (t.recorded === 1 ? ' month' : ' months') + '. ' + TAKEN_LABELS.income + ': ' + (t.pots != null && t.other != null ? incomeFigureWords({ income: t.drawn, pots: t.pots, other: t.other }) : pounds(t.drawn));
    // (F1) a year set up on the person's own figure: the months set out what they set the year up to take, not the plan
    const O = t.own && Number.isFinite(+t.own.gap) ? t.own : null;
    if (t.said != null) s += Math.abs((+t.drawn || 0) - (+t.said || 0)) < 1 ? (O ? ', as you set this year up to take' : ', the same as the months set out') : ', ' + pounds((+t.drawn || 0) - (+t.said || 0)) + ((+t.drawn || 0) > (+t.said || 0) ? ' more' : ' less') + ' than the ' + pounds(t.said) + (O ? ' you set this year up to take' : ' the months set out');
    if (O) s += '. That is ' + pounds(Math.abs(O.gap)) + ' a month ' + (O.gap > 0 ? 'more' : 'less') + ' than your plan sets out (' + pounds(O.plan) + ' a month before tax)';
    h += '<p data-rv-taken="1">' + esc(s + '.') + '</p>';
  }
  // (7.30.0) what you take from your pension: a quiet line that opens a small form; and, while no block shows the rows, the try
  if (rv.take) h += takeFormHtml(rv);
  if (rv.tryFall && !blockShows(rv)) h += tryFormHtml(rv);
  if (rv.saver) {
    if (rv.saver.monthly > 0) h += '<p data-rv-payin="1">' + esc(payInLine(rv.saver)) + '</p>';
    const P = rv.saver.path;
    if (P) {
      const where = SAVER_BAND(P.band);
      const range = rounded(P.low) + ' to ' + rounded(P.high) + ', middle ' + rounded(P.expected);
      h += '<p data-rv-path="' + where + '">' + esc(where === 'start' ? 'The saving path has only just begun.' : 'Your pots sit ' + (where === 'within' ? 'within' : where) + ' the saving path\'s range for this month (' + range + ').') + '</p>';
    }
  }
  const link = rv.phase === 'saving' ? go('accumulation', '', 'Your saving on the Saving tab') : rv.hasRecords ? go('decision', 'history', 'Your records on the Decision Tool') : go('stress', 'stresssettings', 'The plan\'s figures in Settings');
  return h + factWhereHtml(rv) + link;
}

// ---- 2b. What you hold and what your plan holds (7.27.0) ---------------------------------------------------------------------

/** Whether what is held differs from what the plan holds today (src/services/HeldAgainstPlan.js), on a way that pays by contract. */
const heldDiffersOf = (rv) => !!(rv && rv.heldVsPlan && rv.heldVsPlan.differs);

/** (7.32.0) The link from the block to the card where a locked plan says what it holds today. */
export const HELD_SAY_LINK = 'Not right? You can say what you hold.';

/** The one sentence under the two columns: the page's figures are the plan's (a way that cannot be tested on what is held). */
export const HELD_PLAN_SENTENCE = 'The chance and the figures on this page are worked out on what your plan holds, not on what you hold.';
/** (7.32.0) The same, where the page's figures are worked out on what is held (the test is waiting for, or could not run, the comparison). */
export const HELD_ON_HELD_SENTENCE = 'The chance and the figures on this page are worked out on what you hold.';

/**
 * (F1b) The gilt prices a figure is counted at: the day's, with the date of their real-yield curve, when they are of the day
 * the page is read (`today`, 'YYYY-MM-DD'); else the latest the tool holds, with their date — never "the day's" on a later day.
 */
export function giltPricesWords(asOf, today = null) {
  const a = asOf ? String(asOf).slice(0, 10) : null, t = today ? String(today).slice(0, 10) : null;
  if (a && t && a < t) return 'at the latest gilt prices we hold (' + dayWords(a) + ')';
  return 'at the day’s gilt prices' + (a ? ' (the real-yield curve of ' + dayWords(a) + ')' : '');
}
const pricesOlder = (asOf, today) => !!(asOf && today && String(asOf).slice(0, 10) < String(today).slice(0, 10));

/**
 * Where the plan's column comes from on Pots & Valves or Buckets in order (src/reading/testToday.js `V.plan.pots`): the pension as
 * the plan's own test reads it today, split into the plan's own pots.
 */
export const potsPlanHoldsWords = (P) => 'Today your plan holds your pension as its own test reads it, ' + pounds(P.total) + ', split into its pots the way your plan sets them out. The test on what you hold starts each pot at what you hold instead.';

/** Where the plan's column comes from, in words: its gilts, the cash for its cash years and the money left over, kept in shares or cash. */
export function planHoldsWords(P, today = null, rotationRule = null) {
  if (P && P.pots) return potsPlanHoldsWords(P);
  const day = P.at === 'day';
  const parts = [day ? 'its gilts, ' + pounds(P.gilts) + ' ' + giltPricesWords(P.asOf, today) : 'its gilts at its yield, ' + pounds(P.gilts)];
  if (P.cash >= 0.5) parts.push('the cash for its cash years, ' + pounds(P.cash));
  if (P.left >= 0.5) parts.push('the ' + pounds(P.left) + ' left over, kept in ' + (P.invested ? 'shares' : 'cash'));
  const list = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0];
  // (F1b) a ladder + rotation says its rule for the later years as its plan document does: the gilts it holds today include
  // those years' rungs, sold for shares only if the rule is met
  const rule = rotationRule ? ' ' + rotationRule : '';
  if (day) return 'Today your plan holds ' + list + '.' + rule + ' Its gilts are counted at ' + (pricesOlder(P.asOf, today) ? 'those prices' : 'the day’s prices') + ', as a platform shows yours, so a move in gilt prices alone shows no difference here.';
  return 'Today your plan holds ' + list + '.' + rule + ' A platform shows gilts at the day’s price, so the two can differ even when you hold the plan’s gilts.';
}

/** (7.30.0) Whether the block of rows shows: what is held differs, or what is taken is tested, or a try is run. */
export function blockShows(rv) {
  if (heldDiffersOf(rv)) return true;
  const T = rv && rv.heldTest;
  return !!(T && (T.takeAsked || T.fallAsked || T.take || T.fall));
}

/** (7.30.0) The section's title: 7.28.0's where what is held differs, else what the rows test. */
export function heldTitleOf(rv) {
  if (heldDiffersOf(rv)) return 'What you hold and what your plan holds';
  const T = rv && rv.heldTest;
  return T && (T.take || T.takeAsked) ? TAKE_TITLE : FALL_TITLE;
}

export function heldSection(rv) {
  const V = rv && rv.heldVsPlan;
  if (!V || !V.differs) return saidSection(rv);
  // (7.32.0) where the test is on what is held, the plan's gilts at the day's prices: like for like with what a platform shows
  const P = V.planDay || V.plan;
  const rows = [['bonds', 'Gilts and bonds'], ['cash', 'Cash'], ['shares', 'Shares'], ['other', 'Other']]
    .filter(([k]) => P.amounts[k] >= 0.5 || V.held.amounts[k] >= 0.5)
    .map(([k, w]) => '<tr data-rv-held-row="' + k + '"><td>' + esc(w) + '</td><td>' + pounds(P.amounts[k]) + '</td><td>' + pounds(V.held.amounts[k]) + '</td></tr>');
  rows.push('<tr class="rv-total"><td>Total</td><td>' + pounds(P.total) + '</td><td>' + pounds(V.held.total) + '</td></tr>');
  const when = V.held.asOf ? potsFromWords({ from: V.held.from, asOf: V.held.asOf }).said : '';
  let h = lead('What you hold differs from what your plan holds today' + (when ? ' (what you hold is ' + when + ')' : '') + '.', ' data-rv-held="1"');
  h += table(['', 'Your plan holds today', 'You hold'], rows, ' data-rv-held-table="1"');
  h += '<p class="hint">' + esc(planHoldsWords(P, rv.today, rv.rotationRule)) + '</p>';
  // (holdings as held) the person's own list, folded, with the way to Moving where it can be changed
  if (rv.holdings && !V.pots) h += heldListFoldedHtml(rv.heldList, rv.holdings);
  // (7.32.0) a locked plan that is not closed: the card "What you hold today" on Stress tester → Settings (src/ui/heldSayUi.js)
  if (rv.facts && rv.facts.canPutRight) h += '<p class="rv-noprint rv-fact-link" style="margin:4px 0 0;"><a href="#" class="rv-fact-link" data-held-link="1" data-on-click="openHeldCard(); return false;">' + esc(HELD_SAY_LINK) + '</a></p>';
  // (7.28.0) on a gilt ladder plan, the test run a second time on what is held, beside the plan's own (src/ui/heldTest.js)
  const T = rv.heldTest;
  if (T && T.state === 'done' && T.plan && T.held) return h + heldTestHtml(T, rv.tryFall ? tryFormHtml(rv) : '', rv.today);
  if (T && T.state === 'working') h += working(T.workingText || HELD_WORKING);
  h += '<p data-rv-held-sentence="1">' + esc(rv.onHeld ? HELD_ON_HELD_SENTENCE : HELD_PLAN_SENTENCE) + '</p>';
  if (T && T.state === 'no' && T.no === 'wayNotHeld') h += '<p data-rv-held-cannot="1">' + esc(HELD_CANNOT) + '</p>';
  return h;
}

/** (7.30.0) The block where what is held does not differ: what is taken, or a try, tested beside the plan's own row. */
function saidSection(rv) {
  if (!blockShows(rv)) return '';
  const T = rv.heldTest;
  const take = !!(T && (T.take || T.takeAsked));
  let h = lead(take ? TAKE_LEAD : FALL_LEAD, ' data-rv-said="1"');
  if (T && T.state === 'done' && T.plan && (T.take || T.fall)) return h + heldTestHtml(T, rv.tryFall ? tryFormHtml(rv) : '', rv.today);
  if (T && T.state === 'working') h += working(T.workingText || TAKE_WORKING);
  if (T && T.state === 'failed') h += '<p class="hint">' + esc(ROW_FAILED) + '</p>';
  return h + (rv.tryFall ? tryFormHtml(rv) : '');
}

// ---- 2c. The test on what you hold (7.28.0) ----------------------------------------------------------------------------------

/** The words of the test on what is held: every line the block can show, so the tests can hold them. */
export const HELD_WORKING = 'Setting what you hold beside what your plan holds…';
export const HELD_CANNOT = 'This way of drawing cannot be tested on what you hold yet.';
export const HELD_REST_SENTENCE = 'The rest of this page is worked out on what you hold.';
/**
 * The rows (7.32.0): the answer first — what you hold (`held`), or, where what is held cannot be read, what the plan holds
 * (`own`) — then the comparison (`plan`): the same test if what you hold were what your plan holds.
 */
export const HELD_ROWS = Object.freeze({ held: 'As you hold it', plan: 'If you held what your plan holds', own: 'As your plan holds it' });
export const HELD_COUNTED_HEAD = 'How what you hold was counted';
/** Where the gilts are counted from their worth against the ladder's cost: a platform's price moves with interest rates, so the person can say what each rung pays instead. */
export const HELD_TYPE_RUNGS = ' If only their price has moved, you can type what each rung will pay on Moving, and they are counted from that.';
/** The choice of how other holdings are counted: its words and its order (services/HeldForTest.js OTHER_AS). */
export const OTHER_AS_WORDS = Object.freeze({ gold: 'like gold', singleCompany: 'like one company’s shares', veryVolatile: 'very volatile' });
/** The same on Pots & Valves and Buckets in order, where the first choice is the way's own pot of diversifiers. */
export const OTHER_AS_WORDS_POTS = Object.freeze({ ...OTHER_AS_WORDS, gold: 'as diversifiers' });
const otherAsWordsOf = (T) => (T && T.pots ? OTHER_AS_WORDS_POTS : OTHER_AS_WORDS);

/** (pot ways) The lines that say how the pots held were counted, by `said` key; the first by way. */
export const POTS_COUNTED = Object.freeze({
  potsAsHeld: 'Your pension’s pots start as you hold them. Your plan’s own floors and cash target stay as it sets them, and its rules move money between the pots from there.',
  potsAsHeldBuckets: 'Your pension’s pots start as you hold them and are drawn in your plan’s order, cash first and shares last. Shares that grow well above where they start refill bonds, and bonds refill cash, as your plan sets out.',
  giltsAsBonds: 'Gilts and other bonds you hold are counted in the bonds pot: this way of drawing holds no ladder.',
  otherAsDiversifiers: 'Other holdings are counted as diversifiers (gold and trend funds), in a pot of their own.',
  ownInSharesPot: 'They sit in your shares pot and are drawn and moved with it.',
  isaAsPlanned: 'Your ISA and any taxable account are counted as your plan has them.'
});

/** A tax year as the pages write it: 2027/28. */
const taxYearText = (Y) => Y + '/' + String(Y + 1).slice(2);
const pctFig = (v) => Math.round(v * 1000) / 10 + '%';

/** One side's count in the table: "983 of 1,000 (98.3%)". A side with one future (fixed sums) counts as every future of the other side. */
function countCell(S, futures) {
  const n = S.one ? (S.short ? 0 : futures) : S.full;
  const of = S.one ? futures : S.futures;
  return n0(n) + ' of ' + n0(of) + ' (' + pc(of > 0 ? 100 * n / of : 0) + ')';
}

/** The futures that fall short on a side, counted out of `futures` (a side with one future: none or all of them). */
export const shortOutOf = (S, futures) => (S.one ? (S.short ? futures : 0) : S.short);

/** The sentence reading the two counts: the answer (as you hold it), then the comparison. */
export function heldCountSentence(T) {
  const F = T.held.futures;
  const d = shortOutOf(T.plan, F) - shortOutOf(T.held, F);
  if (d === 0) return 'If you held what your plan holds, the same number of futures would pay in full.';
  const n = Math.abs(d);
  return 'If you held what your plan holds, ' + n0(n) + ' ' + (d > 0 ? 'more' : 'fewer') + (n === 1 ? ' future in ' : ' futures in ') + n0(F) + ' would fall short than as you hold it.';
}

/** When the futures that fall short as held first do so: the earliest tax year and the one by which half have. '' when none. */
export function heldWhenSentence(T) {
  const H = T.held;
  const list = Array.isArray(H.failYears) ? H.failYears : [];
  const total = list.reduce((t, x) => t + x.n, 0);
  if (!(total > 0)) return '';
  const first = list[0].taxYear;
  if (total === 1) return 'The one future that falls short as you hold it first falls short in ' + taxYearText(first) + '.';
  let seen = 0, half = first;
  for (const x of list) { seen += x.n; if (seen * 2 >= total) { half = x.taxYear; break; } }
  const lead = 'Of the ' + n0(total) + ' futures that fall short as you hold it, ';
  return half === first ? lead + 'half or more first fall short in ' + taxYearText(first) + ', the earliest year any does.'
    : lead + 'the earliest first falls short in ' + taxYearText(first) + ', and half have fallen short by ' + taxYearText(half) + '.';
}

/** The kinds held outside the ladder, in the order they pay a year the ladder does not (the engine's default). */
function orderWords(T, outside) {
  const o = outside || {};
  const kinds = [['cash', 'your cash'], ['bonds', 'your bonds outside the ladder'], ['own', 'your other holdings'], ['shares', 'your shares']]
    .filter(([k]) => (k === 'own' ? Array.isArray(o.own) && o.own.length : +o[k] > 0)).map(([, w]) => w);
  if (!kinds.length) return null;
  if (kinds.length === 1) return 'A year your gilts do not pay is paid from ' + kinds[0] + '.';
  return 'A year your gilts do not pay is paid from ' + kinds[0] + ' first, then from ' + kinds.slice(1, -1).map((w) => w + ', then from ').join('') + kinds[kinds.length - 1] + '.';
}

/** (7.32.0) What the gilts held were set against: the plan's ladder at the day's prices (with their date), or at its own yield. */
export function giltsValuedWords(G, today = null) {
  if (G.at === 'day' && pricesOlder(G.asOf, today)) return 'Your gilts, ' + pounds(G.held) + ', were set against what your plan’s ladder for the years left is worth ' + giltPricesWords(G.asOf, today) + ', ' + pounds(G.plan) + ', so a move in gilt prices alone does not count as gilts missing.';
  if (G.at === 'day') return 'Your gilts, ' + pounds(G.held) + ', were set against what your plan’s ladder for the years left is worth at the day’s gilt prices, ' + pounds(G.plan) + ' (the real-yield curve of ' + dayWords(G.asOf) + '), so a move in gilt prices alone does not count as gilts missing.';
  return 'Your gilts, ' + pounds(G.held) + ', were set against what your plan’s ladder for the years left costs at the yield your plan keeps, ' + pounds(G.plan) + ': the day’s gilt prices could not be read, so a move in gilt prices can show as gilts missing or over.';
}

/** (holdings as held) The gilts counted from the person's own list, in one sentence. */
export const GILTS_FROM_LIST = 'Your gilts are counted from your list: each pays its interest in the years it is paid, and what it repays for the first tax year that starts after it ends (not before your plan’s first rung year), what it repays above that year’s need carried on as cash.';
/** The words for each way a line can be counted (HoldingsRecord.COUNT_AS). */
export const COUNT_AS_WORDS = Object.freeze({ shares: 'like shares in the world as a whole', singleCompany: 'like one company’s shares', veryVolatile: 'as very volatile', gold: 'like gold' });
/** "Your shares and other holdings are counted as you said: £x like shares …; £y like one company’s shares." */
export function countedAsWords(groups) {
  const parts = Object.keys(COUNT_AS_WORDS).filter((k) => +groups[k] >= 0.5).map((k) => pounds(groups[k]) + ' ' + COUNT_AS_WORDS[k]);
  return 'Your shares and other holdings are counted as you said on your list: ' + parts.join('; ') + '.';
}

/** One plain line for each thing assumed: the mapping's `said`, then the run's `assumes`. */
export function heldCountedLines(T, today = null) {
  const said = new Set(T.said || []), as = new Set(T.assumes || []);
  const out = [];
  if (T.pots) {
    if (said.has('potsAsHeld')) out.push({ k: 'potsAsHeld', text: T.way === 'buckets-in-order' ? POTS_COUNTED.potsAsHeldBuckets : POTS_COUNTED.potsAsHeld });
    if (said.has('giltsAsBonds')) out.push({ k: 'giltsAsBonds', text: POTS_COUNTED.giltsAsBonds });
    if (said.has('otherAsDiversifiers')) out.push({ k: 'otherAs', text: POTS_COUNTED.otherAsDiversifiers });
    if (as.has('ownByFigures')) out.push({ k: 'otherAs', text: 'Other holdings are counted ' + (T.otherAs === 'veryVolatile' ? 'as ' : '') + (OTHER_AS_WORDS[T.otherAs] || OTHER_AS_WORDS.gold) + '.' + (as.has('ownInSharesPot') ? ' ' + POTS_COUNTED.ownInSharesPot : '') });
    if (said.has('isaAsPlanned')) out.push({ k: 'isaAsPlanned', text: POTS_COUNTED.isaAsPlanned });
    return out;
  }
  if (said.has('rungsTyped')) out.push({ k: 'rungsTyped', text: 'A year you typed a rung for on Moving is paid by what you typed for it; every other year is counted as below.' });
  if (said.has('giltsFromList')) out.push({ k: 'giltsFromList', text: GILTS_FROM_LIST });
  const FL = T.fromList || null;
  if (said.has('giltsForCashYears') && FL) out.push({ k: 'giltsForCashYears', text: forCashWords(FL) });
  if (FL && FL.valueBeyond >= 0.5) out.push({ k: 'giltsListBeyond', text: 'Gilts on your list that end after your plan does (' + pounds(FL.valueBeyond) + ' today) are counted in your plan’s last year, as money left at the end: never spent before.' });
  if (FL && FL.valueOutside >= 0.5) out.push({ k: 'giltsListOutside', text: 'Gilts on your list that have ended, or are not on the public list of gilts (' + pounds(FL.valueOutside) + ') are counted at their value with your bonds outside the ladder.' });
  // the record's bonds above the list's gilts: within the margin, a platform's prices against ours; beyond it, bonds outside
  const over = FL ? Math.max(0, (+FL.recordBonds || 0) - (+FL.valueGilts || 0)) : 0;
  if (FL && (+FL.atOtherPrices || 0) >= 0.5) out.push({ k: 'giltsAtOtherPrices', text: 'Your record says ' + pounds(FL.recordBonds) + ' in gilts and bonds, ' + pounds(FL.atOtherPrices) + ' more than your list’s gilts at the gilt prices we hold: every bond on your list is a gilt, so that is a difference in prices, not more bonds, and it is not counted apart.' });
  else if (FL && over >= 0.5) out.push({ k: 'recordOverList', text: 'Your record says ' + pounds(FL.recordBonds) + ' in gilts and bonds, ' + pounds(over) + ' more than your list’s gilts: that is counted as bonds outside the ladder.' });
  if (said.has('giltsListOverRecord') && FL) out.push({ k: 'giltsListOverRecord', text: 'Your list’s gilts come to ' + pounds(FL.valueGilts) + ' today; your record says ' + pounds(FL.recordBonds) + ' in gilts and bonds. The test counts the list’s gilts.' });
  if (said.has('listDiffersFromRecord') && FL) out.push({ k: 'listDiffersFromRecord', text: 'Your list’s pension lines come to ' + pounds(FL.listedTotal) + '; your record says your pension is ' + pounds(FL.recordTotal) + '. Cash, shares and other holdings are counted at the record’s figures.' });
  if (said.has('countedAsSaid') && T.groups) out.push({ k: 'countedAsSaid', text: countedAsWords(T.groups) });
  if (said.has('giltsAsPlanLadder')) out.push({ k: 'giltsAsPlanLadder', text: 'Your gilts are counted as your plan’s ladder: they pay the years it pays.' });
  if (said.has('giltsShareOfLadder')) {
    const p = Math.round((+T.ladderShare || 0) * 100);
    out.push({ k: 'giltsShareOfLadder', text: 'Your gilts come to ' + p + '% of what your plan’s ladder costs today, so each of its years is counted as paying ' + p + '%.' + HELD_TYPE_RUNGS });
  }
  // (H) with totals only, the gilts' value above the ladder's cost is counted as money that can be spent now: said plainly
  if (said.has('giltsOverLadder')) {
    const over = T.gilts ? Math.max(0, (+T.gilts.held || 0) - (+T.gilts.plan || 0)) : 0;
    out.push({ k: 'giltsOverLadder', text: 'Your gilts are counted as your plan’s ladder, and what they come to above its cost today' + (over >= 0.5 ? ' (' + pounds(over) + ')' : '') + ' as bonds outside it: money that can be spent now, from the years your plan pays from its cash, before any shares are sold. A gilt’s money comes in the years it pays; a list of your gilts, line by line, on Moving, lets each be counted in those years.' + HELD_TYPE_RUNGS });
  }
  // (7.32.0) which value of the plan's ladder the gilts were set against, and the date of the tool's prices
  if (T.gilts && !said.has('giltsFromList')) out.push({ k: 'giltsValuedAt', text: giltsValuedWords(T.gilts, today) });
  if (T.cashYears) out.push({ k: 'cashYears', text: 'The years before your first gilt pays, which your plan set cash aside for, are paid from your money outside the ladder, as any year your gilts do not pay.' });
  if (as.has('ladderYearsOutsidePlan')) out.push({ k: 'ladderYearsOutsidePlan', text: 'Rungs for years before this tax year or after your plan ends are left out.' });
  if (as.has('rungSurplusToCash')) out.push({ k: 'rungSurplusToCash', text: 'A year your gilts pay more than it needs puts the rest in cash.' });
  if (as.has('cashHoldsValue')) out.push({ k: 'cashHoldsValue', text: 'Cash keeps its value against prices.' });
  if (as.has('bondsHoldValue')) out.push({ k: 'bondsHoldValue', text: 'Bonds outside the ladder keep their value against prices.' });
  if (as.has('sharesOnShareSeries')) out.push({ k: 'sharesOnShareSeries', text: 'Shares follow the same futures as the rest of the test, after charges.' });
  if (as.has('drawnMonthly')) { const w = orderWords(T, T.outside); if (w) out.push({ k: 'drawnMonthly', text: w }); }
  if (as.has('laterYearsPay')) out.push({ k: 'laterYearsPay', text: ASSUMES.laterYearsPay });
  // (holdings as held) where the list says how each holding is counted, that is said above and the one choice is not offered
  if (as.has('ownByFigures') && !said.has('countedAsSaid')) out.push({ k: 'otherAs', text: 'Other holdings are counted ' + (T.otherAs === 'veryVolatile' ? 'as ' : '') + (OTHER_AS_WORDS[T.otherAs] || OTHER_AS_WORDS.gold) + '.' });
  if (said.has('rotationAsWay')) out.push({ k: 'rotationAsWay', text: 'Your plan’s rotation rule is applied to the gilts you hold.' });
  if (said.has('isaAsPlanned')) out.push({ k: 'isaAsPlanned', text: 'Your ISA is counted as your plan has it.' });
  if (said.has('isaFromList') && T.isaFromList) { const I = T.isaFromList; out.push({ k: 'isaFromList', text: 'Your ISA, ' + pounds(I.amount) + (Math.abs(I.amount - I.list) >= 0.5 ? ' (your latest figure; your list says ' + pounds(I.list) + ')' : ' (from your list)') + ', is counted as your list holds it, each line as the list says' + (Math.abs(I.plan - I.amount) >= 0.5 ? ', not as your plan’s figure of ' + pounds(I.plan) : '') + '. It is spent when your plan spends it.' }); }
  return out;
}

/** The three ways other holdings can be counted, each with its figures, as a list in a <details> (stated nowhere else). */
function otherAsDetails(T = null) {
  const words = otherAsWordsOf(T);
  const f = (k) => {
    if (T && T.pots && k === 'gold') return esc(words.gold.replace(/^./, (c) => c.toUpperCase())) + ': counted as the test counts a pot of gold and trend funds, with futures of its own.';
    const P = OWN_PRESETS[k]; return esc(words[k].replace(/^./, (c) => c.toUpperCase())) + ': grows ' + pctFig(P.growth) + ' a year after prices on average, its value swings by about ' + pctFig(P.swings) + ' in a typical year, ' + (P.link >= 0.4 ? 'and it tends to move with shares' : P.link >= 0.2 ? 'and it moves a little with shares' : 'and it hardly moves with shares') + '.';
  };
  return '<details class="rv-otheras" data-rv-held-presets="1"><summary>What each choice assumes</summary><ul class="rv-list">' + OTHER_AS.map((k) => '<li>' + f(k) + '</li>').join('') + '</ul><p class="hint">' + esc('These are our assumptions, set on ' + dayWords(OWN_PRESETS_AS_OF) + ', for kinds of holding, not any one of them. None is given more growth than shares in the world as a whole.') + '</p></details>';
}

/** The choice of how other holdings are counted: three buttons, the one in use pressed (a try: nothing is saved). */
function otherAsChoice(T) {
  return '<p class="rv-noprint" data-rv-held-otheras="1">' + esc('You can see it counted another way: ') + OTHER_AS.map((k) => '<button type="button" class="secondary" aria-pressed="' + (k === T.otherAs ? 'true' : 'false') + '" data-rv-otheras="' + k + '" data-on-click="reviewOtherAs(\'' + k + '\')">' + esc(otherAsWordsOf(T)[k]) + '</button>').join(' ') + '</p>';
}

/**
 * The comparison: the rows (as your plan holds it; as you hold it today, where it differs; what you take, where it is said; after
 * a fall, where a try is run), the sentences, when the futures fall short, what was counted and how, then the page's sentence.
 * `tryHtml` (7.30.0): the try's line, drawn under the rows.
 */
export function heldTestHtml(T, tryHtml = '', today = null) {
  const K = T.take || null, Fa = T.fall || null;
  const sides = [T.held, K && K.side, Fa && Fa.side].filter(Boolean);
  const F = (sides.find((S) => !S.one) || sides[0] || T.plan).futures;
  const age = (sides[0] && sides[0].endAge) || T.plan.endAge;
  const left = (S) => (S.left ? rounded(S.left.middle) : '—');
  const rowList = [...(T.held ? [['held', T.held, HELD_ROWS.held], ['plan', T.plan, HELD_ROWS.plan]] : [['plan', T.plan, T.onHeld ? HELD_ROWS.held : HELD_ROWS.own]]), ...(K ? [['take', K.side, takeRowLabel(K)]] : [])];
  // the try's row follows the row it was run over: with an amount kept that is the page's answer (the first row), not the
  // plan's-amounts row
  if (Fa) rowList.splice(K && K.planAmounts ? 1 : rowList.length, 0, ['fall', Fa.side, fallRowLabel(Fa)]);
  const rows = rowList.map(([k, S, label]) => '<tr data-rv-held-test-row="' + k + '"><td>' + esc(label) + '</td><td>' + esc(countCell(S, F)) + '</td><td>' + esc(left(S)) + '</td></tr>');
  let h = table(['', 'Paid in full to ' + age, 'Left at ' + age + ', middle future'], rows, ' data-rv-held-test="1"');
  if (T.held && T.plan.one) h += '<p class="hint">' + esc('If you held what your plan holds, nothing would move with markets, so every future would be the same.') + '</p>';
  else if (!T.held && T.plan.one) h += '<p class="hint">' + esc((T.onHeld ? 'As you hold it' : 'As your plan holds it') + ', nothing moves with markets, so every future is the same.') + '</p>';
  if (T.held) {
    h += '<p data-rv-held-count="1">' + esc(heldCountSentence(T)) + '</p>';
    const when = heldWhenSentence(T);
    if (when) h += '<p data-rv-held-when="1">' + esc(when) + '</p>';
  }
  if (K) {
    h += '<p data-rv-take-count="1">' + esc(takeCountSentence(T, F)) + '</p>';
    const when = whenSentenceOf(K.side, K.planAmounts ? 'taking what your plan sets out' : K.differs ? 'as you hold it and take it' : 'taking it');
    if (when) h += '<p data-rv-take-when="1">' + esc(when) + '</p>';
    h += '<p data-rv-take-beside="1">' + esc(takeBesideSentence(K)) + '</p>';
  }
  if (Fa) {
    h += '<p data-rv-fall-count="1">' + esc(fallCountSentence(T, F)) + '</p>';
    h += '<p data-rv-fall-does="1">' + esc(fallDoesSentence(Fa, F)) + '</p>';
    if (Fa.rotation) h += '<p data-rv-fall-rule="1">' + esc(FALL_RULE_LINE) + '</p>';
  }
  const lines = [...heldCountedLines(T, today), ...takeCountedLines(T)];
  if (lines.length) {
    h += '<h3 class="rv-sub">' + esc(K || Fa ? COUNTED_HEAD : HELD_COUNTED_HEAD) + '</h3><ul class="rv-list" data-rv-held-counted="1">' + lines.map((l) => '<li data-rv-counted="' + esc(l.k) + '">' + esc(l.text) + '</li>').join('') + '</ul>';
    if (T.hasOther && !T.groups && !(Array.isArray(T.said) && T.said.includes('countedAsSaid'))) h += otherAsChoice(T) + otherAsDetails(T);   // (holdings as held) not where the list says how each is counted
  }
  h += tryHtml;
  if (T.rerunning) h += working(T.workingText || HELD_WORKING);
  if (T.held || T.onHeld) h += '<p data-rv-held-sentence="1">' + esc(HELD_REST_SENTENCE) + '</p>';
  if (K) h += '<p data-rv-take-sentence="1">' + esc(TAKE_REST_SENTENCE) + '</p>';
  return h;
}

// ---- 2d. What you take, and a sale after a fall (7.30.0) ----------------------------------------------------------------------

/** Every line the take form, its rows and the try can show (the tests hold them). */
export const TAKE_LINE = 'What you take from your pension';
export const TAKE_INTRO = 'If you take a different amount from what your plan sets out, you can say what you take and see what it does beside your plan. Nothing in your plan changes.';
export const TAKE_TITLE = 'What you take and what your plan sets out';
export const TAKE_LEAD = 'What you take from your pension, tested beside your plan.';
export const TAKE_WORKING = 'Testing what you take…';
export const TAKE_REST_SENTENCE = 'It takes the amounts your plan sets out, not what you take.';
export const TAKE_BUTTONS = Object.freeze({ test: 'Test this', keep: 'Keep this as what I take', change: 'Change', stop: 'Stop using this' });
export const TAKE_RISES = Object.freeze({ prices: 'rises with prices', none: 'stays the same in pounds' });
/** (F9) the same, said of what you take in a sentence: "…from your pension, the same in pounds each year, until…". */
const TAKE_RISES_SAID = Object.freeze({ prices: 'rising with prices each year', none: 'the same in pounds each year' });
export const TAKE_PROBLEMS = Object.freeze({
  empty: 'Type how much you take a month, in pounds.',
  zero: 'Type an amount above £0.',
  outside: 'Choose a tax year from this one to your plan’s last.'
});
export const TAKE_TESTED = 'Tested below, not kept. If you keep it, it is tested each time you open this page.';
export const TAKE_STOPPED = 'No longer kept: this page tests your plan’s own amounts.';
export const TAKE_SAVE_FAILED = 'It could not be saved just now. Nothing in your plan changed.';
export const ROW_FAILED = 'This could not be tested just now.';
export const COUNTED_HEAD = 'How it was counted';
export const FALL_TITLE = 'A sale after a fall, as a try';
export const FALL_LEAD = 'A sale after a fall, tried beside your plan.';
export const FALL_LINE = 'Try a sale after a fall';
export const FALL_WORKING = 'Trying a sale after a fall…';
export const FALL_TRY_HINT = 'A try: nothing is kept and no rule is set. It is gone when you leave this page.';
export const FALL_RULE_LINE = 'The other rows use your plan’s own rotation rule. The row after a fall uses the rule you chose above in its place.';
export const FALL_FROM_WORDS = Object.freeze({ high: 'their high', start: 'today' });

/** "Kept on 16 December 2026. It is tested each time you open this page." */
export const takeKeptNote = (day) => 'Kept on ' + dayWords(day) + '. It is tested each time you open this page.';

/** "£3,000 a month until 2029/30" (the same in pounds: "£3,000 a month, the same in pounds, until 2029/30"). */
export function takeAmountWords(said) {
  return pounds(said.monthly) + ' a month' + (said.rises === 'none' ? ', the same in pounds,' : '') + ' until ' + taxYearText(said.untilTaxYear);
}

/** The take row's label: as you hold it, or (what is held not differing) as the plan holds it. */
export const TAKE_PLAN_ROW = 'If you took what your plan sets out';
export const takeRowLabel = (K) => (K.planAmounts ? TAKE_PLAN_ROW : (K.differs ? 'As you hold it and take it: ' : K.onHeld ? 'As you hold it, taking ' : 'As your plan holds it, taking ') + takeAmountWords(K.said));

/** The try's rule in words: "shares 30% below their high, the last 5 years sold". */
export const fallRuleWords = (sale) => 'shares ' + sale.fall + '% below ' + (sale.from === 'start' ? 'today’s level' : 'their high') + ', the ladder’s last ' + sale.lastYears + ' years sold';
export const fallRowLabel = (Fa) => '…and after a fall (' + fallRuleWords(Fa.sale) + ')';

/** A side's count against another's: "11 more futures in 1,000 fall short than …" (or the same number pay in full). */
function compareWords(S, base, F, lead, than) {
  const d = shortOutOf(S, F) - shortOutOf(base, F);
  if (d === 0) return lead + ', the same number of futures pay in full.';
  const n = Math.abs(d);
  return lead + ', ' + n0(n) + ' ' + (d > 0 ? 'more' : 'fewer') + (n === 1 ? ' future in ' : ' futures in ') + n0(F) + (n === 1 ? ' falls' : ' fall') + ' short than ' + than + '.';
}

/** The page's answer row (7.32.0): as you hold it where that was tested, else the plan's own; and its words for a comparison. */
const answerSideOf = (T) => T.held || T.plan;
const answerWordsOf = (T) => (T.held || T.onHeld ? 'as you hold it' : 'as your plan holds it');

/** The take row against the page's answer: 7.28.0's sentence, extended. */
export function takeCountSentence(T, F) {
  const K = T.take;
  // an amount kept is the page's answer and this row is the plan's own amounts: said that way round
  if (K.planAmounts) return compareWords(K.side, answerSideOf(T), F, TAKE_PLAN_ROW, 'taking ' + takeAmountWords(K.said));
  return compareWords(K.side, answerSideOf(T), F, 'Taking ' + takeAmountWords(K.said), answerWordsOf(T) + ', taking what your plan sets out');
}

/** The try's row against the row above it. */
export function fallCountSentence(T, F) {
  const Fa = T.fall;
  const above = Fa.over === 'take' ? (T.take.planAmounts ? answerSideOf(T) : T.take.side) : Fa.over === 'held' ? T.held : T.plan;
  return compareWords(Fa.side, above, F, 'After a fall, with the sale', 'without the sale');
}

/** When a side's failing futures first fall short (7.28.0's sentence, for any row). '' when none. */
export function whenSentenceOf(S, how) {
  const list = Array.isArray(S.failYears) ? S.failYears : [];
  const total = list.reduce((t, x) => t + x.n, 0);
  if (!(total > 0)) return '';
  const first = list[0].taxYear;
  if (total === 1) return 'The one future that falls short ' + how + ' first falls short in ' + taxYearText(first) + '.';
  let seen = 0, half = first;
  for (const x of list) { seen += x.n; if (seen * 2 >= total) { half = x.taxYear; break; } }
  const lead = 'Of the ' + n0(total) + ' futures that fall short ' + how + ', ';
  return half === first ? lead + 'half or more first fall short in ' + taxYearText(first) + ', the earliest year any does.'
    : lead + 'the earliest first falls short in ' + taxYearText(first) + ', and half have fallen short by ' + taxYearText(half) + '.';
}

/** The amounts side by side: the plan's (where its run gives it) and the row's. */
export function takeBesideSentence(K) {
  // (the form and what you take) a kept take is what the page's own count runs on: the one sentence every page says it with
  // (src/reading/takeFromPension.js takeCountWords), then the plan's own figure, the row beside it
  const plan = K.planWords ? 'In this tax year, before tax, ' + K.planWords.replace(/^Y/, 'y') : K.planMonthly > 0 ? 'Your plan sets out ' + pounds(K.planMonthly) + ' a month before tax from your pension this tax year' : null;
  const apart = K.apart ? ' ' + K.apart : '';
  if (K.planAmounts) {
    const counted = takeCountWords(K.said);
    if (counted) return counted + (plan ? ' ' + plan + ': the row “' + TAKE_PLAN_ROW + '”.' + apart : '');
  }
  const row = 'this row takes ' + takeAmountWords(K.said) + ', then your plan’s amounts.';
  // (F1b) a ladder locked to pay the year at a figure other than its income step takes (planPrices.ladderStepApartOf): why
  return plan ? plan + '; ' + row + apart : row.replace(/^t/, 'T');
}

/** What the sale does, in one plain sentence (from the run: the years sold, how many futures sell). */
export function fallDoesSentence(Fa, F) {
  const Y = Fa.soldTaxYears || [];
  if (!Y.length) return 'None of your ladder’s years can be sold this way: a rung that pays more than one tax year is sold only whole, so nothing is sold and nothing changes.';
  const years = Y.length === 1 ? 'the rung that pays ' + taxYearText(Y[0]) + ' is' : 'the rungs that pay ' + taxYearText(Y[0]) + ' to ' + taxYearText(Y[Y.length - 1]) + ' are';
  const fall = 'If shares fall ' + Fa.sale.fall + '% from ' + FALL_FROM_WORDS[Fa.sale.from === 'start' ? 'start' : 'high'];
  const often = Fa.triggered != null && F > 1 ? ' In ' + n0(Math.round(Fa.triggered * F)) + ' of ' + n0(F) + ' futures shares fall that far.' : '';
  return fall + ', ' + years + ' sold and the money put in shares: after the sale those years are paid from shares. The sale is never bought back.' + often;
}

/** The lines the draw and the sale add to "How it was counted": from their runs' own `assumes`, worded for a person. */
export function takeCountedLines(T) {
  const out = [];
  const seen = new Set([...(T.assumes || [])]);
  const K = T.take, Fa = T.fall;
  const extra = (list) => (list || []).filter((k) => !seen.has(k) && (seen.add(k), true));
  if (K) {
    const as = new Set(K.assumes || []);
    const more = extra(K.assumes);
    if (as.has('drawInPounds')) {
      out.push({ k: 'drawInPounds', text: 'For the tax years you name, your pension pays what you take, whatever your plan’s steps say; after ' + taxYearText(K.said.untilTaxYear) + ', your plan’s own amounts.' });
      out.push({ k: 'drawOnTop', text: 'Your State Pension and any other income are counted on top of what you take from your pension, as your plan counts them.' });
    }
    if (as.has('drawLevelAt2_5') || as.has('drawLevelByFuture')) {
      out.push({ k: 'drawLevel', text: as.has('drawLevelByFuture') ? 'Kept the same in pounds, it buys less each year, as prices rise in each future.' : 'Kept the same in pounds, it is counted as buying 2.5% less each year: by ' + taxYearText(K.said.untilTaxYear) + ', ' + pounds(K.said.monthly) + ' a month buys what ' + pounds(levelBuysOf(K.said.monthly, K.levelYears || 0)) + ' does today.' });
    }
    if (K.factor > 0 && Math.abs(K.factor - 1) > 0.0005 && (K.pricesWords || K.firstTaxYear)) out.push({ k: 'drawMoney', text: (K.pricesWords ? 'Your plan’s figures are ' + K.pricesWords : 'Your plan counts in the prices of its first tax year (' + taxYearText(K.firstTaxYear) + ')') + ', so ' + pounds(K.said.monthly) + ' a month in today’s money is counted as ' + pounds(K.said.monthly / K.factor) + ' a month in those prices.' });
    if (as.has('lumpInDrawYearsAsCash')) out.push({ k: 'lumpInDrawYearsAsCash', text: 'A lump sum you expect in a year your amount covers is counted as cash you hold from that year.' });
    if (more.includes('rungSurplusToCash')) out.push({ k: 'rungSurplusToCash', text: 'A year your gilts pay more than you take puts the rest in cash.' });
    if (more.includes('drawnMonthly')) { const w = orderWords(T, T.outside); if (w) out.push({ k: 'drawnMonthly', text: w }); }
    if (more.includes('laterYearsPay')) out.push({ k: 'laterYearsPay', text: ASSUMES.laterYearsPay });
  }
  if (Fa) {
    const more = extra(Fa.assumes);
    if (more.includes('sharesOnShareSeries')) out.push({ k: 'sharesOnShareSeries', text: 'Shares follow the same futures as the rest of the test, after charges.' });
    if (more.includes('laterYearsPay')) out.push({ k: 'laterYearsPay', text: ASSUMES.laterYearsPay });
    out.push({ k: 'saleOnFall', text: 'The sale after a fall is a try: it is counted with the rule you chose, and what is sold is never bought back.' });
  }
  return out;
}

/** The take form's tax years in a select, the one chosen marked. */
const yearOptions = (years, chosen) => years.map((Y) => '<option value="' + Y + '"' + (String(Y) === String(chosen) ? ' selected' : '') + '>' + esc(taxYearText(Y)) + '</option>').join('');
const options = (pairs, chosen) => pairs.map(([v, w]) => '<option value="' + esc(v) + '"' + (String(v) === String(chosen) ? ' selected' : '') + '>' + esc(w) + '</option>').join('');
const btn = (words, call, attrs = '') => '<button type="button" class="secondary" data-on-click="' + call + '"' + attrs + '>' + esc(words) + '</button>';

/** The quiet line and its form (rv.take, src/ui/reviewUi.js). */
export function takeFormHtml(rv) {
  const K = rv.take;
  if (!K) return '';
  const kept = K.kept && K.mode !== 'form' ? K.kept : null;
  let inner = '';
  if (kept) {
    inner += '<p data-rv-take-kept="1">' + esc('You take ' + pounds(kept.monthly) + ' a month before tax from your pension, ' + (TAKE_RISES_SAID[kept.rises] || TAKE_RISES[kept.rises]) + ', until the end of tax year ' + taxYearText(kept.untilTaxYear) + '.') + '</p>';
    inner += '<p class="hint" data-rv-take-kept-on="1">' + esc(takeKeptNote(kept.saidOn)) + '</p>';
    inner += '<p class="rv-noprint">' + btn(TAKE_BUTTONS.change, 'reviewTakeChange()', ' data-rv-take-change="1"') + ' ' + btn(TAKE_BUTTONS.stop, 'reviewTakeStop()', ' data-rv-take-stop="1"') + '</p>';
  } else {
    const D = K.draft || {};
    const P = K.problems || {};
    inner += '<p class="hint">' + esc(TAKE_INTRO) + '</p>';
    inner += '<div class="rv-take-form rv-noprint">'
      + '<label class="rv-take-field">£ <input type="text" inputmode="decimal" id="rvTakeMonthly" data-rv-take-input="monthly" value="' + esc(D.monthly ?? '') + '" aria-label="How much you take a month before tax, in pounds"' + (P.monthly ? ' aria-invalid="true" aria-describedby="rvTakeMonthlyProblem"' : '') + ' size="8"> a month before tax</label> '
      + '<select id="rvTakeRises" data-rv-take-input="rises" aria-label="Whether it rises with prices">' + options([['prices', TAKE_RISES.prices], ['none', TAKE_RISES.none]], D.rises || 'prices') + '</select> '
      + '<label class="rv-take-field">until the end of tax year <select id="rvTakeUntil" data-rv-take-input="until"' + (P.until ? ' aria-invalid="true" aria-describedby="rvTakeUntilProblem"' : '') + '>' + yearOptions(K.years || [], D.until ?? (K.years || [])[0]) + '</select></label>'
      + '</div>';
    if (P.monthly) inner += '<p class="notice" id="rvTakeMonthlyProblem" data-rv-take-problem="monthly">' + esc(TAKE_PROBLEMS[P.monthly]) + '</p>';
    if (P.until) inner += '<p class="notice" id="rvTakeUntilProblem" data-rv-take-problem="until">' + esc(TAKE_PROBLEMS[P.until]) + '</p>';
    inner += '<p class="rv-noprint">' + btn(TAKE_BUTTONS.test, 'reviewTakeTest()', ' data-rv-take-test="1"') + ' ' + btn(TAKE_BUTTONS.keep, 'reviewTakeKeep()', ' data-rv-take-keep="1"') + '</p>';
    if (K.testing) inner += '<p class="hint" data-rv-take-tested="1">' + esc(TAKE_TESTED) + '</p>';
  }
  if (K.note) inner += '<p data-rv-take-note="1" role="status">' + esc(K.note) + '</p>';
  return '<details class="rv-take" id="rvTakeBox" data-rv-take="1"' + (K.open ? ' open' : '') + '><summary>' + esc(TAKE_LINE) + '</summary>' + inner + '</details>';
}

/** The try's line and its form (rv.tryFall): only the choices the plan can take. */
export function tryFormHtml(rv) {
  const Y = rv.tryFall;
  if (!Y || !Array.isArray(Y.years) || !Y.years.length) return '';
  const D = Y.draft || {};
  const inner = '<p>' + 'If shares fall by <select id="rvTryFall" aria-label="How far shares fall">' + options(Y.falls.map((f) => [f, f + '%']), D.fall ?? TRY_DEFAULT.fall) + '</select>'
    + ' from <select id="rvTryFrom" aria-label="From where">' + options(Y.from.map((k) => [k, FALL_FROM_WORDS[k]]), D.from || TRY_DEFAULT.from) + '</select>,'
    + ' sell the ladder’s last <select id="rvTryYears" aria-label="How many of the ladder’s last years are sold">' + options(Y.years.map((n) => [n, String(n)]), D.years ?? tryDefaultYearsOf(Y.years)) + '</select> years and put the money in shares. '
    + btn('Try it', 'reviewTryFall()', ' data-rv-try-run="1"') + '</p>'
    + '<p class="hint">' + esc(FALL_TRY_HINT) + '</p>';
  return '<details class="rv-try rv-noprint" id="rvTryBox" data-rv-try="1"' + (Y.open ? ' open' : '') + '><summary>' + esc(FALL_LINE) + '</summary>' + inner + '</details>';
}

/** "In short", one more line when the take row counts differently from the plan's. */
export function takeShortLine(T) {
  if (!T || T.state !== 'done' || !T.plan || !T.take) return null;
  const S = T.take.side;
  const sides = [T.held, S, T.fall && T.fall.side].filter(Boolean);
  const F = (sides.find((x) => !x.one) || S).futures;
  // with an amount kept the page's answer is the count on it, and the take row is the plan's own amounts
  const said = T.take.planAmounts ? answerSideOf(T) : S, set = T.take.planAmounts ? S : answerSideOf(T);
  const a = F - shortOutOf(said, F), b = F - shortOutOf(set, F);
  if (a === b) return null;
  return 'Taking ' + takeAmountWords(T.take.said) + ', your plan pays in full in ' + n0(a) + ' of ' + n0(F) + ' futures; taking what it sets out, ' + n0(b) + '.';
}

/**
 * "In short" (7.32.0): the answer is stated once, and it is the count on what you hold (the page's own test), so no second
 * count is set beside it as a rival. Kept so a caller that asks gets nothing to add.
 */
export function heldShortLine() { return null; }

// ---- 3. What has changed -------------------------------------------------------------------------------------------------

/** "March 2060" / "the 2 months from February to March 2060" / "… from December 2059 to January 2060": `n` months from `from`. */
function takenMonthsWords(from, n) {
  const m = /^(\d{4})-(\d{2})/.exec(String(from || ''));
  if (!m) return n + (n === 1 ? ' month' : ' months');
  const t = +m[1] * 12 + (+m[2] - 1) + n - 1;
  const last = Math.floor(t / 12) + '-' + String((t % 12) + 1).padStart(2, '0');
  if (n === 1) return monthWords(from);
  const a = monthWords(from), b = monthWords(last);
  return 'the ' + n + ' months from ' + (a.slice(-4) === b.slice(-4) ? a.slice(0, -5) : a) + ' to ' + b;
}

export function spanWords(sp, opening) {
  const m = sp.move;
  const what = sp.keys.length > 1 ? 'your pots' : 'your pension';
  const dir = Math.abs(m.moved) < 0.5 ? ' stayed the same' : (m.moved > 0 ? ' rose by ' : ' fell by ') + pounds(m.moved);
  const lines = [opening + ', ' + what + dir + ' (' + pounds(m.from) + ' to ' + pounds(m.to) + ').'];
  if (sp.gaps.length) lines.push(sp.gaps.length + (sp.gaps.length === 1 ? ' month' : ' months') + ' in between ' + (sp.gaps.length === 1 ? 'has' : 'have') + ' no record, so the move is not split into what was taken and what the investments did.');
  // (F9) the months whose taking is counted (WhatsChanged.betweenOf: from the first figure's month up to the month before the
  // second's), named, never "over 0 months"; both figures in one month, no month's taking falls between them
  else lines.push((sp.months > 0 ? pounds(m.taken) + ' was taken out before tax in ' + takenMonthsWords(sp.from, sp.months) : 'Both figures are from ' + monthWords(sp.from) + ', so no month\'s taking falls between them') + '; the investments ' + (m.investments >= 0 ? 'added ' : 'took away ') + pounds(m.investments) + ', after charges' + (m.paidIn > 0 ? ' and the ' + pounds(m.paidIn) + ' paid in.' : ' (your records do not keep money paid in, so any you added is counted in this).'));
  if (sp.prices && sp.prices.months > 0) lines.push('Prices rose about ' + d1(sp.prices.pct) + '% over those months (' + (sp.prices.entered === sp.prices.months ? 'on the price rise you entered for each tax year' : sp.prices.entered > 0 ? 'partly on the price rise you entered, partly on the plan\'s assumption' : 'on the plan\'s assumption') + ').');
  return lines;
}

/** "markets, charges and anything not recorded added £2,600." / "… took £4,350 off." */
const restWords = (rest) => (Math.abs(rest || 0) < 0.5 ? 'markets, charges and anything not recorded made no difference.' : 'markets, charges and anything not recorded ' + (rest > 0 ? 'added ' + pounds(rest) + '.' : 'took ' + pounds(rest) + ' off.'));

/** A gilt ladder held to pay (its band reading, or the way itself): its worth on a day is not what it pays. */
const heldLadder = (rv) => !!(rv && ((rv.band && rv.band.verdict === 'gilts-held-to-pay') || rv.strategyId === 'full-il-gilt'));

function changedSection(rv) {
  const C = rv.changed || {};
  const blocks = [];
  let first = null;
  if (C.record && C.record.move) {
    const L = spanWords(C.record, 'Between your records for ' + monthWords(C.record.from) + ' and ' + monthWords(C.record.to));
    first = first || L[0];
    blocks.push(L.map((t, i) => (i === 0 && blocks.length === 0 ? null : '<p>' + esc(t) + '</p>')).filter(Boolean).join(''));
  }
  if (C.lock && C.lock.move) {
    const L = spanWords(C.lock, 'Since the plan was locked on ' + dayWords(C.lock.lockedOn));
    if (!first) { first = L[0]; blocks.push(L.slice(1).map((t) => '<p>' + esc(t) + '</p>').join('')); }
    else blocks.push(L.map((t) => '<p>' + esc(t) + '</p>').join(''));
  }
  // a ladder held to pay, once its move is split: what its gilts are worth on a day is not what it pays
  const split = [C.record, C.lock].some((sp) => sp && sp.move && !sp.gaps.length);
  if (split && heldLadder(rv)) blocks.push('<p data-rv-ladder-held="1">' + esc(heldDiffersOf(rv) ? 'Your plan’s ladder, held to its end dates, pays the same whatever its gilts are worth on a given day; what you hold is not that ladder alone.' : 'A ladder held to its end dates pays the same whatever its gilts are worth on a given day.') + '</p>');
  if (C.saver) {
    const S = C.saver;
    const moved = S.toPot - S.fromPot;
    const rec = S.kind === 'records';
    const t0 = (rec ? 'Between your pot records for ' + monthWords(S.from) + ' and ' + monthWords(S.to) : 'Between your check-ins of ' + dayWords(S.from) + ' and ' + dayWords(S.to)) + ', your ' + (S.isaCounted ? 'pots' : 'pension') + (Math.abs(moved) < 0.5 ? ' stayed the same' : (moved > 0 ? ' rose by ' : ' fell by ') + pounds(moved)) + ' (' + pounds(S.fromPot) + ' to ' + pounds(S.toPot) + ').';
    const t1 = rec
      ? (S.paidAssumed == null ? '' : 'Taking what goes in each month as the plan says, ' + pounds(S.paidAssumed) + ' went in over ' + S.months + (S.months === 1 ? ' month' : ' months') + '; ' + restWords(S.rest))
      : pounds(S.paidPension + (S.paidSavings || 0)) + ' was paid in as recorded; ' + restWords(S.rest);
    if (!first) { first = t0; if (t1) blocks.push('<p>' + esc(t1) + '</p>'); } else blocks.push('<p>' + esc(t0) + '</p>' + (t1 ? '<p>' + esc(t1) + '</p>' : ''));
  }
  for (const c of C.plan || []) {
    let t = '';
    if (c.id === 'strategy') t = (c.on ? 'Since ' + dayWords(c.on) + ' the plan draws by ' : 'The plan draws by ') + (rv.names && rv.names[c.now] || c.now) + '; it was locked with ' + (rv.names && rv.names[c.was] || c.was) + '.';
    if (c.id === 'mix') t = (c.on ? 'Since ' + dayWords(c.on) + ' your mix is ' : 'Your mix is ') + mixText(c.now) + '; it was locked with ' + mixText(c.was) + '.';
    if (c.id === 'year') t = 'This tax year (' + c.year + ') was set up at ' + pounds(c.setUpYear) + ' a year before tax; the plan now says ' + pounds(c.planYear) + '. Each month still takes ' + pounds(c.monthly) + ' before tax until the year is set up again, which you can do on Tax Years.';
    if (!t) continue;
    if (!first) first = t; else blocks.push('<p>' + esc(t) + '</p>');
  }
  // nothing recorded to compare and nothing changed: the section is left out
  if (!first) return '';
  const due = (rv.comingUp || []).length;
  let h = lead(first, ' data-rv-changed="1"') + blocks.join('');
  if (due) h += '<p>' + esc(due === 1 ? 'One date from your plan falls in the next twelve months; it is listed under Coming up.' : due + ' dates from your plan fall in the next twelve months; they are listed under Coming up.') + '</p>';
  return h + (rv.hasRecords ? go('decision', 'history', 'Your records on the Decision Tool') : rv.phase === 'saving' ? go('accumulation', '', 'Your check-ins on the Saving tab') : '');
}

// ---- 4. Will it last? ----------------------------------------------------------------------------------------------------

/** A test with one future (a way of drawing that pays fixed sums, as a gilt ladder): paid in full or not, never a range. */
export const oneFuture = (rv) => !!(rv && rv.lasts && rv.lasts.futures === 1);
const fullOrShort = (c) => (c >= 99.95 ? 'Paid in full' : 'Falls short');
/** A chance as the page says it: a percentage, or for a test with one future, paid in full or not. */
export const chanceText = (rv, c) => (oneFuture(rv) ? fullOrShort(c) : pc(c));
/** The change a row makes: points, or for a test with one future, whether that changes. */
export const changeText = (rv, c, base) => {
  if (!oneFuture(rv)) return points(c - base);
  const a = c >= 99.95, b = base >= 99.95;
  return a === b ? 'no change' : a ? 'now paid in full' : 'now falls short';
};

/** The count from today's figures, as one sentence (a plan being drawn): "From today's figures, to age 95: of 1,000 futures, …". */
export function lastsSentenceOf(rv) {
  const d = rv.lasts;
  const from = rv.onHeld ? 'On what you hold today' : 'From today\'s figures';   // (7.32.0) the test on what is held says so
  if (oneFuture(rv)) return from + ' ' + oneFutureWords(d);
  return from + ', to age ' + d.endAge + ': ' + countSentenceOf(d).replace(/^Of/, 'of');
}

/** The line under the count: the share of the futures, the ages and the figures it starts from (or, for one future, why one). */
export function lastsHintOf(rv) {
  const d = rv.lasts;
  const saving = rv.phase === 'saving';
  return oneFuture(rv)
    ? 'This way of drawing pays fixed sums, so the test has one future, not a range: it is paid in full or it is not. From age ' + d.startAge + ' to ' + d.endAge + (saving ? '.' : ', on ' + (rv.lastsFrom || 'today\'s figures') + '.')
    : 'That is ' + pc(d.chance) + ' of the futures, from age ' + d.startAge + ' to ' + d.endAge + (saving ? '' : ', on ' + (rv.lastsFrom || 'today\'s figures')) + '. On average ' + yearsPaidWords(d) + (d.years === 1 ? ' is' : ' are') + ' paid in full.';
}

/** The same figure when the plan was locked, on the day of its latest change (7.19.0) and at the record before, beside today's: a table, or '' when none exists. */
export function directionTableOf(rv) {
  const d = rv.lasts;
  if (!d) return '';
  const cmp = [];
  // a figure kept from a test of another kind (7.19.0: the way of drawing changed since) is said as that test said it
  const rowText = (row) => (row.one != null && row.one !== oneFuture(rv) ? (row.one ? fullOrShort(row.chance) : pc(row.chance)) : chanceText(rv, row.chance));
  const C = rv.compare || {};
  if (C.lock) cmp.push({ on: C.lock.on, html: '<tr><td>' + esc('When the plan was locked (' + dayWords(C.lock.on) + ')') + '</td><td>' + esc(rowText(C.lock)) + '</td></tr>' });
  if (C.change) cmp.push({ on: C.change.on, html: '<tr data-rv-change="1"><td>' + esc('On the day of the latest change to the way of drawing or your mix (' + dayWords(C.change.on) + '), with the change') + '</td><td>' + esc(rowText(C.change)) + '</td></tr>' });
  if (C.record) cmp.push({ on: C.record.month + '-15', html: '<tr><td>' + esc('At your record for ' + monthWords(C.record.month)) + '</td><td>' + esc(chanceText(rv, C.record.chance)) + '</td></tr>' });
  cmp.sort((a, b) => String(a.on).localeCompare(String(b.on)));
  if (!cmp.length) return '';
  return table(['When', oneFuture(rv) ? 'Paid in full?' : 'Chance of being paid in full'], [...cmp.map((c) => c.html), '<tr class="rv-total"><td>' + esc(testWordsOf(rv).row) + '</td><td>' + esc(chanceText(rv, d.chance)) + '</td></tr>'], ' data-rv-direction="1"');
}

function lastsSection(rv) {
  if (rv.lastsState === 'failed') return lead(rv.lastsWhy || 'The test could not run on these figures.') + go('stress', 'fromhere', 'The test from here on the Stress Tester');
  const d = rv.lasts;
  const T = testWordsOf(rv);
  const saving = rv.phase === 'saving';
  let h = '';
  // a plan still saving: its own test of the saving and drawing years together leads, its chance in the sentence
  const st = saving ? saverSentenceOf(rv.saverTest) : null;
  if (st) h += lead(st, ' data-rv-saver="1"');
  else if (saving && rv.saverTest === undefined && rv.saverWanted) h += working('Running the test of your saving and drawing years together…');
  if (!d) return h + working('Running ' + T.test + '…');
  const age = (y) => d.startAge + y;
  const one = oneFuture(rv);
  const S0 = saving ? rv.lastsStart : null;
  // the drawing years on their own: said as what they are, from the pots the run itself starts from (the run's own plan)
  const atStop = S0 && S0.total > 0 ? (S0.lives ? 'with your pots carried to ' + d.startAge + ' as the plan projects (a middle of ' + rounded(S0.total) + ' in today\'s money)' : 'if your pots reach ' + d.startAge + ' as the plan projects (' + rounded(S0.total) + ' in today\'s money)') : null;
  const sentence = saving
    ? (one ? T.row + (atStop ? ', ' + atStop : '') + ': ' + oneFutureWords(d)
      : T.row + (atStop ? ', ' + atStop : ', from ' + d.startAge + ' to ' + d.endAge) + ': ' + countSentenceOf(d).replace(/^Of/, 'of'))
    : lastsSentenceOf(rv);
  h += st ? '<p data-rv-lasts="1"><strong>' + esc(sentence) + '</strong></p>' : lead(sentence, ' data-rv-lasts="1"');
  if (d.closedShort) h += '<p class="notice" data-rv-closed-short="1">' + esc(closedShortWords(d)) + '</p>';
  if (S0 && S0.total > 0) {
    h += '<p class="hint" data-rv-stop-pots="' + roundMoney(S0.total) + '">' + esc(S0.lives
      // (7.26.2) "the test above" only when there is one: the saver's test leads only when it gave a chance counted by how long
      // people live (a way that buys its income gives none)
      ? 'Each future carries your pots to ' + d.startAge + ' on its own markets, so ' + rounded(S0.total) + ' is their middle. This count is not weighted by how long people live' + (st ? '; the test above is.' : '.')
      : 'The saving years here are one middle path, not ' + n0(d.futures) + (d.futures === 1 ? ' future' : ' futures') + ': every future starts from ' + rounded(S0.total) + ' at ' + d.startAge + '.') + '</p>';
  }
  h += '<p class="hint">' + esc(lastsHintOf(rv)) + '</p>';
  // the direction: the same figure at the lock and at the record before, when those exist
  h += directionTableOf(rv);
  if (d.short > 0) {
    const t = d.timing;
    h += '<p>' + esc(shortTimingWords(d, { review: true })) + '</p>';
    { const hs = howShortWords(d); if (hs) h += '<p data-rv-how-short="1">' + esc(hs) + '</p>'; }
    const marks = [{ at: t.earliest, word: 'earliest' }];
    if (t.middle !== t.earliest) marks.push({ at: t.middle, word: 'half by here' });
    h += '<div class="machine-scroll rv-chart">' + barChartSvg(t.byYear, { xLabel: (i) => 'Age ' + age(i), marks, tip: (v, i) => n0(v) + (v === 1 ? ' future' : ' futures') + ' first fell short in the year from age ' + age(i), label: 'When the futures that fell short first did so, year by year' }) + '</div>';
  }
  if (d.history && !one) {
    const hs = d.history;
    h += '<p>' + esc('In real history: of the ' + n0(hs.stretches) + ' real ' + d.years + '-year stretches since ' + hs.from + ', ' + (hs.short ? n0(hs.short) + ' fell short' : 'none fell short') + '.' + (hs.worstYears.length ? ' The worst starting years: ' + [...new Set(hs.worstYears)].join(', ') + '.' : '')) + '</p>';
  }
  if (!one) {
    h += '<div class="machine-scroll rv-chart">' + lineChartSvg(d.stillGoing, { pct: true, valueFmt: pc, xLabel: (i) => 'Age ' + age(i), tip: (v, i) => 'Age ' + age(i) + ': ' + pc(v) + ' of futures still going', label: 'Chance your plan is still going, year by year' }) + '</div>';
    h += '<p class="hint">The line: the share of futures still paying in full at each age, from 100% today to ' + esc(pc(d.chance)) + ' at ' + d.endAge + '.</p>';
  }
  return h + go('stress', 'fromhere', 'This test on its own page (Stress Tester, From here)');
}

// ---- 5. What you can take out --------------------------------------------------------------------------------------------

/**
 * (7.18.0) A month at a share of the plan's income, in words: "this tax year: £2,459 a month after tax" (the plan being drawn:
 * this tax year's money, services/Review.js monthsAt), else the step as before ("the first step: …").
 */
export function monthAtWords(rv, f, { over = false } = {}) {
  // (7.39.0) a tax year before the pension opens in which the other savings pay nothing: no amount is offered for it
  const now = rv && rv.lasts && rv.lasts.closedShort && rv.lasts.closedShort.now;
  if (now && rv.pays && rv.pays.started && !(+now.paid >= 1)) return '';
  const m = monthsAt(rv.pays, f);
  if (m.after == null) return '';
  return (m.year ? 'in ' + m.year + ': ' : (rv.pays && rv.pays.started ? 'this year\'s step' : 'the first step') + ': ') + (over ? 'over ' : '') + pounds(m.after) + ' a month after tax';
}

/** "Your plan's income, every year 20% less (in 2026/27: £1,720 a month after tax)". */
export function ladderRowWords(row, rv) {
  const w = monthAtWords(rv, 1 + row.pc / 100);
  const what = row.pc === 0 ? 'Your plan\'s income, as planned' : 'Your plan\'s income, every year ' + Math.abs(row.pc) + '% ' + (row.pc > 0 ? 'more' : 'less');
  return what + (w ? ' (' + w + ')' : '');
}

/**
 * (7.18.0) What the search for a level shows, the same words on both pages: the share found is paid in full at that level, and
 * the next share tried above it is not ("86% of the plan's income is paid in full in at least 19 futures in 20; 88% is not").
 */
export function levelShareWords(lv, whose = 'the plan\'s income', { one = false } = {}) {
  if (lv.f == null) return '';
  const pcOf = (f) => Math.round(f * 100) + '%';
  const paid = one ? 'is paid in full' : 'is paid in full in at least ' + lv.need + ' futures in 20';
  if (lv.above) return 'Even ' + pcOf(lv.f) + ' of ' + whose + ', the most tried, ' + paid + '.';
  return pcOf(lv.f) + ' of ' + whose + ' ' + paid + (lv.fail != null ? '; ' + pcOf(lv.fail) + ' is not.' : '.');
}

/** One level: "Careful (19 futures in 20): up to 88% of the plan's income (in 2026/27: £1,900 a month after tax). 88% … 90% is not." */
export function levelWords(lv, rv) {
  const head = lv.name + ' (' + lv.need + ' futures in 20)';
  if (lv.f == null && !lv.below) return head + ': working…';
  if (lv.below) return head + ': not reached, even at half the plan\'s income.';
  if (lv.above) { const w = monthAtWords(rv, lv.f, { over: true }); return head + ': more than one and a half times the plan\'s income' + (w ? ' (' + w + ')' : '') + '.'; }
  const w = monthAtWords(rv, lv.f);
  return head + ': up to ' + Math.round(lv.f * 100) + '% of the plan\'s income' + (w ? ' (' + w + ')' : '') + '. ' + levelShareWords(lv, 'the plan\'s income', { one: oneFuture(rv) });
}

/**
 * (F2) A tax year's month as set up, each figure said as what it is (src/reading/thisYear.js yearMonthOf): from the pension
 * before tax; with other income, all income before tax; and after tax.
 */
export function setUpMonthWords(S) {
  const all = Math.round(+S.perMonth || 0), pension = S.pension != null ? Math.round(+S.pension) : null, after = S.after != null ? Math.round(+S.after) : null;
  const other = pension != null ? all - pension : 0;
  if (pension != null && other >= 1) return pounds(pension) + ' a month before tax from your pension; with ' + pounds(other) + ' a month of other income, ' + pounds(all) + ' a month before tax' + (after != null ? ' and ' + pounds(after) + ' after tax' : '');
  return pounds(all) + ' a month before tax' + (pension != null ? ' from your pension' : '') + (after != null ? ' (' + pounds(after) + ' after tax)' : '');
}

function takeSection(rv) {
  const P = rv.pays;
  if (!P || P.monthAfterTax == null) return '';
  const R0 = P.record && P.record.net > 0 ? P.record : null;
  const Y = P.year ? monthsAt(P, 1) : null;
  // (7.36.0, 7.39.0) a year the pension cannot be touched and the other savings cannot pay: said so, never "the plan pays" it,
  // a month of it recorded or not (the record is said below as it is)
  const N = !P.started ? '' : closedNowWords(rv.lasts);
  let h = lead(N ? N : R0 ? paysRecordWords(P) : Y ? 'In ' + Y.year + ' the plan pays ' + pounds(Y.after) + ' a month after tax.' : P.started ? 'This year the plan pays ' + pounds(P.monthAfterTax) + ' a month after tax.' : 'From age ' + P.fromAge + ' the plan pays ' + pounds(P.monthAfterTax) + ' a month after tax, in today\'s money.', ' data-rv-pays="1"');
  // (7.36.0) the step is all the income together; History's Plan vs actual and the month's own page say the month from the
  // pension alone: each says which, so the two are never read as two figures for one thing
  const STEP_ALL = ' The income step counts all your income together: your pension with the State Pension and any other income. History and This period say the month from your pension alone.';
  if (Y) h += '<p data-rv-year-money="1">' + esc('In this tax year\'s money (' + Y.year + '), this year\'s income step is ' + pounds(Y.before) + ' a month before tax and ' + pounds(Y.after) + ' a month after tax' + (P.year.payments > 0 && P.year.payments < 12 ? ' taxed as a whole tax year' : '') + ', on ' + (P.year.setUp ? 'the tax bands this tax year was set up with' : 'the plan\'s own tax bands') + '. The figures below are in the same money.' + STEP_ALL) + '</p>';
  if (P.apart) h += '<p data-rv-apart="1">' + esc(P.apart) + '</p>';
  if (P.yearBeforeTax) h += '<p>' + esc((P.started ? 'This year\'s income step' : 'The first income step') + ' is ' + pounds(P.yearBeforeTax) + ' a year before tax, ' + pounds(P.monthAfterTax) + ' a month after tax, ' + (P.started ? (rv.pricesWords || 'in the prices of the plan\'s first year' + (rv.firstTaxYearLabel ? ' (' + rv.firstTaxYearLabel + ')' : '')) + (Y ? ', as the plan holds it' : '') : 'in today\'s money') + '.' + (Y ? '' : STEP_ALL)) + '</p>';
  if (P.setUp) h += '<p data-rv-setup="1">' + esc('This tax year (' + P.taxYear + ') was set up ' + (P.own ? (P.own.onTake ? 'on what you take, ' : 'on a figure of your own, ') : '') + 'at ' + setUpMonthWords(P.setUp) + ', ' + P.setUp.payments + (P.setUp.payments === 1 ? ' payment' : ' payments') + ' from ' + monthWords(P.setUp.from) + (P.own ? ': ' + pounds(Math.abs(P.own.gap)) + ' a month ' + (P.own.gap > 0 ? 'more' : 'less') + ' than your plan sets out' : '') + '.') + '</p>';
  if (P.record) {
    const R = P.record;
    const from = [['the pension', R.pension], ['the ISA', R.isa], ['the taxable account', R.gia]].filter((x) => x[1] > 0).map((x) => pounds(x[1]) + ' from ' + x[0]);
    const inc = [['State Pension', R.state], ['other income', R.other]].filter((x) => x[1] > 0).map((x) => pounds(x[1]) + ' ' + x[0]);
    const M = Array.isArray(R.months) && R.months.length > 1 ? R.months : null;
    h += '<p data-rv-record="1">' + esc('Your record for ' + (M ? monthWords(M[0]) + ' to ' + monthWords(M[M.length - 1]) + ', a month' : monthWords(R.month)) + ': ' + (from.length ? from.join(', ') : 'nothing from the pots') + (inc.length ? '; ' + inc.join(', ') : '') + '; tax ' + pounds(R.tax) + '; ' + pounds(R.net) + ' reached you after tax.') + '</p>';
  }
  if (rv.ladder && rv.ladder.length) {
    const done = rv.ladder.filter((r) => r.chance != null).length;
    const one = oneFuture(rv);
    h += '<p>' + esc('Other amounts, ' + testWordsOf(rv).same + '. Each row changes every year\'s income by the same share, and says what that does to ' + (one ? 'whether it is paid in full' : 'the chance of being paid in full') + ' to ' + (rv.lasts ? rv.lasts.endAge : 'the plan\'s end') + ':') + '</p>';
    h += table(['Amount', one ? 'Paid in full?' : 'Chance of being paid in full'], rv.ladder.map((r) => '<tr data-rv-row="' + r.pc + '"' + (r.pc === 0 ? ' class="rv-total"' : '') + '><td>' + esc(ladderRowWords(r, rv)) + '</td><td>' + (r.chance == null ? '…' : r.cannot ? esc(cannotRowWords(r.cannot)) : esc(chanceText(rv, r.chance))) + '</td></tr>'), ' data-rv-ladder="1"');
    if (done < rv.ladder.length) h += working('Working: ' + done + ' of ' + rv.ladder.length + ' runs done…');
  }
  if (rv.levels && rv.levels.length && oneFuture(rv)) {
    // one future: the levels of sureness are all the same figure, the most today's figures pay in full
    const lv = rv.levels[0];
    if (lv.f != null || lv.below) h += '<p data-rv-levels="1">' + esc(lv.below ? 'Today\'s figures do not pay even half the plan\'s income in full.' : levelWords(lv, rv).replace(/^[^:]+: /, testWordsOf(rv).most + ': ')) + '</p>';
    else h += working('Working out ' + testWordsOf(rv).most.replace(/^The most/, 'the most') + '…');
  } else if (rv.levels && rv.levels.length) {
    h += '<p>' + esc('The most the plan\'s income can be and still be paid in full, at each level of sureness (the share of the plan\'s income each level allows):') + '</p>';
    h += '<ul class="rv-list" data-rv-levels="1">' + rv.levels.map((lv) => '<li data-rv-level="' + esc(lv.key) + '">' + esc(levelWords(lv, rv)) + '</li>').join('') + '</ul>';
  }
  if (rv.taxFree) h += '<p data-rv-taxfree="1">' + esc('Your records show ' + pounds(rv.taxFree.taken) + ' taken tax-free so far. The lump sum allowance is ' + pounds(rv.taxFree.allowance) + ' over a lifetime unless you hold a protection, so up to ' + pounds(rv.taxFree.left) + ' more can come tax-free.') + '</p>';
  return h + go('stress', 'fromhere', 'Try other amounts on the Stress Tester (From here)');
}

// ---- 6. Likely outcomes --------------------------------------------------------------------------------------------------

function outcomesSection(rv) {
  const O = rv.outcomes;
  const d = rv.lasts;
  if (!O || !d) return rv.lastsState === 'working' ? working('Waiting for ' + testWordsOf(rv).test + '…') : '';
  let h = '';
  if (oneFuture(rv)) {
    if (!d.left) return '';
    return lead('What is left at ' + d.endAge + ': about ' + leftText(d.left.middle) + ' in today\'s money (the test has one future).', ' data-rv-left="1"')
      // one future: no bad future to draw (the layers' thin line and its key are left out)
      + (Array.isArray(O.layers) && O.layers.length > 1 ? '<p>' + esc('Where the income comes from, year by year, in today\'s money before tax. The dashed line is the plan\'s income.') + '</p><div class="machine-scroll rv-chart">' + incomeLayersSvg({ rows: O.layers.map((r) => ({ ...r, p10: 0 })) }) + '</div>' : '')
      + go('stress', 'montecarlo', 'The plan\'s full test on the Stress Tester');
  }
  if (d.left) {
    // the figures are the sentence's alone: the chart below names its lines in words (one source for each figure)
    const poor = Math.round(+d.left.low || 0) < 500 ? 'In a poor run (1 future in 10) nothing is left' : 'A poor run (1 future in 10) leaves ' + leftText(d.left.low) + ' or less';
    h += lead('What is typically left at ' + d.endAge + ': about ' + leftText(d.left.middle) + ' in today\'s money. ' + poor + '; a good run (1 in 10) leaves ' + leftText(d.left.high) + ' or more.', ' data-rv-left="1"');
  }
  const W = O.wealth;
  if (W && Array.isArray(W.p50) && W.p50.length > 1) {
    const age = (i) => O.startAge + i;
    h += '<p>' + esc('Your pots over the years, in today\'s money: the middle of the futures, and a poor and a good run (1 in 10 each).') + '</p>';
    h += '<div class="machine-scroll rv-chart">' + linesChartSvg([
      { values: W.p90, word: 'good run', dash: '2 3' },
      { values: W.p50, word: 'middle', dash: null },
      { values: W.p10, word: 'poor run', dash: '6 4' }
    ], { valueFmt: (v) => leftText(v), xLabel: (i) => 'Age ' + age(i), label: 'Your pots over the years: a poor run, the middle and a good run' }) + '</div>';
  }
  if (Array.isArray(O.layers) && O.layers.length > 1) {
    h += '<p>' + esc('Where the income comes from, year by year, in today\'s money before tax: State Pension, other income, income bought by contract and what the middle future draws from the market. The dashed line is the plan\'s income; the thin line the total in a poor run (1 in 10).') + '</p>';
    h += '<div class="machine-scroll rv-chart">' + incomeLayersSvg({ rows: O.layers }) + '</div>';
  }
  if (!h) return '';
  return h + go('stress', 'montecarlo', 'The plan\'s full test on the Stress Tester');
}

// ---- 7. What could go wrong, and what each choice does --------------------------------------------------------------------

function rowsTable(rows, kind, rv, { percent = false } = {}) {
  const ctx = percent ? null : rv;   // the saver's rows are always percentages (their own test)
  return table([kind === 'hurt' ? 'If this happened' : 'If you chose this', oneFuture(ctx) ? 'Paid in full?' : 'Chance with it', 'Change'], rows.map((r) => '<tr data-rv-' + kind + '="' + esc(r.id) + '"><td><strong>' + esc(r.title) + '</strong><br><span class="hint">' + esc(r.what) + '</span></td><td>' + (r.chance == null ? '…' : r.cannot ? esc(cannotRowWords(r.cannot)) : esc(chanceText(ctx, r.chance))) + '</td><td>' + (r.chance == null || r.base == null ? '…' : r.cannot ? '—' : esc(changeText(ctx, r.chance, r.base))) + '</td></tr>'));
}
const ranked = (C) => C.slice().sort((a, b) => (a.chance == null || a.base == null ? 1 : 0) - (b.chance == null || b.base == null ? 1 : 0) || Math.abs((b.chance ?? 0) - (b.base ?? 0)) - Math.abs((a.chance ?? 0) - (a.base ?? 0)));

function riskSection(rv) {
  const H = (rv.hurts || []).filter((r) => !r.na);
  const all = (rv.choices || []).filter((r) => !r.na);
  const C = all.filter((r) => r.group !== 'saver');
  const S = all.filter((r) => r.group === 'saver');
  if (!H.length && !all.length) return rv.lastsState === 'working' ? working('Waiting for ' + testWordsOf(rv).test + '…') : '';
  const one = oneFuture(rv);
  let h = lead('Each row is one more run of ' + testWordsOf(rv).test + ' with one thing changed, shown as what it does to ' + (one ? 'whether the plan is paid in full.' : 'the chance of being paid in full.'));
  if (H.length) h += '<h3>What would hurt</h3>' + rowsTable(H, 'hurt', rv);
  if (all.length) h += '<h3>What each choice does</h3><p class="hint">Largest effect first. Each is a choice you can make or leave; none is made for you.</p>';
  if (C.length) h += rowsTable(ranked(C), 'choice', rv);
  if (S.length) {
    const base = S[0].base;
    h += '<p>' + esc('On the test of your saving and drawing years together, counted by how long people live' + (base != null ? ' (' + pc(base) + ' as you are)' : '') + ':') + '</p>' + rowsTable(ranked(S), 'choice', rv, { percent: true });
  }
  if (rv.hurtsNote) h += '<p class="hint">' + esc(rv.hurtsNote) + '</p>';
  return h + go('stress', 'scenarios', 'More bad years on the Stress Tester');
}

// ---- 8. Coming up --------------------------------------------------------------------------------------------------------

function comingSection(rv) {
  const list = rv.comingUp || [];
  if (!list.length) return '';
  return lead(list.length === 1 ? 'One date from your plan falls in the next twelve months.' : list.length + ' dates from your plan fall in the next twelve months.')
    + '<ul class="rv-list" data-rv-coming="1">' + list.map((it) => '<li data-rv-item="' + esc(it.key) + '"><strong>' + esc(dayWords(it.on)) + '.</strong> ' + esc(it.text) + comingFactLink(rv, it) + '</li>').join('') + '</ul>'
    + '<p class="hint">These are dates from your plan, not things you have to do.</p>';
}

// ---- 9. What this rests on -----------------------------------------------------------------------------------------------

function basisSection(rv) {
  const B = rv.basis || {};
  const rows = [];
  const F = rv.figures;
  if (F && F.pots.length) rows.push(['Starting figures', F.pots.map((x) => (POT_NAMES[x.key] || x.key) + ' ' + pounds(x.value) + (x.month ? ' (' + monthWords(x.month) + ')' : '') + (x.keptAside ? KEPT_ASIDE : '')).join(', ')]);
  if (rv.lasts) rows.push(['Years tested', 'From age ' + rv.lasts.startAge + ' to ' + rv.lasts.endAge + ' (' + rv.lasts.years + ' years)']);
  if (rv.strategyName) rows.push(['Strategy', rv.strategyName]);
  if (Array.isArray(rv.stepsWords) && rv.stepsWords.length) rows.push(['Income', rv.stepsWords.join('; ')]);
  // (F1c) with no date saved: where its age comes from and the day it is counted from
  const spWhy = rv.sp && !rv.sp.startWords && SP_AGE_WHY[rv.sp.ageFrom] ? ', ' + SP_AGE_WHY[rv.sp.ageFrom] : '';
  const spDay = rv.sp && !rv.sp.startWords && rv.sp.dayWords && rv.sp.startAge ? ', counted from ' + rv.sp.dayWords : '';
  if (rv.sp) rows.push(['State Pension', (rv.sp.year ? pounds(rv.sp.year) + ' a year before tax' : '') + (rv.sp.startWords ? ' from ' + rv.sp.startWords : rv.sp.startAge ? ' from age ' + (rv.sp.ageWords || rv.sp.startAge) + spWhy + spDay : '') + (rv.sp.assumed ? ' (assumed: none was entered)' : '')]);
  if (B.chargesPct != null) rows.push(['Charges', d1(B.chargesPct) + '% a year']);
  if (rv.lasts && oneFuture(rv)) rows.push(['Futures', 'One future: this way of drawing pays fixed sums.']);
  else if (rv.lasts) rows.push(['Futures', n0(rv.lasts.futures) + ' simulated futures' + (rv.lasts.history ? ' and ' + n0(rv.lasts.history.stretches) + ' real stretches of market history (' + rv.lasts.history.from + ' to ' + rv.lasts.history.to + ')' : '')]);
  if (B.lockedOn) rows.push(['Plan locked', dayWords(B.lockedOn) + (B.engine ? ' (engine ' + B.engine + ')' : '')]);
  rows.push(['Worked out on', dayWords(rv.today)]);
  return '<details class="rv-basis" data-rv-basis="1"><summary>The figures the test used, and their dates</summary>'
    + table(['', ''], rows.map(([k, v]) => '<tr><td>' + esc(k) + '</td><td>' + esc(v) + '</td></tr>'))
    + '</details>'
    + '<p>' + esc('These are calculations on the figures you entered, in today\'s money, not advice. The futures are possible paths, not forecasts; the real one will differ.') + '</p>'
    + go('strategies', 'assumptions', 'Assumptions and data');
}

// ---- the page --------------------------------------------------------------------------------------------------------------

/** The nine sections, in order; a section with nothing to say is left out. */
export function sectionsOf(rv) {
  if (!rv) return [];
  const out = [];
  const push = (id, title, html) => { if (html) out.push({ id, title, html }); };
  const short = inShortOf(rv);
  // (7.28.0) one more line when the test on what is held counts differently from the plan's own, after the plan's count
  const held = heldShortLine(rv.heldTest);
  if (held) { const at = short.findIndex((x) => x.id === 'lasts'); short.splice(at >= 0 ? at + 1 : 0, 0, { id: 'held', text: held }); }
  // (7.30.0) and when the take row counts differently, after it
  const take = takeShortLine(rv.heldTest);
  if (take) { const at = short.findIndex((x) => x.id === 'held' || x.id === 'lasts'); const k = short.findIndex((x) => x.id === 'held'); short.splice(k >= 0 ? k + 1 : at >= 0 ? at + 1 : 0, 0, { id: 'take', text: take }); }
  push('short', 'In short', short.length ? '<div data-rv-short="1">' + short.map((s) => '<p class="rv-lead" data-rv-s="' + esc(s.id) + '">' + esc(s.text) + shortFactLink(rv, s) + '</p>').join('') + '</div>' : '');
  push('where', 'Where you are now', whereSection(rv));
  push('held', heldTitleOf(rv), heldSection(rv));
  // (F1c) an age typed lower than the law's for the person's age: said once, plainly, under the line that shows it
  const spLower = rv.sp && rv.sp.lower ? '<p data-rv-sp-lower="1">' + esc(rv.sp.lower) + '</p>' : '';
  // (7.39.0, round 3) a plan document written before the one clock in months: said once, here, beside the month the pension opens
  const docEarlier = rv.docEarlier && rv.docEarlier.words ? '<p class="hint" data-rv-doc-earlier="1">' + esc(rv.docEarlier.words) + '</p>' : '';
  push('life', 'Your life on one line', rv.timeline && rv.timeline.ok ? timelineHtml(rv.timeline, { id: 'rvlt', compact: true }) + docEarlier + spLower + timelineFactLink(rv) + go('transition', '', 'Each stretch, the years before your State Pension and your mix, on the Moving tab') : docEarlier);
  push('changed', 'What has changed', changedSection(rv));
  push('lasts', 'Will it last?', lastsSection(rv));
  push('take', 'What you can take out', takeSection(rv));
  push('outcomes', 'Likely outcomes', outcomesSection(rv));
  push('risk', 'What could go wrong, and what each choice does', riskSection(rv));
  push('coming', 'Coming up', comingSection(rv));
  push('basis', 'What this rests on', basisSection(rv));
  return out;
}

export function reviewHtml(rv) {
  if (!rv) return '';
  const top = '<div class="rv-head"><div><h2 class="rv-title">Your plan, reviewed</h2><p class="hint">' + esc((rv.name ? rv.name + ' · ' : '') + (stagePhraseOf(rv) ? stagePhraseOf(rv) + ' · ' : '') + (rv.strategyName ? rv.strategyName + ' · ' : '') + dayWords(rv.today)) + '</p></div>'
    + '<div class="rv-buttons rv-noprint"><button type="button" class="secondary" data-on-click="reviewPrint()">Print or save as PDF</button> <button type="button" class="secondary" data-on-click="reviewCopy()">Copy as text</button></div></div>';
  // the plan has reached the age it runs to: its one sentence (src/reading/testToday.js planEndedWords), no count, no chart
  if (rv.ended) return '<div class="rv-doc">' + top + '<section class="rv-section" data-rv="ended"><p class="rv-lead">' + esc(rv.ended) + '</p></section></div>';
  if (rv.missing) {
    return '<div class="rv-doc">' + top + '<section class="rv-section" data-rv="missing"><p class="rv-lead">' + esc(rv.missing) + '</p><p>' + esc('The Review reads your plan once it has the figures to test.') + '</p>' + go('stress', 'stresssettings', 'Add them in Settings') + '</section></div>';
  }
  return '<div class="rv-doc">' + top + sectionsOf(rv).map((s) => '<section class="rv-section" data-rv="' + s.id + '"><h2>' + esc(s.title) + '</h2>' + s.html + '</section>').join('') + '</div>';
}

/**
 * This year's rise skipped, in words (services/Review.js noRiseOf): the rise, where it comes from, and the share every year
 * after it is lower by in today's money (1 − 1/(1 + rise): a 4.0% rise skipped leaves 3.8% less), never caught up unless chosen.
 */
export function noRiseWords(nr) {
  const pct = (v) => (Math.round(v * 10) / 10).toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
  return 'Your income does not rise with prices this year (' + (nr.entered ? 'the rise of ' + pct(nr.cpi * 100) + ' you entered for ' + nr.label : 'the plan\'s assumed rise of ' + pct(nr.cpi * 100) + ' a year')
    + '), so this year and every year after it is about ' + pct(nr.lowerPct) + ' lower in today\'s money, unless you catch it up later.';
}

/** The levels table's rows before any run: every level working. */
export const levelsWorking = () => LEVELS.map((l) => ({ ...l, f: null }));

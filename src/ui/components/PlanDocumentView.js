/**
 * Plan Document — HTML. Pure: document JSON in, HTML string out. The heavy renderers that live in
 * index.html (the strategy card, the staircase SVG) are injected so this module stays testable.
 */
import { esc } from './ReleaseNotesView.js';
import { heldListByClass, CLASSES, CLASS_WORDS } from '../../services/MovingByClass.js';
import { spanText, money } from '../../reading/format.js';
import { monthWords as monthYearWords, dayWords } from '../../answers/plan/dates.js';
import { isaGrowthAssumptionText } from '../isaGrowthSetting.js';
import { decisionRunWords, mixWords } from '../../services/StrategyWords.js';
import { assumedStatePensionWords } from '../plannerWords.js';
import { ukDate } from '../ukDates.js';
import { pctText as pctShare } from '../../services/OneAnswer.js';
import { takenSentence, sentenceText } from '../../services/YearPlan.js';
import { definitionOf, guaranteeSaid, timingWords, rotationRuleOf, testedNotPriced, pricesMonthKeyOf } from '../../services/PlanDocument.js';
import { successLineHtml } from '../oneAnswerView.js';
import { POTS } from '../../v7/copy/pots.js';
import { STRESS } from '../../v7/copy/stressPanel.js';
import { PLAN } from '../../v7/copy/plan.js';
import { lockedShortOf } from '../../services/PlanCommit.js';
import { STRESS as STRESS_ON } from '../../answers/shared/rules.js';
import { markFact, markWithin, asRecord } from '../../reading/mark.js';
import { pensionFromWords } from '../../reading/money.js';
import { potsFromWords } from '../../reading/potsFrom.js';
import { LABELS } from '../../reading/labels.js';
import { stepBeforeTaxWhyWords } from '../../reading/access.js';
import { yearTakenOf } from '../../reading/income.js';
import { monthsOf } from '../../services/PaidYear.js';
import { potsAsOfWords, startedAtLock, pricedWholeFirstYear } from '../../reading/drawingToday.js';
import { pricedWords, pricedTableWords } from '../../reading/lockFromToday.js';
import { heldAtLockOn, heldLeadHtml, heldLadderHtml, heldKindsHtml } from '../heldAtLockView.js';
import { heldYearsHtml, cashAsideWords } from '../heldYearsView.js';
import { FACT, factId } from '../../reading/facts.js';
import { GUARDRAIL_FACTS, TAKEN_FACTS, PLAN_MIX_SLOTS, POT_FROM_FIND, sentenceHtml } from '../../reading/sentenceMarks.js';
import { planYearSentence, stepSentence, ladderSentence, potSentence, WHERE_KEYS, stepKeysOf, STEP_FINDS } from '../../reading/where.js';

const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
const dateGB = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; };
function section(title, body, { open = false, sub = '' } = {}) {
  if (!body) return '';
  return '<details class="pd-section"' + (open ? ' open' : '') + '><summary><strong>' + esc(title) + '</strong>' + (sub ? ' <span class="hint">' + esc(sub) + '</span>' : '') + '</summary><div class="pd-body">' + body + '</div></details>';
}
function table(head, rows) {
  if (!rows.length) return '';
  return '<div class="table-scroll-container"><table><thead><tr>' + head.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>'
    + rows.map((r) => '<tr>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
}

// potsAsOfWords and startedAtLock moved to src/reading/drawingToday.js (7.29.0), shared with the simple view's plan page
export { potsAsOfWords, startedAtLock, pricedWholeFirstYear };

/** When the document's own sentences were written: on the lock's day, or on the day it was written after it. */
export function writtenWhen(doc) {
  const d = doc || {};
  return d.createdAt && dateGB(d.createdAt) !== dateGB(d.lockedAt) ? 'As written on ' + dateGB(d.createdAt) : 'As written when the plan was locked';
}

/**
 * (7.29.0) The document's "locked when its gilt ladder cost more than its pots" line, read against the test today (`a`:
 * src/ui/testTodayView.js testTodayAnswerOf; null while it runs). Said with its advice (unlock, lower the income, lock again)
 * only when today's test cannot buy the plan either; when it can, what is true, once: what the document priced, and what the
 * plan does from today's figures. '' for a document without the line, and while the test runs.
 */
export function lockedShortTodayHtml(doc, a) {
  const ls = lockedShortOf(doc);
  if (!ls || !a) return '';
  const short = '£' + ls.short.toLocaleString('en-GB');
  if (a.cannot) return '<div class="alert alert-warning" id="pdLockedShort" data-locked-short="cannot">' + esc(PLAN.lockedShort.replace('{short}', short)) + '</div>';
  const priced = 'When this plan was locked, its gilt ladder was priced at ' + short + ' more than its pots'
    + (pricedWholeFirstYear(doc) ? ', for the whole of its first tax year, though part of that year had already been drawn when the pots were read' : '') + '.';
  return '<p class="hint" id="pdLockedShort" data-locked-short="lasts">' + esc(priced + ' ' + a.sentence) + '</p>';
}

/**
 * (the form and what you take) A take kept after the document was written, listed under what has changed since: the document is
 * not rewritten. `kept` the take in force (src/reading/takeFromPension.js takeOfYear's `kept`); '' when none, or kept before the
 * document was written. `way` (src/reading/planMonth.js wayOfPlan): on a way whose one test does not count a sum kept
 * (`counts` false), the line says the tests count the plan's income, not this sum.
 */
export function takeSinceHtml(doc, kept, way = null) {
  if (!doc || !kept || !(+kept.monthly > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(kept.saidOn || ''))) return '';
  const written = String(doc.createdAt || doc.lockedAt || '').slice(0, 10);
  if (written && String(kept.saidOn) < written) return '';
  const rises = kept.rises === 'none' ? 'the same in pounds' : 'rising with prices';
  const until = Number.isFinite(+kept.untilTaxYear) ? +kept.untilTaxYear + '/' + String((+kept.untilTaxYear + 1) % 100).padStart(2, '0') : '';
  return '<p class="hint" id="pdTakeSince" style="margin:6px 0 0;">' + esc('Changed since this document was written: on ' + dayWords(kept.saidOn) + ' you said you take £' + Math.round(+kept.monthly).toLocaleString('en-GB') + ' a month from your pension, ' + rises + (until ? ', until ' + until : '') + '. The document is as written; ' + (way && way.counts === false ? 'the tests on ' + (way.wayName || 'your plan’s way') + ' count your plan’s income, not this sum.' : 'every test from today counts what you take.')) + '</p>';
}

/** (7.29.0) The test today's answer at the head of "Where you are" (`a` as above; null while it runs). */
export function testTodayLeadHtml(a) {
  if (!a) return '<div id="pdTestToday" data-test-today="working"><p class="hint" style="margin:4px 0 0;">Testing your plan from today’s figures…</p></div>';
  return '<div id="pdTestToday">' + a.html + '</div>';
}

/**
 * The first step as the header says it (ruling Z1): what is taken a year before tax, from the one reader of the steps
 * (`steps`, src/reading/income.js, as planDocumentHtml is handed them); an archived version (no reading) says the step as it
 * was locked, labelled so, never as "a year before tax".
 */
export function firstStepText(d, steps = null) {
  const s0 = d && Array.isArray(d.steps) ? d.steps[0] : null;
  if (!s0) return '—';
  const read = Array.isArray(steps) && steps.length === d.steps.length ? steps[0] : null;
  // (7.36.0) a document locked in a later plan year runs from the age it was locked at: the step is said from then, never from
  // the age the plan first began at (walk D21), while no later step has begun by then
  const lockAge = d.pots && +d.pots.asOfPlanYear > 0 && d.strategy && d.strategy.p && +d.strategy.p.startAge > 0 ? Math.round(+d.strategy.p.startAge) : null;
  const later = lockAge != null && d.steps.slice(1).some((st) => st && +st.fromAge <= lockAge);
  const from = lockAge != null && lockAge > +s0.fromAge && !later ? lockAge + ', when the plan was locked' : String(s0.fromAge);
  return read ? money(read.beforeTax) + ' a year before tax, from age ' + esc(from)
    : gbp(s0.amount) + ' a year from age ' + esc(from) + ', as locked, counted as if every pound were taxed';
}

/** ', from your record for March 2057' after the pots a document was priced on (7.26.0, `pots.from`); '' on a document written before. */
function pricedFromText(d) {
  const P = d && d.pots;
  return P && P.from ? ', ' + esc(potsFromWords({ from: P.from, asOf: P.asOf }).said) : '';
}
/** A figure more than three months older than the lock (src/reading/potsFrom.js, on the lock's day): said once, as it stood. */
function pricedStaleText(d) {
  const P = d && d.pots;
  const at = d && d.lockedAt ? new Date(d.lockedAt) : null;
  const w = P && P.from ? potsFromWords({ from: P.from, asOf: P.asOf }, { now: at }) : null;
  return w && w.stale ? ' That figure was more than three months old when the plan was locked.' : '';
}

/** Report header (stands on its own in a PDF). `r.steps`: the one reader's steps (planDocumentHtml's). */
export function planDocumentHeaderHtml(doc, r = {}) {
  const d = doc || {};
  const asOf = potsAsOfWords(d);
  return '<div class="rpt-header"><h1>Plan document — ' + esc(d.planName || 'My plan') + '</h1>'
    + '<div class="rpt-sub">Locked ' + markFact('lock.date', esc(dayWords(d.lockedAt) || dateGB(d.lockedAt))) + (d.createdAt && d.createdAt !== d.lockedAt ? ' · document created ' + esc(dateGB(d.createdAt)) : '') + ' · PensionTools v' + esc(d.appVersion || '') + ', engine ' + esc(d.engineVersion || '') + '</div>'
    + '<table class="rpt-meta"><tr><td>Strategy</td><td>' + (strategyNameOf(d.strategy) ? markFact('way.name', esc(strategyNameOf(d.strategy))) : '—') + '</td><td>' + (startedAtLock(d) ? 'Plan started' : 'Plan starts') + '</td><td>' + esc(d.decisionRun?.year0 || '—') + (asOf ? ' (locked in plan year ' + asOf.planYear + ')' : '') + '</td></tr>'
    + '<tr><td>' + (testedNotPriced(d) ? 'Tested on' : 'Priced on') + '</td><td>' + gbp(d.pots?.sipp) + (d.pots?.isa ? (d.pots.isaPolicy === 'hold' ? ', ISA ' + gbp(d.pots.isa) + ' held aside' : ' + ISA ' + gbp(d.pots.isa)) : '') + (d.pots?.gia ? ' + GIA ' + gbp(d.pots.gia) : '') + pricedFromText(d) + '</td><td>First step</td><td>' + firstStepText(d, r && r.steps) + '</td></tr></table></div>';
}

const fmtPct = (v) => String(Math.round((+v || 0) * 100) / 100);
/**
 * The fund and platform charge the plan's figures were worked out at (6.19.0, assumptions.chargesPct, recorded at lock).
 * A document written before charges has no key: its figures were worked out without them — say so; it is never rewritten.
 */
function chargesAssumptionText(A) {
  if (!A || typeof A.chargesPct !== 'number') return 'not taken off — this plan was locked before charges were added';
  if (!(A.chargesPct > 0)) return 'none (0%)';
  return esc(fmtPct(A.chargesPct)) + '% a year, taken off every month from the money held in funds and cash; not off gilts held directly, annuities, final-salary or State Pensions';
}

const SOURCE_TEXT = { typed: 'typed in', paste: 'pasted from a platform page or export', imported: 'imported from the Stress tester\'s fund list', none: 'no source' };

/**
 * "What you held when the plan was locked" — from `holdingsAtLock` (6.13.0), every strategy. What the person
 * HELD, as distinct from the pots and funds the strategy was tested on. A document written before 6.13.0 has
 * no snapshot; a plan locked with nothing on record says so.
 */
export function holdingsAtLockHtml(doc) {
  const H = doc && doc.holdingsAtLock;
  // A document refreshed after a LATER holdings record carries that record, not the lock-time one: say so, or "what
  // you held when locked" is a false claim (6.13.0). Both dates are UTC day strings (lockedAt is an ISO instant,
  // updatedAt a 'YYYY-MM-DD' cut from one), so the date parts compare directly.
  const day = (v) => { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };
  const dayGB = (s) => new Date(s + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const lockDay = day(doc && doc.lockedAt), recDay = day(H && H.updatedAt);
  // (a document that records what was held by kind says that first: this is then the saved list, named as what it is)
  const title = lockDay && recDay && recDay > lockDay ? 'Your saved list (recorded ' + dayGB(recDay) + ', after the plan was locked on ' + dayGB(lockDay) + ')' : heldAtLockOn(doc) ? 'Your saved list of holdings when the plan was locked' : 'What you held when the plan was locked';
  let h = '<div class="section-title" style="font-size:13px;margin-top:10px;">' + esc(title) + '</div>';
  if (!H) return h + '<p class="hint">This document was written before holdings were recorded separately from the funds a strategy is tested on. Refresh the plan document to add them.</p>';
  const lines = Array.isArray(H.lines) ? H.lines : [];
  if (!lines.length) return h + '<p class="hint">No holdings were listed when the plan was locked, and you do not need to list them.</p>';
  // 7.15.0: by class and by wrapper, never a line by name (services/MovingByClass.js heldListByClass)
  const byClass = heldListByClass(H) || { all: { shares: 0, bonds: 0, cash: 0, other: 0 } };
  const byWrapper = {}; let total = 0;
  for (const l of lines) { const v = +l.value || 0; total += v; byWrapper[l.wrapper || 'SIPP'] = (byWrapper[l.wrapper || 'SIPP'] || 0) + v; }
  h += table(['Class', 'Value'], CLASSES.filter((c) => byClass.all[c] > 0).map((c) => [CLASS_WORDS[c], gbp(byClass.all[c])]));
  h += '<p class="hint">Total ' + gbp(total) + ' — ' + Object.entries(byWrapper).map(([w, v]) => esc(w) + ' ' + gbp(v)).join(' · ') + (H.updatedAt ? '; recorded ' + esc(ukDate(H.updatedAt)) : '') + (SOURCE_TEXT[H.source] ? ' (' + SOURCE_TEXT[H.source] + ')' : '') + '.</p>';
  return h;
}


/**
 * (the note list, C) A gilt ladder plan's lump sum expected later (PlanNeed.lumpyByYear, applyWindfallsToNeed): the plan counts it
 * as cash that keeps pace with prices from the year it arrives, whatever account it arrives in. Said once, under the table that
 * lists it; '' for any other way (Pots & Valves and Buckets put a lump sum into the pots) or with no lump sum listed.
 */
export const LADDER_LUMP_WORDS = 'Your plan counts a lump sum you expect as cash that keeps pace with prices from the year it arrives, whatever account it arrives in, and it pays the years from then until it is spent.';
export function ladderLumpWords(d) {
  const sid = (d && d.strategy && (d.strategy.id || (d.strategy.r && d.strategy.r.strategyId))) || '';
  if (!['full-il-gilt', 'gilt-rotation'].includes(sid)) return '';
  return Array.isArray(d.timeline) && d.timeline.some((x) => x && !x.lived && Array.isArray(x.lumpIn) && x.lumpIn.length) ? LADDER_LUMP_WORDS : '';
}

/**
 * (7.29.0) The rotation's later years in the year-by-year table: { row(x) → x with that year's rung in `contract`, words } for a
 * Gilt ladder + rotation document whose rungs are stored, else null. A rung pays its year in the middle future when fewer than
 * half the futures tested made the rotation (signature.triggeredShare); otherwise the row stays as stored and the words say
 * what pays those years. Read only: the document is never rewritten.
 */
export function rotationRowsOf(doc) {
  const rule = rotationRuleOf(doc);
  if (!rule) return null;
  const { need, paysInMiddle } = rule;
  const words = rule.words(paysInMiddle ? ', shown under "By contract"' : '');
  const row = (x) => {
    const n = x && typeof x.source === 'string' ? need.get(x.source) : 0;
    if (!paysInMiddle || !(n > 0) || +x.contract > 0) return x;
    return { ...x, contract: Math.round(n), market: Math.max(0, Math.round((+x.market || 0) - n)) };
  };
  return { row, words };
}

/**
 * (F2) The tax years the document's year-by-year table pays "By contract" (its rows, with a rotation's rungs where they pay in
 * the middle future: rotationRowsOf), as their first calendar year (2061 for 2061/62); null without a table. Moving's ladder
 * table lists these years only, so the two never disagree.
 */
export function contractYearsOf(doc) {
  const tl = doc && Array.isArray(doc.timeline) ? doc.timeline : null;
  if (!tl || !tl.length) return null;
  const rot = rotationRowsOf(doc);
  return tl.map((x0) => (rot ? rot.row(x0) : x0)).filter((x) => x && +x.contract > 0 && /^\d{4}\//.test(String(x.taxYear || ''))).map((x) => +String(x.taxYear).slice(0, 4));
}

/**
 * The whole document.
 * @param {object} doc
 * @param {object} r  { strategyCard(r, p, opts) → html, staircaseSvg(layersArgs) → svg, whereAmI: html to place at the top,
 *   notice: html of one line under the header, above Where you are — a closed plan's "Closed March 2029; carried on as ‘…’",
 *   or "Under your previous plan ‘…’ until …" on the plan that carries one on (6.56.0, src/ui/planCloseUi.js planNoticeHtml) }
 */
export function planDocumentHtml(doc, r = {}) {
  const d = doc || {};
  if (!d.timing) return '<div class="card"><p class="hint">No plan document yet.</p></div>';
  const t = d.timing;
  let h = '<div class="card pd">';
  h += planDocumentHeaderHtml(d, { steps: r.steps });
  // 7.12.0: locked when its gilt ladder cost more than its pots — said once, at the top (V7's words). (7.29.0) A plan in its
  // drawing years (`r.today` handed in: the test today's answer, or null while it runs) says it only when today's test cannot
  // buy the plan either; the page fills the slot when the answer is in
  const today = r.today !== undefined;
  const ls = lockedShortOf(d);
  if (today) h += ls ? '<div id="pdLockedShortSlot">' + lockedShortTodayHtml(d, r.today) + '</div>' : '';
  else if (ls) h += '<div class="alert alert-warning" id="pdLockedShort">' + esc(PLAN.lockedShort.replace('{short}', '£' + ls.short.toLocaleString('en-GB'))) + '</div>';
  if (r.notice) h += r.notice;
  if (r.whereAmI) h += r.whereAmI;
  // (the form and what you take) a plan tested on what is held: "What you hold, year by year" (src/reading/heldYears.js, the
  // table the Stress tester and Moving show) under "Where you are"; the as-written table below is then named for what it is
  const HY = r.heldYears && Array.isArray(r.heldYears.rows) && r.heldYears.rows.length ? r.heldYears : null;
  if (HY) h += '<div id="pdHeldYears">' + heldYearsHtml(HY) + '</div>';
  // The timing sentence is the snapshot's (its "in 9 months" was counted on the day it was written): say so, or it reads as
  // today's under "Where you are" (sweep 18 Oct 2026). A document written after the lock — "Write a new version from today's
  // settings", or a move of the plan's start (6.53.0) — says the day it was written, not the lock's.
  // its end age said in the one rule (PlanDocument.timingWords: a document written before 7.9.0 said one year less)
  if (t.text) h += '<p>' + (r.whereAmI ? '<span class="hint">' + writtenWhen(d) + ': </span>' : '') + esc(timingWords(d)) + '</p>';
  // (7.32.0) a lock made in the plan's drawing years was priced from its day: what it priced, as written (src/reading/lockFromToday.js)
  { const pw = pricedWords(d); if (pw) h += '<p class="hint" data-priced-day="1">' + esc(pw) + '</p>'; }

  // Timeline: picture + table
  let tl = '';
  if (r.staircaseSvg && d.layers && d.steps?.length) {
    try {
      tl += '<div class="machine-scroll">' + r.staircaseSvg({ steps: d.steps.map((s) => ({ fromAge: s.fromAge, amount: s.amount, decline: s.decline, glideToNext: s.glideToNext })), ageNow: d.layers.ageNow, horizonAge: d.layers.horizonAge, essentials: d.layers.essentials || 0, budgetGross: d.layers.budgetGross || 0, sp: d.layers.sp, other: d.layers.other || [], prevVals: null, floorVals: d.layers.floorVals || null, events: d.layers.events || [] }) + '</div>';
    } catch (e) { /* picture optional */ }
  }
  if (d.steps?.length) {
    // (step F2, lead4.md D6) each step as the one reader of the steps gives it (src/reading/income.js, handed in as `r.steps`):
    // what is taken a year before tax and what reaches the bank a month, each with its one label; an archived version (no
    // reading) says the step as it was locked, labelled so
    const read = Array.isArray(r.steps) && r.steps.length === d.steps.length ? r.steps : null;
    const B = LABELS[FACT.STEP_BEFORE_TAX], M = LABELS[FACT.STEP_MONTH_AFTER_TAX];
    // the steps' prices, named as every page names them (PlanDocument.pricesMonthKeyOf: the steps' prices year), so the label
    // and the figures beside it agree
    const pm = pricesMonthKeyOf(d);
    tl += '<div class="section-title" style="font-size:13px;margin-top:10px;">Income steps (' + (pm ? 'at ' + esc(monthYearWords(pm)) + ' prices' : 'today\'s money') + ')</div>'
      + (read
        ? table(['From age', 'Tax year', B.label + ', ' + B.basis, M.label + ', ' + M.basis, 'Then'], d.steps.map((s, i) => [esc(String(s.fromAge)), esc(s.taxYear || ''), markFact('income.step.' + i + '.beforeTax', money(read[i].beforeTax)), markFact('income.step.' + i + '.monthAfterTax', money(read[i].monthAfterTax)), esc(s.slope || '')]))
        : table(['From age', 'Tax year', 'As locked, counted as if every pound were taxed', 'Then'], d.steps.map((s) => [esc(String(s.fromAge)), esc(s.taxYear || ''), money(s.amount) + ' a year', esc(s.slope || '')])));
    // why a figure before tax can move while what reaches the bank does not (src/reading/access.js, said once, under the steps)
    const why = read && +r.taxFreeShare > 0 ? stepBeforeTaxWhyWords('ufpls') : '';
    if (why) tl += '<p class="hint" style="margin:4px 0 0;">' + esc(why) + '</p>';
  }
  if (d.timeline?.length) {
    const anyContract = d.timeline.some((x) => x.contract > 0), anyLump = d.timeline.some((x) => x.lumpIn?.length || x.lumpOut?.length), anyLumpUse = d.timeline.some((x) => x.lump > 0);
    // each year's income before tax as it is taken (ruling Z1, src/reading/income.js yearTakenOf): the record's own figure
    // (held as the engines read it, every pound taxed) converted as it is drawn, with the record's plan, bands and the
    // plan's tax-free share (`r.taxFreeShare`); a version without the share (archived) says the figure as locked, labelled so
    // (F1b) the same for every way: the row's figure is the plan's need as held (PlanDocument buildTimeline: needByYear), and
    // a way that buys its income buys it as taken, so it is converted for every way alike
    const share = r.taxFreeShare == null || !Number.isFinite(+r.taxFreeShare) ? null : +r.taxFreeShare;
    const P = (d.strategy && d.strategy.p) || null, lived = P && +P.yearOffset > 0 ? +P.yearOffset : 0;
    const grossOf = (x) => { const k = x.y - lived; return share == null ? x.gross : Math.round(yearTakenOf(x.gross, { p: k < 0 ? null : P, k: Math.max(0, k), share, bands: d.assumptions, fixed: (+x.sp || 0) + (+x.other || 0) })); };
    // (7.39.0) years before the pension opens: what the ISA and savings pay and what is not paid, never the pension
    const anyClosed = d.timeline.some((x) => x.closedPaid != null);
    const head = ['Plan year', 'Tax year', 'Age', share == null ? 'Income as locked (every pound counted as taxed)' : 'Income before tax', 'State Pension', 'Other / DB', ...(anyLumpUse ? ['From a lump sum'] : []), ...(anyClosed ? ['From ISAs and savings', 'Not paid'] : []), anyContract ? 'By contract' : 'From the pot', 'From the market'];
    if (anyLump) head.push('Lump sums');
    // (7.29.0) Gilt ladder + rotation: the years above the cut age are paid by the rungs bought for them unless the rotation is
    // made. The stored timeline counts those rungs in neither column (its "By contract" stops at the cut age); the rungs are in
    // the document (strategy.r.plan.years), so each such year's rung is shown where it pays — by contract — in the middle
    // future when most futures never rotate, and the rule is said under the table
    const rot = rotationRowsOf(d);
    const rows = d.timeline.map((x0) => {
      const x = rot ? rot.row(x0) : x0;
      const gross = grossOf(x);
      const shut = x.closedPaid != null;
      // (7.39.0) the year the pension opens in pays its open months from it: what is left after the money outside it and what is not paid
      const fromPot = shut ? (!x.closedPart ? 0 : anyContract ? x.contract || 0 : Math.max(0, gross - x.sp - x.other - (x.lump || 0) - x.closedPaid - x.closedUnpaid)) : anyContract ? x.contract : Math.max(0, gross - x.sp - x.other - (x.lump || 0));
      const cells = [String(x.y) + (x.lived ? ' <span class="hint">lived</span>' : '') + (x.cashYear ? ' <span class="hint">cash year</span>' : '') + (!x.lived && P && monthsOf(P, x.y - lived) < 12 ? ' <span class="hint">part year</span>' : '') + (shut ? ' <span class="hint">pension not yet open</span>' : ''), esc(x.taxYear), String(x.age), gbp(gross), x.sp ? gbp(x.sp) : '—', x.other ? gbp(x.other) : '—', ...(anyLumpUse ? [x.lump ? gbp(x.lump) : '—'] : []),
        ...(anyClosed ? [shut && x.closedPaid >= 1 ? gbp(x.closedPaid) : '—', shut && x.closedUnpaid >= 1 ? gbp(x.closedUnpaid) : '—'] : []), fromPot ? gbp(fromPot) : '—', x.market ? gbp(x.market) : '—'];
      if (anyLump) cells.push([...(x.lumpIn || []).map((l) => '▲ ' + esc(l.label) + ' ' + gbp(l.amount)), ...(x.lumpOut || []).map((l) => '▼ ' + esc(l.label) + ' ' + gbp(l.amount))].join('<br>') || '');
      return cells;
    });
    // A plan locked after its year 0 (6.50.0): the run starts on the day of its pots, and its first year is the twelve months
    // from that day at that plan year's figures (PlanFromToday.js, "The run's years") — said here, where the years are read.
    const asOf = potsAsOfWords(d);
    const aside = HY && d.timeline.some((x) => x.cashYear) ? cashAsideWords(HY) : '';
    tl += '<div class="section-title" style="font-size:13px;margin-top:10px;">' + (HY ? 'What your plan set out when it was written' : 'Year by year') + '</div>' + table(head, rows)
      + (aside ? '<p data-pd-cash-aside="1">' + esc(aside) + '</p>' : '')
      + '<p class="hint">' + (share == null ? 'Income as locked is the total for the year in today\'s money, counted as if every pound were taxed.' : 'Income before tax is what is taken in the year (a part year: its months, from the month the plan starts to March), in today\'s money, with a tax-free part taken as the plan takes it.') + ' "From the market" is the median future\'s contribution over and above the guaranteed layers' + (anyContract ? (heldAtLockOn(d) ? ' and the rungs of your plan’s ladder' : ' and the rungs bought by contract') : '') + '.'
      + (rot ? ' ' + esc(rot.words) : '')
      + (anyClosed ? ' In a year marked "pension not yet open" nothing is taken from your pension: "From ISAs and savings" is what they pay of the year\'s income from your pots, before tax, and "Not paid" what they cannot pay.' : '')
      + (ladderLumpWords(d) ? ' ' + esc(ladderLumpWords(d)) : '')
      + (pricedTableWords(d) ? ' ' + esc(pricedTableWords(d)) : '')
      + (asOf ? ' The plan was locked in plan year ' + asOf.planYear + ', on the pots as they stood in ' + esc(asOf.month) + ': plan year ' + asOf.planYear + ' here is the twelve months from that month, at plan year ' + asOf.planYear + '\'s figures, and each later year the twelve months after it. The years marked "lived" had already been lived: they show the plan\'s own figures, and nothing was run or bought for them.' : '')
      + '</p>';
  }
  h += section('1. Timeline — your age against the tax years', tl, { open: true, sub: (today ? writtenWhen(d) + ': ' : '') + 'what you planned to take, and who pays it' });

  // Strategy
  let st = '';
  // a document that records what was held when it was locked (src/reading/heldAtLock.js): the count on what was held first (the
  // one every page gave that day), then the count if what was held were what the plan holds; the card is the plan's own test
  const HL = heldAtLockOn(d);
  if (HL) st += heldLeadHtml(d);
  if (r.strategyCard && d.strategy?.r && d.strategy?.p) {
    // 7.8.0: the definition it was locked under (PlanDocument.definitionOf: its own success, else the one before 7.8.0), and one line from it;
    // the card is the record as locked: only its own marks (doc.*) stay, never today's ids (its left, worst 12 months, ages)
    try { st += asRecord(r.strategyCard(d.strategy.r, d.strategy.p, { compact: true, definition: definitionOf(d), on: dateGB(d.changedAt || d.lockedAt), ...(HL ? { heldAtLock: true } : {}) })) + successLineHtml(d); } catch (e) { st += '<p class="hint">The strategy result could not be drawn from the stored document (' + esc(e.message) + ').</p>'; }
  } else if (d.strategy && !HL) {
    const rr = d.strategy.r || {};
    st = '<p><strong>' + esc(strategyNameOf(d.strategy)) + '</strong>' + (rr.ruin ? ' — ran out or was cut in ' + esc(pctShare(+rr.ruin.mc || 0, 1)) + ' of simulated futures; income guaranteed: ' + esc(guaranteeSaid(rr, d.strategy.p) || '—') + '.' : '.') + '</p>';
  }
  // the plan's ladder and what was held against it: the list of gilts on such a document (the card lists none)
  if (HL) st += heldLadderHtml(d, { yields: d.strategy && d.strategy.p ? { real: d.strategy.p.ladderYield, realFrom: d.strategy.p.ladderYieldFrom } : null });
  // 7.19.0: a document written again after a change of the way of drawing or the mix says so
  // what the section holds: "the shopping list" only where it shows one (the gilt order sheet of a gilt ladder or rotation
  // document that does not record what was held); a document that records what was held names its two counts
  const sid = (d.strategy && (d.strategy.id || (d.strategy.r && d.strategy.r.strategyId))) || '';
  const hasPlanLadder = !!(d.strategy && d.strategy.r && d.strategy.r.plan && Array.isArray(d.strategy.r.plan.years) && d.strategy.r.plan.years.length);
  const listed = !HL && hasPlanLadder && (sid === 'full-il-gilt' || sid === 'gilt-rotation');
  const what = HL ? 'the test on what you held, the test if you held what your plan holds' + (hasPlanLadder ? ', and what your plan’s ladder cost' : '')
    : listed ? 'the verdict, the cones, and the shopping list' : 'the verdict and the cones';
  h += section('2. Strategy — ' + strategyNameOf(d.strategy), st, { sub: d.changedAt ? what + ' as worked out on ' + dateGB(d.changedAt) + ', when the way of drawing or the mix last changed' : what + (HL ? ', as they stood at lock' : ' as they stood at lock') });

  // Portfolio: what you HELD (the holdings record) first; then the pots and funds the strategy was TESTED on —
  // the two are different things and the document never presents the second as the first (6.13.0).
  let pf = (HL ? heldKindsHtml(d) : '') + holdingsAtLockHtml(d);
  const P = d.pots || {};
  // "tested on" for a document that records what was held, and for a way that holds no ladder (nothing is priced on pots)
  const tested = testedNotPriced(d);
  const pricedOr = tested ? 'Tested on' : 'Priced on';
  pf += '<div class="section-title" style="font-size:13px;margin-top:14px;">' + (tested ? 'Pots the plan was tested on' : 'Pots the plan was priced on') + '</div>'
    + table(['Pot', pricedOr], [['SIPP', gbp(P.sipp)], ['ISA' + (P.isaPolicy === 'hold' ? ' (held — never drawn for income)' : ''), gbp(P.isa)], ['Taxable account (GIA)' + (P.taxableMix ? ', held as ' + esc(String(typeof P.taxableMix === 'string' ? P.taxableMix : 'a mix')) : ''), gbp(P.gia)]]);
  // (7.26.0) where those pots came from, in the words every page says it (src/reading/potsFrom.js); a document written before says nothing
  if (P.from) pf += '<p class="hint" data-priced-from="1">' + pricedOr + ' ' + gbp(P.sipp) + ', ' + esc(potsFromWords({ from: P.from, asOf: P.asOf }).said) + '.' + esc(pricedStaleText(d)) + '</p>';
  if (P.potAtRetirement && (P.potAtRetirement.sipp || P.potAtRetirement.isa)) pf += '<p class="hint">Retiring later: ' + (tested ? 'tested' : 'priced') + ' on pots at retirement of SIPP ' + gbp(P.potAtRetirement.sipp) + (P.potAtRetirement.isa ? ' and ISA ' + gbp(P.potAtRetirement.isa) : '') + ' in today\'s money (' + esc(P.potAtRetirement.source || 'projection') + ').</p>';
  if (d.strategy?.contract) {
    pf += '<p>A contract strategy: the plan\'s target holding IS the ladder in section 2 — year by year, each rung an index-linked gilt ending in or just before its year, and the cash years. Nothing is sold; each year\'s rung pays that year. The Transition tab shows which years you have funded and the gaps.</p>';
  } else if (d.targetMix?.length) {
    pf += '<div class="section-title" style="font-size:13px;margin-top:10px;">Target mix by plan year</div>'
      + table(['Plan year', 'Shares', 'Bonds', 'Cash'], d.targetMix.map((m, i) => [String(m.y), ...[[m.equity, 'shares'], [m.bond, 'bonds'], [m.cash, 'cash']].map(([v, b]) => (i === 0 ? markFact(PLAN_MIX_SLOTS[b], esc(String(v))) : esc(String(v))) + '%')]))   // the plan's own mix: its first year marked (mix.plan.#), as the move step says it
      + '<p class="hint">' + esc(mixWords(d.strategy?.id, { allocMode: P.allocation?.allocMode })) + '</p>';
  }
  h += section('3. Portfolio — what you held, and what the plan was ' + (tested ? 'tested on' : 'priced on'), pf, today ? { sub: writtenWhen(d) } : {});

  // Assumptions + how the Decision tool runs it
  const A = d.assumptions || {}, DR = d.decisionRun || {};
  const asOfPots = potsAsOfWords(d);
  // When the plan's income starts (6.51.0): a plan locked once it had started says where it stood. An older document's count
  // of months before its start (`decisionRun.bridgeMonths`) is not printed: nobody retired has months before their plan, and
  // a plan stored that way shows one thing to do instead (PlanMove.startLaterOf). The document itself is never rewritten.
  const startText = asOfPots
    ? esc(DR.year0 || '') + ' — locked in plan year ' + asOfPots.planYear + ', on the pots as they stood in ' + esc(asOfPots.month) + ' (' + asOfPots.monthsLeft + ' month' + (asOfPots.monthsLeft === 1 ? '' : 's') + ' of that year still to pay)'
    : esc(DR.year0 || '');
  let as = table(['Assumption', 'Value'], [
    [startedAtLock(d) ? 'Plan started' : 'Plan starts', startText],
    ['Duration', esc(String(A.duration || '')) + ' years'],
    ['State Pension', A.spStartDate ? esc(ukDate(A.spStartDate)) + ', ' + gbp(A.spWeeklyAmount) + '/week (' + gbp(A.spWeeklyAmount * 52) + '/yr)' : (assumedStatePensionWords(d.strategy?.p) ? esc(assumedStatePensionWords(d.strategy?.p)) : undatedSpWords(A, d.strategy?.p) || 'not entered')],
    ['Tax bands (year 0)', 'PA ' + gbp(A.pa) + ' · basic-rate limit ' + gbp(A.brl) + ' · higher ' + gbp(A.hrl) + '. ' + POTS.modes[A.taxMode === 'frozen' ? 'frozen' : 'inflates']],   // the one sentence both views say (7.12.0)
    ['Decision tool CPI assumption', ((A.cpiDecision || 0) * 100).toFixed(0) + '% a year until each year\'s CPI is entered'],
    // An older document's extra ladder cash beside the cash years is not printed (7.4.2): no run counts it any more, so the
    // figure would sit beside live figures that leave it out. The document itself keeps it as stored.
    ...(A.cashYears != null ? [['Cash years first', esc(String(A.cashYears))]] : []),
    ...(A.spareGrowth ? [['Money left over', 'invested in shares (a growth part); ' + (A.spareFillsCuts ? 'it pays a rotated year the sleeve cannot, before that year counts as cut' : 'never drawn for income')]] : []),   // 6.35.0 (6.36.0: fills cuts); absent = kept, as every earlier document
    ...(!A.spareGrowth && A.spareFillsCuts ? [['Money left over', 'kept, holding its value; it pays a rotated year the sleeve cannot, before that year counts as cut']] : []),   // 6.37.0
    ...(A.giltPricesAsOf ? [['Gilt prices as of', esc(ukDate(A.giltPricesAsOf))]] : []),
    ['Fund and platform charges', chargesAssumptionText(A)],
    ['How the ISA and savings grow', esc(isaGrowthAssumptionText(A))],
    ['Engine', 'v' + esc(d.engineVersion || '') + ' (app v' + esc(d.appVersion || '') + ')']
  ]);
  as += '<div class="section-title" style="font-size:13px;margin-top:10px;">How the Decision tool runs this plan</div><ul>'
    + '<li>Plan year 0 is tax year ' + esc(DR.year0 || '') + '.' + (asOfPots ? ' Months from plan year ' + asOfPots.planYear + ' on are compared with the plan; the years before it are compared with the plan\'s own figures for each year.' : '') + '</li>'
    + '<li>Each month you enter: ' + (DR.monthlyAsks || []).map(esc).join(' · ') + '.</li>'
    + '<li>' + esc(decisionRunWords(d.strategy?.id)) + '</li>'
    + '<li>The tax-year wizard each April takes the next step from this document\'s schedule, uplifted by the CPI you enter.</li></ul>';
  h += section('4. Assumptions and how the Decision tool runs it', as, today ? { sub: writtenWhen(d) } : {});

  // Getting there (6.7.0): the locked accumulation path for a plan that starts later
  if (d.accumulation && d.accumulation.potNow == null) {
    // Locked with no pot on record (6.13.0): the path could not be drawn — say what to do, never invent one.
    // 7.12.0: said as what happened, never as something the person must record (a plan's own totals are enough)
    h += section('4b. Getting there — the locked accumulation path', '<p>' + esc(PATH_MISSING) + ' ' + esc(PATH_NEW) + '</p>');
  } else if (d.accumulation && d.accumulation.version === 3 && Array.isArray(d.accumulation.path) && d.accumulation.path.length > 1) {
    h += section('4b. Getting there — the locked saving path', savingPathV3Html(d));
  } else if (d.accumulation && Array.isArray(d.accumulation.path) && d.accumulation.path.length > 1) {
    const A = d.accumulation; const hasMix = A.path[0].potMix != null;
    // (a document is read on later days: the pot it was written with is the pot of that day, never "today")
    let gt = '<p>Pension pot ' + gbp(A.potNow) + ' when the plan was locked' + (A.potSource === 'holdings' ? ' (from the amounts you last saved)' : A.potSource === 'accumulation' ? ' (the pot on the Saving tab then)' : '') + (A.totalMonthly ? ', ' + gbp(A.totalMonthly) + ' a month going in' : '') + (A.mixText ? ', held as ' + esc(A.mixText) : '') + '. In today\'s money:</p>'
      + table(['Age', 'Cautious (2%)', 'Middle (5%)', ...(hasMix ? ['Your mix'] : []), 'Strong (8%)', 'Paid in'], A.path.map((r) => [String(r.age), gbp(r.potLow), gbp(r.potMid), ...(hasMix ? [gbp(r.potMix)] : []), gbp(r.potHigh), gbp(r.contributedToDate)]))
      + (+A.chargesPct > 0 ? '<p class="hint">Each line is after fund and platform charges of ' + esc(fmtPct(A.chargesPct)) + '% a year, taken off every month' + (hasMix ? ' (on the "your mix" line in place of your funds\' own charges)' : '') + '.</p>' : '')
      + '<p class="hint">Record your pot each month on the Saving tab; the "where you are" strip reads it against ' + (hasMix ? 'the "your mix" line' : 'the middle line') + '. When the plan starts, the first Decision entry checks the pot you arrive with against the pot the plan was ' + (testedNotPriced(d) ? 'tested' : 'priced') + ' on.</p>';
    h += section('4b. Getting there — the locked accumulation path', gt);
  }
  // Journey: the stages this plan has been through, with dates (6.6.0)
  if (Array.isArray(d.journey) && d.journey.length) {
    h += section('5. Journey', table(['When', 'Stage', 'Note'], d.journey.map((j) => [esc(dateGB(j.at)), esc(j.stage === 'bridge' ? 'Retired' : (j.label || j.stage || '')), esc(j.note || '')])) + '<p class="hint">Stages are worked out from your age, the plan start and the lock — never chosen by hand — and each change is dated here.</p>');
  }
  h += '<p class="hint" style="margin-top:12px;">Illustration, not advice. ' + (d.changedAt ? 'This document records the plan as it was on ' + esc(dateGB(d.changedAt)) + ', after its latest change to the way of drawing or the mix (the plan was locked on ' + esc(dateGB(d.lockedAt)) + ')' : 'This document records the plan as it was when it was locked') + '; it does not change when markets or the app move. Compare it with the live Decision tool each month.</p>';
  h += '</div>';
  return h;
}

/** { equity, bond, cash } shares of 1 → '100% shares · 0% bonds · 0% cash'. */
const splitWords = (m) => Math.round((+m.equity || 0) * 100) + '% shares · ' + Math.round((+m.bond || 0) * 100) + '% bonds · ' + Math.round((+m.cash || 0) * 100) + '% cash';
const ISA_GROWS = { cash: 'grows mostly as cash (last year\'s rise in prices, less 1% a year)', invested: 'is invested like your pension' };
/**
 * Section 4b for a saving path drawn on V7's saving-years engine (6.22.0, plan document version 3; SavingPath.js): the
 * pension and the ISA with what goes into each, 1,000 futures, the middle line and the 1-in-10 bad and good lines.
 */
export function savingPathV3Html(d) {
  const A = d.accumulation;
  const when = whenText(A.asOf);
  const step = A.path.length > 13 ? 5 : 1;
  const rows = A.path.filter((r, i) => i === 0 || i === A.path.length - 1 || i % step === 0);
  const isa = (+A.isaNow || 0) > 0 || (+A.isaMonthly || 0) > 0;
  let h = '<p>Pension pot ' + gbp(A.potNow) + (A.potSource === 'holdings' ? ' (from the amounts you last saved)' : A.potSource === 'accumulation' ? ' (the pot on the Saving tab)' : '')
    + (isa ? ' and ISA and savings ' + gbp(A.isaNow) : '') + (when ? ' in ' + esc(when) : '')
    + (A.totalMonthly ? '; ' + gbp(A.totalMonthly) + ' a month going into the pension' : '') + (A.isaMonthly ? (A.totalMonthly ? ' and ' : '; ') + gbp(A.isaMonthly) + ' a month into ISAs and savings' : '')
    + ((A.totalMonthly || A.isaMonthly) && A.escalationPct ? ', raised by ' + esc(fmtPct(A.escalationPct)) + '% a year' : '')
    + (A.mixText ? '; the pension held as ' + esc(A.mixText) : '') + '.'
    + (isa ? ' The ISA ' + (A.isaFromFunds ? 'follows the ISA funds in your saved list of funds' + (A.isaMix ? ' (' + splitWords(A.isaMix) + ')' : '') : ISA_GROWS[A.isaGrowth] || 'grows at a fixed ' + esc(fmtPct((+A.isaReturn || 0.03) * 100)) + '% a year') + '.' : '')
    + ' Drawn on ' + Math.round(+A.lives || 0).toLocaleString('en-GB') + ' possible futures, one per life (the same lives as the saving-years engine of PensionTools\' questions). In the prices of ' + esc(when || 'the day it was drawn') + ':</p>';
  h += table(['Age', '1-in-10 bad', 'Middle', '1-in-10 good', ...(isa ? ['Pension (middle)', 'ISA (middle)'] : []), 'Paid in (pounds of the day)'],
    rows.map((r) => [String(Math.round(r.age)), gbp(r.real.careful), gbp(r.real.middling), gbp(r.real.good), ...(isa ? [gbp(r.pension.real), gbp(r.isa.real)] : []), gbp(r.paidIn)]));
  const par = d.pots && d.pots.potAtRetirement;
  const last = A.path[A.path.length - 1];
  if (par && (+par.sipp > 0 || +par.isa > 0)) {
    h += '<p class="hint">The plan was ' + (testedNotPriced(d) ? 'tested' : 'priced') + ' on pots at ' + esc(String(A.retireAge)) + ' of ' + gbp(par.sipp) + (+par.isa > 0 ? ' and ISA ' + gbp(par.isa) : '') + ' (the Timing block, in today\'s money). On the futures this path was drawn on, the middle pot at ' + esc(String(A.retireAge)) + ' is ' + gbp(last.real.middling) + ' (pension ' + gbp(last.pension.real) + (isa ? ', ISA ' + gbp(last.isa.real) : '') + ').</p>';
  }
  if (+A.chargesPct > 0) h += '<p class="hint">After fund and platform charges of ' + esc(fmtPct(A.chargesPct)) + '% a year, taken off every month.</p>';
  h += '<p class="hint">Record your pot each month on the Saving tab' + (isa ? ' — your pension and your ISA' : '') + '; the "where you are" strip reads it against these lines in pounds of the day (each future carries its own prices, so no rise in prices has to be assumed). When the plan starts, the first Decision entry checks the pot you arrive with against the middle line at the stop.</p>';
  return h;
}

/** 'YYYY-MM' → 'September 2026'; 'YYYY-MM-DD' → '5 January 2027'; anything else ''. */
function whenText(s) {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(String(s || ''));
  if (!m) return '';
  const d = new Date(+m[1], +m[2] - 1, m[3] ? +m[3] : 1);
  return m[3] ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}
const PART_NAME = { pension: 'pension', isa: 'ISA', gia: 'taxable account', diversifiers: 'diversifiers' };
const ADD_NAME = { isa: 'your ISA', gia: 'your taxable account (GIA)' };
/** Where a figure came from, in words: "recorded September 2026" / "from What you hold as of 5 January 2027". */
function sourceText(x) {
  const when = whenText(x.asOf);
  if (x.source === 'record') return 'recorded ' + (when || 'in the Decision tool');
  if (x.source === 'holdings') return 'from the amounts you last saved' + (when ? ' as of ' + when : '');
  return when;
}
const pctText = (v) => (Math.round(v * 1000) / 10).toLocaleString('en-GB', { maximumFractionDigits: 1 }) + '%';
/**
 * " Prices are up Z% since April 2026: 4% a year assumed." — the plan's figures are in the prices of that month; the pot as
 * recorded is in the pounds of its own month (6.20.1; said after the pot from 7.12.0). '' when prices have not moved.
 */
const movedPrices = (P) => !!(P && P.prices && P.real != null && Math.abs(P.prices.factor - 1) >= 0.0005);
function pricesText(P) {
  const pr = P.prices;
  if (!movedPrices(P)) return '';
  const a = pctText(pr.assumed || 0.04) + ' a year';
  const basis = !pr.entered ? a + ' assumed' : pr.entered >= pr.years ? 'the CPI entered in the Decision tool' : 'the CPI entered in the Decision tool, ' + a + ' where none was entered';
  return ' Prices are ' + (pr.factor >= 1 ? 'up ' : 'down ') + pctText(Math.abs(pr.factor - 1)) + ' since ' + (pr.since ? whenText(pr.since) : 'the plan began') + ': ' + basis + '.';
}
/** "Your pension figure is from April 2028. This month's values, entered in the Decision tool, would give a closer reading." */
function staleText(stale) {
  if (!Array.isArray(stale) || !stale.length) return '';
  const items = stale.map((x, i) => (i === 0 ? 'Your ' : 'your ') + (PART_NAME[x.key] || 'pot') + ' figure ' + (i === 0 ? 'is ' : '') + 'from ' + esc(whenText(x.asOf)));
  // (7.36.0) from a record or from holdings alike: this month's values, once entered, are the closer reading; told, never asked
  return ' ' + items.join(' and ') + '. This month\'s values, entered in the Decision tool, would give a closer reading.';
}
const VERDICT = {
  'below p10': (P) => '<strong>below the plan\'s 1-in-10 bad line</strong> (' + markFact('pot.planLow', money(P.p10)) + ')',
  'p10–p50': (P) => 'between the 1-in-10 bad line (' + markFact('pot.planLow', money(P.p10)) + ') and the median (' + markFact('pot.planMiddle', money(P.p50)) + ')',
  'p50–p90': (P) => 'between the median (' + markFact('pot.planMiddle', money(P.p50)) + ') and the 1-in-10 good line (' + gbp(P.p90) + ')',
  'above p90': (P) => 'above the plan\'s 1-in-10 good line (' + gbp(P.p90) + ')'
};
/** (7.36.0) What a document with no range of pots records was held when it was locked: ' The plan was tested on …'; ''. */
function heldTestedText(P) {
  if (!P || !P.noBand || !P.held) return '';
  const K = P.held.byKind || {};
  const kinds = [['shares', 'in shares'], ['bonds', 'in bonds and gilts'], ['cash', 'in cash'], ['other', 'in other holdings']].filter(([k]) => K[k] >= 1).map(([k, w]) => gbp(K[k]) + ' ' + w);
  const list = kinds.length > 1 ? kinds.slice(0, -1).join(', ') + ' and ' + kinds[kinds.length - 1] : kinds.join('');
  const on = P.held.on ? ' on ' + esc(dayWords(P.held.on)) : '';
  return ' The plan was tested on what you held when it was locked' + on + ': ' + gbp(P.held.total) + ' in your pension' + (list ? ' (' + list + ')' : '') + '.'
    + (P.held.planAs === 'prescribed' ? ' Your plan’s ladder cost more than your pots that day, so the plan keeps no range of pots to set your figure against.' : ' The plan keeps no range of pots to set your figure against.');
}
/**
 * The pot sentence of the strip (6.20.1): the pot is made of what the plan's band counts, each part with where and
 * when it came from, put into the plan's prices; a figure the band needs that is missing → nothing compared, and what
 * to add. A verdict only when the two are the same measure and the band has opened (`pot.verdict`, potReading).
 */
export function whereAmIPotText(pot) {
  if (!pot) return '';
  const P = pot;
  const missing = Array.isArray(P.missing) ? P.missing : [];
  const parts = Array.isArray(P.parts) ? P.parts : [];
  const pension = parts.find((x) => x.key === 'pension');
  const leftOut = P.isaLeftOut ? ' Your ISA is held aside, outside this plan, so neither the pot nor the plan\'s band counts it.' : '';
  if (missing.includes('pension')) return 'No pension pot on record yet to set against the plan\'s band. You can enter this month\'s values in the Decision tool, and the pot is set against it then.';
  if (missing.length) {
    const head = pension ? 'Pension pot ' + markFact('pot.today', money(pension.value)) + ' (' + esc(sourceText(pension)) + '). ' : '';
    if (missing.includes('diversifiers')) return head + 'The plan\'s band counts your diversifiers as well, and your monthly record was made before records kept their value, so the pot is not set against the band. A month recorded now keeps them; or you can list what you hold, diversifiers included, under What you hold, and the pot is set against it then.';
    const names = missing.filter((k) => ADD_NAME[k]);
    // the ISA alone (7.12.0): the simple view's words, the box it can be typed in and the page it can be added on
    if (names.length === 1 && names[0] === 'isa') return head + 'Your plan counts your ISA too, and we have no figure for it. You can type it in the ISA box when you next record a month, or add it under What you hold.' + heldTestedText(P);
    return head + 'The plan\'s band counts ' + names.map((k) => (k === 'isa' ? 'your ISA' : 'your taxable account')).join(' and ') + ' as well, and there is no figure on record for ' + (names.length > 1 ? 'either' : 'it') + ', so the pot is not set against the band. You can add ' + names.map((k) => ADD_NAME[k]).join(' and ') + ' under What you hold, and the pot is set against it then.';
  }
  // (7.36.0) a document that records what was held when it was locked and keeps no range of pots (its ladder cost more than the
  // pension): the pot held, and what the plan was tested on, with nothing set against a band
  if (P.noBand && P.held && P.actual != null) {
    const said0 = potSentence({ pot: P });
    if (!said0) return '';
    const head = 'Your pot: ' + sentenceHtml(said0.pot, said0.pot.figures, { keys: WHERE_KEYS['where.pot'] }, esc);
    const dated0 = said0.parts ? ' ' + sentenceHtml(said0.parts, said0.parts.figures, { keys: WHERE_KEYS['where.potParts'] }, esc) : potSourceText(said0.source);
    return head + '.' + dated0 + heldTestedText(P) + pricesText(P) + leftOut + staleText(P.stale);
  }
  if (P.actual == null || P.p50 == null) return '';
  // the pot sentence both views say (src/reading/where.js potSentence; step F5, D17): the figure the band is in first, at the
  // prices of the month the plan's figures are in, the figure as recorded in brackets with its parts — "Your pot: £670,000 at
  // the prices of April 2026 (£753,659 as recorded)" — and where and when it was recorded after the band, as the simple
  // view's source line says it (R4); how far prices moved, and on what, follows as a sentence of its own.
  const said = potSentence({ pot: P });
  if (!said) return '';
  const pt = 'Your pot: ' + sentenceHtml(said.pot, said.pot.figures, { keys: WHERE_KEYS['where.pot'] }, esc);
  const dated = said.parts ? ' ' + sentenceHtml(said.parts, said.parts.figures, { keys: WHERE_KEYS['where.potParts'] }, esc) : potSourceText(said.source);
  // the full view says more (R8): any other part the band counts (diversifiers, a taxable account), with where and when
  const others = parts.filter((x) => x && x.key !== 'pension' && x.key !== 'isa' && x.value != null)
    .map((x) => ' ' + esc((PART_NAME[x.key] || 'other').replace(/^./, (c) => c.toUpperCase())) + ' ' + gbp(x.value) + (sourceText(x) ? ', ' + esc(sourceText(x)) : '') + '.').join('');
  const mid = markFact('pot.planMiddle', money(P.p50));   // (step F2) the plan's middle by now, marked as the simple view marks it (read.js where.potMid)
  const expects = ' against ' + mid + ' the plan expects by then';
  const verdict = P.verdict || (P.band ? 'band' : null);
  let s;
  if (verdict === 'gilts-held-to-pay') {
    // The band holds the gilts as held to repay (at cost in a document locked before 6.34.0), the record at their market
    // value: no verdict (RUNGS_HELD_TO_PAY).
    // (step F2) a path bought by contract: the simple view says no middle line for it (read.js where.potMid), so the figure
    // here is not the marked fact — joining the two is the ladder's step (F6)
    // a document that records what was held when it was locked: the plan's ladder is what it would pay, and the plan was tested
    // on what was held, which need not be its rungs; nothing is said as bought
    if (P.heldAtLock) s = pt + ' against ' + gbp(P.p50) + ' the plan expects by then if you held its ladder in full: each of its rungs would pay the year it is for. The plan was tested on what you held when it was locked, which need not be its rungs, and your figure is what you hold at today\'s prices, so the gap between the two is not read as ahead or behind.';
    else s = pt + ' against ' + gbp(P.p50) + ' the plan expects by then' + (P.flat ? '; the plan\'s path is bought by contract' : '') + '. The plan counts its gilts ' + (P.atCost ? 'at what they cost' : 'as held until they repay') + (P.beyondGilts
      // (7.27.0) the figure says the pension holds more than the plan's gilts and cash: the words speak of the plan's gilts
      ? '. Your figure is what you hold at today\'s prices, and it is not the plan\'s gilts and cash alone, so the gap between the two is not read as ahead or behind.'
      : ', and your figure is at today\'s market prices, which move with interest rates, so the gap between the two is not read as ahead or behind: the rungs still pay what they were bought to pay.');
  } else if (verdict === 'start') {
    s = P.planYear < 0
      ? pt + ' against ' + mid + ' the plan starts from; the band opens once the plan has started.'
      : pt + ' at the start of the plan, ' + (P.tested ? 'tested on ' : 'priced on ') + mid + '; the band opens as the year goes on.';
  } else if (verdict === 'not-open') {
    s = pt + expects + '; the plan\'s band has not opened yet.';
  } else if (verdict === 'band' && VERDICT[P.band]) {
    s = pt + ' — ' + VERDICT[P.band](P) + '.';
  } else return '';
  return s + dated + others + pricesText(P) + leftOut + staleText(P.stale);
}
/** Where and when the pot was recorded, in the simple view's source words (PLAN.page.source; lead4.md R4). */
function potSourceText(src) {
  const W = PLAN.page.source;
  const at = src && src.at ? (String(src.at).length > 7 ? dayWords(src.at) : monthYearWords(src.at)) : '';
  // (7.32.0) a figure said as held (typed, on Settings or on a locked plan's card) is not a record: said as what it is
  const t = src && src.kind === 'hold' ? (at ? fillSlots(W.hold, { date: at }) : W.holdUndated)
    : src && src.kind === 'said' ? (at ? fillSlots(W.said, { date: at }) : W.saidUndated)
      : (at ? fillSlots(W.record, { date: at }) : W.recordUndated);
  return ' ' + esc(t) + '.';
}

const SAVER_V3_BAND = {
  'below p10': (s) => '<strong>below the locked path\'s 1-in-10 bad line</strong> (' + gbp(s.low) + ')',
  'p10–p50': (s) => 'between the 1-in-10 bad line (' + gbp(s.low) + ') and the middle (' + gbp(s.expected) + ')',
  'p50–p90': (s) => 'between the middle (' + gbp(s.expected) + ') and the 1-in-10 good line (' + gbp(s.high) + ')',
  'above p90': (s) => '<strong>above the locked path\'s 1-in-10 good line</strong> (' + gbp(s.high) + ')'
};
/** 'YYYY-MM' → 'July 2026' (no day). */
const monthText = (k) => whenText(String(k || '').slice(0, 7));
/**
 * The saver's sentence of the strip (6.22.0; services/SaverReading.js): the recorded pot against the locked saving path,
 * like with like. A path drawn before 6.22.0 is the pension only, in the prices of the day it was drawn: the pot is put
 * into those prices (2.5% a year, as the path was drawn) and the words say so. A path drawn from 6.22.0 counts the ISA
 * too and is in pounds of the day: no price assumption. A figure the path needs that is missing → nothing compared, and
 * what to add.
 */
const PATH_MISSING = 'This plan was locked before it had a pension figure to draw a saving path from.';
const PATH_NEW = 'A new version of the plan document adds the path.';
export function saverReadingText(s) {
  if (!s) return '';
  const src = s.recordedAt ? (s.actualSource === 'holdings' ? 'saved amounts as of ' : 'recorded ') + esc(ukDate(s.recordedAt)) : s.actualSource === 'holdings' ? 'from the amounts you last saved' : '';
  const from = src ? ' (' + src + ')' : '';
  // 7.12.0: what happened, the pension today with where it is from, and how the path comes — never "record what you hold"
  // where the pension is from, dated, in the one wording (src/reading/money.js pensionFromWords; lead4.md R4), the month marked
  if (s.pathMissing) return PATH_MISSING + (s.actual != null ? ' Your pension today is ' + markFact('pot.today', money(s.actual)) + ' (' + markWithin(esc(pensionFromWords({ from: s.actualSource, asOf: s.recordedAt })), [[POT_FROM_FIND, 'pot.today.asOf']]) + ').' : '') + ' ' + PATH_NEW;
  const missing = Array.isArray(s.missing) ? s.missing : [];
  if (missing.includes('pension') || (s.actual == null && !missing.length)) return s.expected != null ? 'The locked path expects about ' + gbp(s.expected) + (s.version === 3 ? (s.isaCounted ? ' in your pension and ISA now, in pounds of the day' : ' in the pension pot now, in pounds of the day') : ' in the pension pot now') + '. You can record this month\'s pot on the Saving tab, and it is set against the path then.' : '';
  if (missing.includes('isa')) return 'Pension pot ' + gbp(s.pension) + from + '. The locked path counts your ISA as well, and there is no ISA figure with it, so the pot is not set against the path. You can add your ISA to the monthly record on the Saving tab, and the pot is set against the path then.';
  if (s.version === 3) {
    const what = s.isaCounted ? 'Pension and ISA ' + markFact('pot.againstPlan', money(s.actual)) + ' (' + (src ? src + ': ' : '') + 'pension ' + markFact('pot.today', money(s.pension)) + ', ISA ' + markFact('isa.today', money(s.isa)) + ')' : 'Pension pot ' + markFact('pot.today', money(s.actual)) + from;
    if (s.band === 'start') return what + ', in pounds of the day, against ' + gbp(s.expected) + ' the locked path starts from; its lines open as the months go on.';
    const band = SAVER_V3_BAND[s.band];
    return what + ', in pounds of the day, against ' + gbp(s.expected) + ', the middle of the locked path for then' + (band ? ' — ' + band(s) : '') + '.';
  }
  const pr = s.prices;
  const prices = pr && pr.factor && Math.abs(pr.factor - 1) >= 0.0005 && s.compared != null
    ? ', which is ' + gbp(s.compared) + ' in the prices of ' + esc(monthText(pr.start)) + ', when this path was drawn (prices assumed to rise ' + ((pr.cpi || 0.025) * 100).toFixed(1) + '% a year, as the path does)'
    : '';
  return 'Pension pot ' + markFact('pot.today', money(s.actual)) + from + prices + ', against ' + gbp(s.expected) + ' on the locked path for then — <strong>' + esc(s.band || '') + '</strong>' + (s.low != null && s.high != null ? ' (cautious ' + gbp(s.low) + ', strong ' + gbp(s.high) + ')' : '') + '. This path was drawn before ISAs were counted: it follows your pension only.';
}

/**
 * The strip's income line, like with like (7.12.0): the very sentence the simple view's "Where you are" says
 * (services/YearPlan.js takenSentence) — the months recorded this tax year, what was taken before tax against what each of
 * those months told the person to take, the difference and its cause, and what reached the bank — with the months filled in
 * from the tax year's set-up named after the count. `compare` false: what was taken and no more (a plan whose start is ahead).
 * '' with no tax year to name.
 * @param {{ recorded: number, drawn: number, said?: number, diff?: number, net?: number|null, setUpMonths?: string[], cut?: number, taxYear?: string }} inc
 */
export function incomeThisYearText(inc, { compare = true } = {}) {
  if (!inc || !inc.taxYear) return '';
  const said = takenSentence(inc, { year: inc.taxYear, compare, setUpNote: true, split: true });
  // what was taken marked as the simple view marks it (lead4.md G1; the same sentence, the same figure)
  return Array.isArray(said.parts) ? sentenceHtml(said, said.figures, { keys: TAKEN_FACTS }, esc) : esc(sentenceText(said));
}

/**
 * The way of drawing's name as a plan document shows it: the name it was written with — but the one renamed for the screen
 * in 7.3.3 (stressTest.js STRATEGY_NAMES) by its name today, so an older document (its header, its section title, the
 * new-version question and the list of past versions) never shows the old one. Nothing stored changes.
 */
export function strategyNameOf(st) {
  if (!st) return '';
  return st.id === 'bridge-and-engine' ? 'Gilts to State Pension, then shares' : (st.name || st.id || '');
}

/**
 * The "where you are" strip. `opts` (step F2, lead4.md D6, D7): `steps`, the reading's income steps (src/reading/income.js
 * incomeStepsOf: each step a year before tax as it is taken), and `year`, this tax year's lines already drawn
 * (src/ui/thisYearHtml.js: `plan` the year as set up, `changed` the line when the plan's figure differs). `lead` (7.29.0): html
 * said first, under the heading — the test today's answer on a plan in its drawing years.
 */
export function whereAmIHtml(w, g = null, { steps = null, year = null, pot = true, lead = '' } = {}) {
  if (!w) return '';
  const parts = [];
  if (w.saving && w.beforeStart) {
    // Still saving for a plan locked in advance (6.7.0; read like with like from 6.22.0 — saverReadingText)
    const s = w.saving;
    // (7.12.0) the header chip's count, to the month work stops, and both facts: the stop and the plan's first tax year
    const toGo = '<strong>' + markFact('yearsToGo', spanText(s.monthsToGo)) + ' to go</strong>';
    const stop = s.stopMonth ? monthYearWords(s.stopMonth) : '';
    parts.push(stop ? toGo + ': you stop work in ' + markFact('stop.month', esc(stop)) + '; the plan’s first tax year is ' + esc(w.planStart) + '.' : toGo + ' — the plan starts in ' + esc(w.planStart) + '.');
    const text = saverReadingText(s);
    if (text) parts.push(text);
    if (s.contributions > 0 || s.isaMonthly > 0) parts.push('Going in on the locked plan: ' + [s.contributions > 0 ? gbp(s.contributions) + ' a month gross into your pension' : '', s.isaMonthly > 0 ? gbp(s.isaMonthly) + ' a month into ISAs and savings' : ''].filter(Boolean).join(' and ') + '.');
  }
  else if (w.beforeStart) {
    // A plan whose year 0 is later than today: its figures are a later year's, so nothing this year is read against them.
    // Only a plan stored the old way (until 6.51.0 a retired person's plan started at the next April; the caller passes
    // PlanMove.startLaterOf as `w.startLater`) is told how its start changes — from 7.10.0 never moved under the lock: unlock,
    // change it under Timing, lock again; a plan whose year 0 is ahead for its own reasons (the plan that carries a closed
    // one on) is told its first year, no more.
    const later = !!w.startLater;
    // a plan with months recorded began in the tax year they begin (7.4.3): that year, named
    const to = later && w.startLater.recordsFrom && w.startLater.to > 0 ? w.startLater.to + '/' + String(w.startLater.to + 1).slice(2) : null;
    parts.push('<strong>Your plan is set to start in ' + esc(w.planStart) + '.</strong>' + (to ? ' Your recorded months begin in ' + to + '.' : '') + (later ? ' To change its start, unlock the plan, change the start under Timing and lock it again.' : ''));
    const income = w.incomeThisYear && w.incomeThisYear.recorded ? incomeThisYearText(w.incomeThisYear, { compare: false }) : '';
    if (income) parts.push(income);
    return '<div class="alert alert-info pd-where"><div class="section-title" style="font-size:13px;">Where you are — ' + esc(dateGB(w.today)) + '</div><p style="margin:4px 0 0;">' + parts.join(' ') + '</p></div>';
  }
  else {
    // the plan year and the income step: the one sentence builder both views draw (src/reading/where.js; step F5, D17, R8),
    // the step a year before tax as it is taken (step F2, D6), in the plan's own prices
    const py = planYearSentence(w);
    if (py) parts.push('<strong>' + sentenceHtml(py, py.figures, { keys: WHERE_KEYS[py.id] }, esc) + '</strong>');
  }
  const st = stepSentence(w, steps);
  if (st) parts.push(sentenceHtml(st, st.figures, { keys: stepKeysOf(st), finds: STEP_FINDS }, esc));
  if (year && year.plan) parts.push(year.plan);
  const income = incomeThisYearText(w.incomeThisYear);
  if (income) parts.push(income);
  // `pot: false` (7.18.0): the page says where the pots sit in the plan's range elsewhere (This period on the Decision Tool), so
  // the strip leaves that sentence out; a pot it cannot set against the range (a figure missing) is still said here
  const potText = pot || !(w.pot && w.pot.verdict) ? whereAmIPotText(w.pot) : '';
  if (potText) parts.push(potText);
  // a gilt ladder's month: the one sentence both views say, the month's figure once (step F5, src/reading/where.js)
  const lad = ladderSentence(w, { yearSaid: !!(year && year.plan) });
  if (lad) parts.push(sentenceHtml(lad, lad.figures, { keys: WHERE_KEYS[lad.id] }, esc));
  // the guardrail reading (7.9.0; services/PlanDocument.js guardrailOf, passed in by the page): the words V7 says
  const guard = g && STRESS_ON.guardrail && STRESS.guardrail[g.state] ? '<p class="hint" id="planDocGuardrail" data-guardrail="' + esc(g.state) + '" style="margin:6px 0 0;">' + fillSlotsMarked(STRESS.guardrail[g.state], g.slots, GUARDRAIL_FACTS) + esc(g.cutsOn ? ' ' + STRESS.guardrail.cuts : '') + '</p>' : '';
  // (7.29.0) `lead`: the test today's answer (testTodayLeadHtml), first under the heading, in the words every page says it
  return '<div class="alert alert-info pd-where"><div class="section-title" style="font-size:13px;">Where you are — ' + esc(dateGB(w.today)) + '</div>' + (lead || '') + '<p style="margin:4px 0 0;">' + parts.join(' ') + '</p>' + guard + (year && year.changed ? year.changed : '') + '</div>';
}
/** The same, escaped, with the slots that hold a figure of the fact register marked (lead4.md G1). */
const fillSlotsMarked = (t, slots, marks) => String(t).split(/(\{\w+\})/).map((piece) => {
  const m = /^\{(\w+)\}$/.exec(piece);
  if (!m || !slots || slots[m[1]] == null) return esc(piece);
  return marks[m[1]] ? markFact(marks[m[1]], esc(String(slots[m[1]]))) : esc(String(slots[m[1]]));
}).join('');
/** A sentence of the shared words with its {slots} filled. */
const fillSlots = (t, slots) => String(t).replace(/\{(\w+)\}/g, (m, k) => (slots && slots[k] != null ? String(slots[k]) : m));

/**
 * (F1c) A weekly State Pension with no date saved, as the plan locked counts it (its run: from the age its count of the
 * person's age reaches it): "£241.30/week (£12,548/yr) from age 68, no date saved". '' when the document cannot say.
 */
function undatedSpWords(A, p) {
  const wk = +(A && A.spWeeklyAmount) || 0;
  if (!(wk > 0) || !p || !(+p.spAnnual > 0) || !Number.isFinite(+p.spStartYear) || +p.spStartYear >= 99) return '';
  const age = (+p.startAge || 0) + Math.max(0, +p.spStartYear || 0);
  // (F1d) the one amount the run counts (StatePensionStart.spYearlyOf): the yearly figure saved where the weekly does not make it
  const amount = Math.abs(wk * 52 - +p.spAnnual) > 0.01
    ? gbp(+p.spAnnual) + '/yr, the yearly figure saved (the weekly figure saved, ' + gbp(wk) + '/week, makes ' + gbp(wk * 52) + ')'
    : gbp(wk) + '/week (' + gbp(wk * 52) + '/yr)';
  return amount + (age > 0 ? (p.spPaidNow ? ', being paid' : ' from age ' + (p.spAgeWords || age)) : '') + ', no date saved';
}

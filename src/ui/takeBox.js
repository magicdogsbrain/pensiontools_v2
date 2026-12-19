/**
 * The box on the form a person records on (This period): "From your pension this period, before tax" (the form and what you
 * take). It is filled from the one reader of what is taken (src/reading/takeFromPension.js takeOfYear: the kept take, else the
 * tax year's set-up, else the plan's own figure); what is typed is what is recorded (MonthDecision.decideMonth `draw`: the
 * month's draw and its tax). A sum other than the one filled in offers "from now on" (it becomes what is taken, kept beside the
 * plan: ScenarioRepository.saveActiveTakingNow) or "this period only" (the record alone), "from now on" only on a way whose one
 * test counts a sum kept (`lead.counts`); on every other way a typed sum is this period's record only. Nothing new is stored for it.
 *
 *   takeBoxOf(lead)                 → { value, from, hint, thisTaxYear, lastTaxYear, kept } | null   what the box is filled with
 *                                     (`value` null: the box left empty for a sum the person says, the figure said beside it),
 *                                     ONE rule for every way: what the person said they take and kept, always; the set-up's or
 *                                     the plan's figure only on a way that pays that month as it is (`lead.fixed`)
 *   drawOfBox(box, typed)           → the month's draw to hand the calculation (a number), or null: the box blank, or the sum
 *                                     filled in from the set-up or the plan left as it was (the month is worked out as before)
 *   takeChoiceOf(box, typed)        → null when there is nothing to choose, else { now, once }: the two choices' words; on a
 *                                     way whose test does not count a sum kept, { once } alone: the one line, no "now"
 *   keepOfChoice(box, typed, choice) → the take to keep ({ monthly, rises, untilTaxYear }) for "from now on", else null (always
 *                                     null on a way whose test does not count a sum kept, whatever is ticked)
 *
 * `lead` is index.html takeLeadFor's answer: { taxYear, from, monthly, take, plan, lastTaxYear, kept, way, wayName, fixed,
 * counts, tries } (way, wayName, fixed, counts, tries: src/reading/planMonth.js wayOfPlan); the box carries wayName, counts and
 * tries on. Pure.
 */
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const pounds = (v) => '£' + Math.round(num(v)).toLocaleString('en-GB');
const typedOf = (typed) => (typed === '' || typed == null || !Number.isFinite(+typed) || +typed < 0 ? null : Math.round(+typed));
// the way's facts the box carries (src/reading/planMonth.js wayOfPlan): its name, whether its test counts a sum kept, whether
// the test can run on a typed sum
const wayFactsOf = (lead) => ({ wayName: lead.wayName || null, counts: !!lead.counts, tries: !!lead.tries });
// on a way whose tests do not count a sum kept: what they count instead, in one plain clause
const countsPlanWords = (box) => 'The tests on ' + (box.wayName || 'your plan’s way') + ' count your plan’s income';

export function takeBoxOf(lead) {
  // (7.45.0) a year a way shares between the pension and the money outside it, nothing said or set up (takeOfYear `none`): the
  // box empty, nothing filled in and no pension figure said (the plan fixes none), the plan's income line and the way's rule beside it
  if (lead && lead.from === 'none' && lead.plan && Number.isFinite(+lead.taxYear)) {
    return { value: null, from: 'none', hint: lead.plan + '.', thisTaxYear: +lead.taxYear, lastTaxYear: Number.isFinite(+lead.lastTaxYear) ? +lead.lastTaxYear : null, kept: null, ...wayFactsOf(lead) };
  }
  if (!lead || !(num(lead.monthly) > 0) || !Number.isFinite(+lead.taxYear)) return null;
  // the year's set-up or the plan's figure, on a way that works out each period's sum by its own rule (every way but a gilt
  // ladder and the scheduled floor: services/legacyDecision.js cuts it in a long fall and tops it up within the tax band, so a
  // box filled with that figure and left as it is would not be what is recorded): the box left empty for a sum the person says,
  // the figure said beside it, and that the way works out this period's sum
  if (lead.from !== 'kept' && !lead.fixed) {
    const said = [lead.take, lead.plan].filter(Boolean).join('. ');
    const rule = lead.planYear && lead.planYear.shares ? '' : (lead.wayName || 'Your plan’s way') + ' works out this period’s sum by its own rule';
    return {
      value: null, from: lead.from, hint: (said ? said + '. ' : '') + (rule ? rule + ', so the box is left for a sum you say you take.' : 'The box is left for a sum you say you take.'),
      thisTaxYear: +lead.taxYear, lastTaxYear: Number.isFinite(+lead.lastTaxYear) ? +lead.lastTaxYear : null, kept: null, ...wayFactsOf(lead)
    };
  }
  const value = Math.round(num(lead.monthly));
  const facts = wayFactsOf(lead);
  // a sum kept on a way whose tests do not count it (kept before this was offered only where they do): still filled in and
  // taken by the period, and said plainly that the tests count the plan's income, not this sum
  const hint = lead.from === 'kept' ? 'Filled in with what you take, as you said it: ' + pounds(value) + ' a month.' + (facts.counts ? '' : ' ' + countsPlanWords(facts) + ', not this sum.')
    : lead.from === 'setUp' ? 'Filled in with what this tax year is set up to take: ' + pounds(value) + ' a month.'
      : 'Filled in with what your plan sets out: ' + pounds(value) + ' a month.';
  return {
    value, from: lead.from, hint: hint + (lead.from !== 'plan' && lead.plan ? ' ' + lead.plan + '.' : ''),
    thisTaxYear: +lead.taxYear, lastTaxYear: Number.isFinite(+lead.lastTaxYear) ? +lead.lastTaxYear : null, kept: lead.kept || null, ...facts
  };
}

export function drawOfBox(box, typed) {
  const t = typedOf(typed);
  if (t == null || !box) return null;
  if (t === box.value && box.from !== 'kept') return null;
  return t;
}

const ends = (Y) => '5 April ' + (+Y + 1);
export function takeChoiceOf(box, typed) {
  const t = typedOf(typed);
  if (!box || t == null || t === box.value) return null;
  // a way whose one test does not count a sum kept: the record only, said in one line, nothing offered "from now on"
  if (!box.counts) return { once: 'This period only: the record says ' + pounds(t) + '. ' + countsPlanWords(box) + ', so a sum is not kept from here on.' };
  const until = box.kept && Number.isFinite(+box.kept.untilTaxYear) ? +box.kept.untilTaxYear : box.thisTaxYear;
  return {
    now: 'From now on: ' + pounds(t) + ' a month becomes what you take from your pension, until ' + ends(until) + '; after that, ' + (box.kept ? 'your plan’s amounts' : 'the next tax year’s set-up') + '. Every test from today counts it.',
    once: 'This period only: the record says ' + pounds(t) + '; what you take stays ' + (box.from === 'kept' ? pounds(box.value) + ' a month' : 'as your plan and this tax year’s set-up say') + '.'
  };
}

export function keepOfChoice(box, typed, choice) {
  const t = typedOf(typed);
  if (choice !== 'now' || !box || !box.counts || t == null || !(t > 0) || t === box.value) return null;
  const k = box.kept || null;
  return { monthly: t, rises: k && k.rises ? k.rises : 'prices', untilTaxYear: k && Number.isFinite(+k.untilTaxYear) ? +k.untilTaxYear : box.thisTaxYear };
}

/**
 * The card at the top of This period on a gilt ladder plan (index.html ladderDecisionCardHtml), when the one reader has the
 * year: the income step as all income together, in this tax year's money, and what makes it up (`TY.planYear`); and what is
 * taken a month, labelled by where it comes from. `g` formats pounds.
 */
export function takeStepHtml(TY, g) {
  const P = TY.planYear;
  const O = P.opening || null;
  // the tax year the pension opens part-way: the pounds for the months, each with its months, from the one reader
  // (src/reading/planMonth.js `opening`, in this tax year's money), as the card's own figures for the ladder say them; the
  // State Pension, other income and a lump sum for the same months. Every other year: each part a year, as before
  const k = O ? O.months / 12 : 1;
  const parts = [P.sp >= 1 ? 'State Pension ' + g(P.sp * k) : '', P.other >= 1 ? 'other income ' + g(P.other * k) : '', +P.lump >= 1 ? 'a lump sum ' + g(P.lump * k) : '',
    O ? 'from your pension ' + g(O.pension) + ' for the ' + O.open + ' month' + (O.open === 1 ? '' : 's') + ' ' + O.openSpan : 'from your pension ' + g(P.pension != null ? P.pension : P.monthly * 12),
    O ? (Math.round(O.closed) >= 1 ? 'from money outside your pension ' + g(O.closed) + ' for the ' + O.before + ' month' + (O.before === 1 ? '' : 's') + ' ' + O.beforeSpan + ', before it opens' : '')
      : Math.round(+P.closed || 0) >= 1 ? 'from money outside your pension before it opens ' + g(P.closed) : '',
    O ? (Math.round(O.closedUnpaid) >= 1 ? 'not paid ' + g(O.closedUnpaid) + ' of the ' + O.before + ' month' + (O.before === 1 ? '' : 's') + ' ' + O.beforeSpan + ', before it opens' : '')
      : Math.round(+P.closedUnpaid || 0) >= 1 ? 'not paid, before your pension opens ' + g(P.closedUnpaid) : ''].filter(Boolean);
  return '<div><div class="hint">Income step this year, all income together</div><div style="font-size:20px;font-weight:600;" id="ladStepAll">' + g(P.all) + (O ? ' a year' : '') + '</div>'
    + '<div class="hint">' + (O ? 'In this tax year’s money, for the ' + O.months + ' months ' + O.span + ': ' + parts.join(' + ') : parts.join(' + ') + ' a year') + '</div></div>';
}
const TAKE_LABELS = Object.freeze({ kept: 'You take, before tax from your pension', setUp: 'This tax year is set up to take, before tax from your pension', plan: 'Your plan sets out, before tax from your pension' });
export function takeMonthHtml(TY, g) {
  return '<div><div class="hint">' + (TAKE_LABELS[TY.from] || TAKE_LABELS.plan) + '</div><div style="font-size:20px;font-weight:600;color:var(--accent);" id="ladTakeMonthly">' + g(TY.monthly) + ' / month</div>';
}

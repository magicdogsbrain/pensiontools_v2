/**
 * The form and what you take, on the page (lifted out of index.html's inline script): what is taken this tax year by the one
 * reader (src/reading/takeFromPension.js takeOfYear, the plan's month by src/reading/planMonth.js), the box on This period
 * (src/ui/takeBox.js), "from now on" after a save, a take kept since the plan document was written, and "What you hold, year by
 * year" for the plan document. `d`: { getActiveScenarioAsync, oneTestFor, todayOf, dayKeyOf,
 * saveActiveTakingNow, showToast, heldYearsOf, strategyPlanFor }.
 */
import { takeOfYear, takeLeadWords } from '../reading/takeFromPension.js';
import { lastPlanYearOf, wayOfPlan } from '../reading/planMonth.js';
import { takeBoxOf, drawOfBox, takeChoiceOf, keepOfChoice } from './takeBox.js';
import { takeSinceHtml } from './components/PlanDocumentView.js';

export function installTakeBox(win, doc, d) {
  const $ = (id) => doc.getElementById(id);
  // (the one-month round) the plan's month is known before any future is run (src/reading/planMonth.js): the card paints
  // without waiting for the one test
  async function takeOfYearFor() {
    const sc = await d.getActiveScenarioAsync().catch(() => null);
    if (!sc) return null;
    const now = d.todayOf();
    const t = takeOfYear({ plan: sc, today: d.dayKeyOf(now) });
    return t ? { ...t, lastTaxYear: lastPlanYearOf(sc, { now }), ...wayOfPlan(sc), planId: sc.id != null ? String(sc.id) : null } : null;
  }
  /** What is taken this tax year and the plan's own figure, said by the one reader; null when the plan's years cannot be read. */
  async function takeLeadFor() {
    const t = await takeOfYearFor().catch(() => null);
    return t ? { taxYear: t.taxYear, ...takeLeadWords(t), planYear: t.planYear || null, monthly: t.monthly, from: t.from, kept: t.kept || null, lastTaxYear: t.lastTaxYear, way: t.way, wayName: t.wayName, fixed: t.fixed, counts: t.counts, tries: t.tries, planId: t.planId || null } : null;
  }
  function takeTypedChanged() {
    const el = $('entryTakeChoice'), input = $('entryTake');
    const c = takeChoiceOf(win._takeBox, input ? input.value : '');
    if (!el) return;
    el.hidden = !c;
    if (!c) return;
    // (takeBox.takeChoiceOf decides) no "now" where the way's test does not count a sum kept: that choice hidden, "once" ticked
    const a = $('entryTakeNowWords'), b = $('entryTakeOnceWords');
    const nowLabel = a && a.closest('label');
    if (nowLabel) { nowLabel.hidden = !c.now; nowLabel.style.display = c.now ? 'flex' : 'none'; }   // its own style sets display
    if (a) a.textContent = c.now || '';
    if (b) b.textContent = c.once;
    if (!c.now) { const once = doc.querySelector('input[name="entryTakeKeep"][value="once"]'); if (once) once.checked = true; }
  }
  /**
   * The box filled from the one reader, on every way (takeBox.takeBoxOf, the one rule): shown wherever the reader knows the
   * year; filled with what the person said they take, or on a gilt ladder and the scheduled floor the year's set-up or the plan's
   * figure; left empty on every other way, the figure said beside it.
   */
  // what the person typed in the box, for the plan and the period in the form: { month, of }. The page draws the way's card more
  // than once while This period reads the plan; a box drawn again for the same plan and period keeps what was typed (another
  // period, or another plan opened, is filled afresh: a sum typed on one plan is never left in another's box)
  let typed = null, filledFor = null;
  const monthNow = () => { const m = $('entryMonth'); return m ? m.value : ''; };
  function fillTakeBox(lead) {
    const row = $('entryTakeRow'), input = $('entryTake'), hint = $('entryTakeHint');
    const box = takeBoxOf(lead);
    win._takeBox = box;
    if (!row || !input) return;
    row.hidden = !box;
    if (hint) { hint.hidden = !box; hint.textContent = box ? box.hint : ''; }
    filledFor = lead && lead.planId != null ? String(lead.planId) : null;
    const keep = typed && box && typed.month === monthNow() && typed.of === filledFor;
    if (!keep) { typed = null; input.value = box && box.value != null ? String(box.value) : ''; }
    takeTypedChanged();
  }
  /** The box typed in by the person (the form's input handler). */
  function takeTyped() {
    typed = { month: monthNow(), of: filledFor };
    takeTypedChanged();
  }
  /** The month's draw to hand the calculation for `dateStr`: the month in the form only, never a month filled in. */
  function takeDrawFor(dateStr) {
    const input = $('entryTake'), m = $('entryMonth'), row = $('entryTakeRow');
    const draw = input && m && m.value === dateStr && row && !row.hidden ? drawOfBox(win._takeBox, input.value) : null;
    // another sum than the box was filled with: This period's rows gain one at it (src/ui/thisPeriodUi.js thisPeriodTake), only
    // on a way whose test can run on a sum in pounds (`tries`: elsewhere there is no such row, and nothing is asked of the test)
    const box = win._takeBox;
    if (draw != null && box && box.tries && draw !== box.value && typeof win.thisPeriodTake === 'function') {
      const choice = doc.querySelector('input[name="entryTakeKeep"]:checked');
      const keep = keepOfChoice(box, input.value, 'now');
      const until = choice && choice.value === 'now' && keep ? keep.untilTaxYear : box.thisTaxYear;
      Promise.resolve(win.thisPeriodTake({ monthly: draw, untilTaxYear: until, rises: keep && choice && choice.value === 'now' ? keep.rises : 'prices' })).catch(() => {});
    }
    return draw;
  }
  /** After the record is saved: "from now on" keeps the sum as what is taken. True when kept. */
  async function keepTakeIfChosen() {
    const input = $('entryTake');
    const choice = doc.querySelector('input[name="entryTakeKeep"]:checked');
    const box = win._takeBox;
    const said = keepOfChoice(box, input ? input.value : '', choice ? choice.value : null);
    if (!said || !box) return false;
    const res = await d.saveActiveTakingNow(said, { years: { thisTaxYear: box.thisTaxYear, lastTaxYear: box.lastTaxYear } }).catch((e) => ({ ok: false, problems: [e.message] }));
    if (!res || !res.ok) { d.showToast('What you take was not kept: ' + ((res && res.problems) || []).join(' '), 'error', 6000); return false; }
    win._oneTest = null;
    return true;
  }
  /** A take kept since the plan document was written: listed, the document not rewritten. */
  async function takeSinceNow(pdoc) {
    try { const sc = await d.getActiveScenarioAsync(); const t = sc ? takeOfYear({ plan: sc, today: d.dayKeyOf(d.todayOf()) }) : null; return t && t.from === 'kept' ? takeSinceHtml(pdoc, t.kept, wayOfPlan(sc)) : ''; } catch { return ''; }
  }
  /** "What you hold, year by year" for the plan document: the one test's run on what is held (`settings` the plan's), as Moving reads it. */
  async function heldYearsNow(settings) {
    try {
      const one = await d.oneTestFor(settings);
      return one && one.today && one.today.held && one.r && one.r.asHeld ? d.heldYearsOf({ plan: await d.getActiveScenarioAsync().catch(() => null), T: one.today, planOf: d.strategyPlanFor, r: one.r }) : null;
    } catch { return null; }
  }
  win.takeTypedChanged = takeTyped;
  return { takeLeadFor, fillTakeBox, takeDrawFor, keepTakeIfChosen, takeSinceNow, heldYearsNow };
}

/**
 * The form and what you take, on the page (lifted out of index.html's inline script): what is taken this tax year by the one
 * reader (src/reading/takeFromPension.js takeOfYear, the plan's month by src/reading/planMonth.js), the box on This period
 * (src/ui/takeBox.js), "from now on" after a save, a take kept since the plan document was written, and "What you hold, year by
 * year" for the plan document. `d`: { getActiveScenarioAsync, oneTestFor, todayOf, dayKeyOf,
 * saveActiveTakingNow, showToast, heldYearsOf, strategyPlanFor }.
 */
import { takeOfYear, takeLeadWords } from '../reading/takeFromPension.js';
import { lastPlanYearOf } from '../reading/planMonth.js';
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
    return t ? { ...t, lastTaxYear: lastPlanYearOf(sc, { now }) } : null;
  }
  /** What is taken this tax year and the plan's own figure, said by the one reader; null when the plan's years cannot be read. */
  async function takeLeadFor() {
    const t = await takeOfYearFor().catch(() => null);
    return t ? { taxYear: t.taxYear, ...takeLeadWords(t), planYear: t.planYear || null, monthly: t.monthly, from: t.from, kept: t.kept || null, lastTaxYear: t.lastTaxYear } : null;
  }
  function takeTypedChanged() {
    const el = $('entryTakeChoice'), input = $('entryTake');
    const c = takeChoiceOf(win._takeBox, input ? input.value : '');
    if (!el) return;
    el.hidden = !c;
    if (c) { const a = $('entryTakeNowWords'), b = $('entryTakeOnceWords'); if (a) a.textContent = c.now; if (b) b.textContent = c.once; }
  }
  /** The box filled from the one reader; shown on a way whose take the reader knows. */
  function fillTakeBox(lead) {
    const row = $('entryTakeRow'), input = $('entryTake'), hint = $('entryTakeHint');
    const box = takeBoxOf(lead);
    win._takeBox = box;
    if (!row || !input) return;
    row.hidden = !box;
    if (hint) { hint.hidden = !box; hint.textContent = box ? box.hint : ''; }
    input.value = box && box.value != null ? String(box.value) : '';
    takeTypedChanged();
  }
  /**
   * (7.45.0) Pots & Valves, Buckets in order, Floor & Flex: the box shown empty on a year the way shares between the pension and
   * the money outside it, with nothing said or set up (takeBox.takeBoxOf), the plan's income line beside it; and filled with
   * what the person said they take and kept, which every test counts and the month then takes (a sum kept from the empty box
   * would otherwise vanish from the form that took it). Otherwise hidden, as before: a tax year's set-up on these ways is not
   * put in the box.
   */
  async function fillSharedYearBox() {
    const lead = await takeLeadFor().catch(() => null);
    fillTakeBox(lead && (lead.from === 'none' || lead.from === 'kept') ? lead : null);
  }
  /** The month's draw to hand the calculation for `dateStr`: the month in the form only, never a month filled in. */
  function takeDrawFor(dateStr) {
    const input = $('entryTake'), m = $('entryMonth'), row = $('entryTakeRow');
    const draw = input && m && m.value === dateStr && row && !row.hidden ? drawOfBox(win._takeBox, input.value) : null;
    // another sum than the box was filled with: This period's rows gain one at it (src/ui/thisPeriodUi.js thisPeriodTake)
    const box = win._takeBox;
    if (draw != null && box && draw !== box.value && typeof win.thisPeriodTake === 'function') {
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
    try { const sc = await d.getActiveScenarioAsync(); const t = sc ? takeOfYear({ plan: sc, today: d.dayKeyOf(d.todayOf()) }) : null; return t && t.from === 'kept' ? takeSinceHtml(pdoc, t.kept) : ''; } catch { return ''; }
  }
  /** "What you hold, year by year" for the plan document: the one test's run on what is held (`settings` the plan's), as Moving reads it. */
  async function heldYearsNow(settings) {
    try {
      const one = await d.oneTestFor(settings);
      return one && one.today && one.today.held && one.r && one.r.asHeld ? d.heldYearsOf({ plan: await d.getActiveScenarioAsync().catch(() => null), T: one.today, planOf: d.strategyPlanFor, r: one.r }) : null;
    } catch { return null; }
  }
  win.takeTypedChanged = takeTypedChanged;
  return { takeLeadFor, fillTakeBox, fillSharedYearBox, takeDrawFor, keepTakeIfChosen, takeSinceNow, heldYearsNow };
}

/**
 * The form and what you take, on the page (lifted out of index.html's inline script): what is taken this tax year by the one
 * reader (src/reading/takeFromPension.js takeOfYear) on the one test's run from today, the box on This period
 * (src/ui/takeBox.js), "from now on" after a save, a take kept since the plan document was written, and "What you hold, year by
 * year" for the plan document. `d`: { getActiveScenarioAsync, getStressSettingsAsync, oneTestFor, todayOf, dayKeyOf,
 * saveActiveTakingNow, showToast, heldYearsOf, strategyPlanFor }.
 */
import { takeOfYear, takeLeadWords } from '../reading/takeFromPension.js';
import { takeBoxOf, drawOfBox, takeChoiceOf, keepOfChoice } from './takeBox.js';
import { takeSinceHtml } from './components/PlanDocumentView.js';

export function installTakeBox(win, doc, d) {
  const $ = (id) => doc.getElementById(id);
  async function takeOfYearFor(settings) {
    const sc = await d.getActiveScenarioAsync().catch(() => null);
    if (!sc) return null;
    const one = await d.oneTestFor(settings).catch(() => null);
    if (!one || !one.today || !one.r || !one.p) return null;
    const t = takeOfYear({ plan: sc, today: d.dayKeyOf(d.todayOf()), runP: one.p, runR: one.r });
    const first = Math.round(+(one.p.runFirstTaxYear || one.p.firstTaxYear) || 0);
    return t ? { ...t, lastTaxYear: first > 0 && +one.p.durationYears > 0 ? first + Math.round(+one.p.durationYears) - 1 : null } : null;
  }
  /** What is taken this tax year and the plan's own figure, said by the one reader; null with no run to read. */
  async function takeLeadFor(settings) {
    const t = await takeOfYearFor(settings).catch(() => null);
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
    input.value = box ? String(box.value) : '';
    takeTypedChanged();
  }
  /** The month's draw to hand the calculation for `dateStr`: the month in the form only, never a month filled in. */
  function takeDrawFor(dateStr) {
    const input = $('entryTake'), m = $('entryMonth'), row = $('entryTakeRow');
    return input && m && m.value === dateStr && row && !row.hidden ? drawOfBox(win._takeBox, input.value) : null;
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
  /** "What you hold, year by year" for the plan document: the one test's run on what is held, as Moving reads it. */
  async function heldYearsNow() {
    try {
      const one = await d.oneTestFor(await d.getStressSettingsAsync());
      return one && one.today && one.today.held && one.r && one.r.asHeld ? d.heldYearsOf({ plan: await d.getActiveScenarioAsync().catch(() => null), T: one.today, planOf: d.strategyPlanFor, r: one.r }) : null;
    } catch { return null; }
  }
  win.takeTypedChanged = takeTypedChanged;
  return { takeLeadFor, fillTakeBox, takeDrawFor, keepTakeIfChosen, takeSinceNow, heldYearsNow };
}

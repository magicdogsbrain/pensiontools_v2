/**
 * One entry a month (the one-entry round): "Paste from my platform" on This period. The overlay is the one Moving pastes in
 * (index.html openPasteHoldings, `p === 'month'`); this module is what differs:
 *
 *   remembered(ctx, read, wrapper, draft)  the rows read, with an answer already given for a line on the saved list taken again
 *                                          (HoldingsPaste.rememberedAnswersOf; Moving's paste too, never a list to test)
 *   fill(ctx)                              the paste applied to the saved list as on Moving (HoldingsPaste.applyPaste, with
 *                                          "This paste is everything in this account" when ticked), the month's boxes filled
 *                                          with the list's totals (MonthPaste.monthBoxesOf); the list kept for Save to History
 *   save(decision, write)                  Save to History: a paste whose figures are still in the boxes for that month goes
 *                                          with the record (`list`) and is saved as the plan's list; otherwise the record alone
 *   win.setPasteEverything(on)             the preview's choice, off by default
 *
 * Typing the figures by hand stays as it was: a figure changed after the paste leaves the list out of the record.
 */
import { applyPaste, rememberedAnswersOf, categorise } from '../services/HoldingsPaste.js';
import { stampHoldings } from '../services/HoldingsRecord.js';
import { todayOf } from '../reading/clock.js';
import { monthBoxesOf, sameAsBoxes, pastedNote } from '../services/MonthPaste.js';

const LIST_TARGETS = ['hold', 'month'];

export function installMonthPaste(win, doc, { paint, persist, toast, setEntryMode }) {
  const el = (id) => doc.getElementById(id);
  let pending = null;

  function remembered(ctx, read, wrapper, draft) {
    if (!ctx || !LIST_TARGETS.includes(ctx.p)) return read;
    const said = rememberedAnswersOf(ctx.p === 'month' ? ctx.saved : (draft || ctx.saved), read, wrapper);
    return read.map((r) => (said[r.line] ? categorise(r, said[r.line]) : r));
  }

  function fill(ctx) {
    const answers = {};
    for (const m of ctx.matched) if (m && m.category) answers[m.line] = m.category;
    const merged = applyPaste(ctx.saved, ctx.parsed.rows, answers, ctx.wrapper, { today: todayOf(), orders: ctx.orders, everything: !!ctx.everything });
    const boxes = monthBoxesOf(merged.record);
    el('pasteHoldingsOverlay')?.remove();
    if (!boxes) { toast('Nothing in the paste had a value to fill the month with.', 'error'); return; }
    if (!el('entryPlatTotal') && setEntryMode) setEntryMode('platform');
    const put = (id, v) => { const b = el(id); if (b && v != null) { b.value = String(Math.round(v)); b.dispatchEvent(new win.Event('input', { bubbles: true })); } };
    if (ctx.wrapper === 'ISA') put('entryIsa', boxes.isa);
    else if (ctx.wrapper === 'SIPP') {
      put('entryPlatTotal', boxes.total); put('entryPlatCash', boxes.cash);
      if (el('entryPlatShares')) { put('entryPlatShares', boxes.shares); put('entryPlatOther', boxes.other); }
      if (el('entryPlatBonds')) put('entryPlatBonds', boxes.bonds);
      if (el('entryPlatDiversifiers')) put('entryPlatDiversifiers', boxes.other);
      if (boxes.isa != null) put('entryIsa', boxes.isa);
    }
    if (typeof win.paintPotBoxes === 'function') win.paintPotBoxes();
    pending = { list: merged.record, boxes, month: (el('entryMonth') && el('entryMonth').value) || null, wrapper: ctx.wrapper };
    const note = el('entryPasteNote'); if (note) note.textContent = pastedNote(boxes, { lines: (merged.record.lines || []).length });
  }

  /** The pasted list, when the boxes still hold its figures for the month being saved (else null). */
  function pendingFor(decision) {
    if (!pending || !decision) return null;
    if (pending.month && String(decision.date || decision.month || '').slice(0, 7) !== pending.month) return null;
    if (pending.wrapper !== 'SIPP') return pending;
    const v = (id) => { const b = el(id); return b && b.value !== '' ? +b.value : 0; };
    const typed = { total: v('entryPlatTotal'), cash: v('entryPlatCash') };
    if (el('entryPlatShares')) { typed.shares = v('entryPlatShares'); typed.other = v('entryPlatOther'); }
    return sameAsBoxes(pending.boxes, typed) ? pending : null;
  }

  async function save(decision, write) {
    const P = pendingFor(decision);
    const list = P ? stampHoldings(P.list, todayOf(), 'paste') : null;
    const r = await write(list ? { ...decision, list } : decision);
    if (list) {
      try { await persist(list, 'paste'); } catch (e) { toast('The month is saved; the list could not be: ' + e.message, 'error'); }
      pending = null;
      const note = el('entryPasteNote'); if (note) note.textContent = '';
    }
    return r;
  }

  win.setPasteEverything = (on) => { const ctx = win._pasteCtx; if (!ctx) return; ctx.everything = !!on; paint(); };
  return { remembered, fill, save };
}

/**
 * Monthly entry — the form's two views and the helpers the Decision tool's entry card uses (6.23).
 *
 * The platform view (decision 10) asks for what a platform shows: pension total, of which cash, of which bond funds
 * or gilts (a plan with a gold-and-trend sleeve keeps that box; a gilt-ladder plan asks only total and cash). Entry
 * by type (shares / bonds / cash / diversifiers, or per fund) stays as an option. Whichever view is used, the four
 * by-type boxes (#entryEquity, #entryBond, #entryCash, #entryDiversifier) end up holding the per-type figures the
 * rest of the form and the engine read — so nothing downstream changes.
 *
 * Inline handlers are plain calls (the no-eval grammar in src/ui/inlineHandlers.js). The shell installs the window
 * functions through installMonthlyEntryHandlers.
 */
import { platformBoxes, splitFromPlatform, prefillFromHistory, prefillFromHeld, prefillNote, enteredBlock, isaPrefillOf } from '../services/MonthlyEntry.js';
import { firstMonthNotRecorded } from '../services/YearPlan.js';
import { CONTRACT_IDS } from '../services/DecisionOverlay.js';   // the ways that pay by contract (a gilt ladder): total and cash only

export const ENTRY_MODE_KEY = 'pt.entryMode';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const el = (id) => (typeof document === 'undefined' ? null : document.getElementById(id));
const val = (id) => { const e = el(id); return e ? e.value : ''; };
const setVal = (id, v) => { const e = el(id); if (e) e.value = v == null ? '' : String(v); };
let lastOpts = { contract: false, hasDiversifiers: false };
/** The platform boxes' ids, every one the view can draw (7.27.0: shares and other on a gilt-ladder plan). */
const PLATFORM_IDS = ['entryPlatTotal', 'entryPlatCash', 'entryPlatBonds', 'entryPlatDiversifiers', 'entryPlatShares', 'entryPlatOther'];

/** The view in use for this browser: the platform view unless the person chose "by type". */
export function currentEntryMode() {
  try { const m = localStorage.getItem(ENTRY_MODE_KEY); if (m === 'type' || m === 'platform') return m; } catch (e) { /* storage blocked */ }
  return 'platform';
}

/** The platform view's boxes, the pre-fill note and the switch to entry by type. */
export function platformEntryHtml(opts = {}) {
  const boxes = platformBoxes(opts);
  let h = '<div class="form-grid">';
  for (const b of boxes) {
    h += '<div class="form-group"><label>' + esc(b.label) + ' <span class="hlp" tabindex="0" data-tip="' + esc(b.hint) + '">?</span></label>'
      + '<div class="input-with-unit"><span class="unit">£</span><input type="number" id="' + b.id + '" min="0" step="1" inputmode="numeric"></div></div>';
  }
  h += '</div>';
  // (7.27.0) a refusal of what is typed, said beside the boxes (the toast and the line under Calculate say it too)
  h += '<p class="hint" id="entryPlatProblem" role="alert" style="margin:6px 0 0;color:var(--danger, #c0392b);"></p>';
  h += '<p class="hint" id="entryPrefillNote" style="margin:6px 0 0;"></p>';
  h += '<p class="hint" style="margin:6px 0 0;">' + (opts.contract && opts.byKind ? HELD_LINE : opts.contract ? 'The gilts are the total less the cash — no need to add up the rungs.' : 'Shares are whatever is left after the cash' + (boxes.some((b) => b.key === 'bonds') ? ' and the bonds' : '') + (opts.hasDiversifiers ? ' and the gold and trend' : '') + '.')
    + ' <a href="#" class="itemise-link" data-on-click="setEntryMode(\'type\'); return false;">Enter by type instead</a></p>';
  return h;
}

/** The line under a gilt-ladder plan's boxes in the full view (7.27.0). */
export const HELD_LINE = 'The gilts are the rest: the total less the cash, the shares and the other, so there is no need to add up the rungs. The shares and other boxes are for anything in this pension that is not gilts or cash; leave them empty if there is none.';

/**
 * Show one view, hide the other, remember the choice. `opts` ({ contract, hasDiversifiers }) redraws the platform
 * boxes; typed figures survive a redraw.
 */
export function paintEntryMode(mode, opts) {
  if (opts) lastOpts = { ...lastOpts, ...opts };
  const m = mode === 'type' ? 'type' : 'platform';
  try { localStorage.setItem(ENTRY_MODE_KEY, m); } catch (e) { /* storage blocked: the view still paints */ }
  const plat = el('entryPlatform'), byType = el('entryByType');
  if (plat && (opts || !plat.innerHTML)) {
    const keep = {}; for (const id of PLATFORM_IDS) keep[id] = val(id);
    const note = (el('entryPrefillNote') || {}).textContent || '';
    plat.innerHTML = platformEntryHtml(lastOpts);
    for (const [id, v] of Object.entries(keep)) if (v !== '') setVal(id, v);
    const n = el('entryPrefillNote'); if (n) n.textContent = note;
  }
  // (7.27.0) entry by type on a gilt-ladder plan in the full view: the other box too, as the platform view has it
  if (lastOpts.contract && lastOpts.byKind) { const g = el('entryDiversifierGroup'); if (g) g.style.display = ''; }
  if (plat) plat.style.display = m === 'platform' ? '' : 'none';
  if (byType) byType.style.display = m === 'type' ? '' : 'none';
  const sw = el('entryModeNote');
  paintPotBoxes(lastOpts);
  if (sw) sw.innerHTML = m === 'type' ? 'Entering by type. <a href="#" class="itemise-link" data-on-click="setEntryMode(\'platform\'); return false;">Enter what my platform shows instead</a>' : '';
  return m;
}

/** Re-describe the plan (a strategy switch, a sleeve appearing) without losing what is typed. */
export function configureMonthlyEntry(opts) { return paintEntryMode(currentEntryMode(), opts || {}); }

/**
 * The entry card's shape for a plan: whether its way pays by contract, and whether it has a gold-and-trend sleeve. The full
 * view (7.27.0, `o.byKind`): on a gilt-ladder plan the shares box and the other box, and the statement of what is held
 * (`o.held`, HeldToday.heldTodayOf) for the pre-fill.
 */
export function entryOptionsOf(strategyId, decisionSettings, o = {}) {
  const d = decisionSettings || {};
  const out = { contract: CONTRACT_IDS.includes(strategyId || ''), hasDiversifiers: d.diversifierStart > 0 || !!d.diversifiers };
  if (!o.byKind) return out;
  const held = o.held && o.held.dated && o.held.pension && o.held.pension.byClass ? o.held : null;
  return { ...out, byKind: true, held, ...potsShownOf(o) };
}

/**
 * (the one-entry round) Which of the ISA and the taxable account the form asks for: the ISA as a box unless the plan keeps it
 * aside and never draws it (`isaAside`: one line instead, with its last figure); the taxable account only where one is held
 * (`giaHeld`: the plan's own figure, the last record's, or a line of the list), else one link.
 * `o`: { stress (the plan's Stress settings), history, holdings }.
 */
export function potsShownOf(o = {}) {
  const st = o.stress || {};
  const hist = Array.isArray(o.history) ? o.history : [];
  const last = hist.filter((h) => h && h.date).slice().sort((a, b) => String(a.date).localeCompare(String(b.date))).pop() || null;
  const lines = o.holdings && Array.isArray(o.holdings.lines) ? o.holdings.lines : [];
  const giaHeld = (+st.taxableStart || 0) > 0 || (last && (+last.gia || +last.giaBalance || 0) > 0) || lines.some((l) => l && String(l.wrapper || '').toUpperCase() === 'GIA' && (+l.value || 0) > 0);
  return { isaAside: st.isaDrawdownStrategy === 'hold', giaHeld: !!giaHeld };
}

const pounds = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');
/** The words of the ISA kept aside: one line, its figure as last given, and the way to change it. */
export function isaAsideWords(isa) {
  return 'Your ISA is kept aside and not drawn' + (isa !== '' && isa != null && Number.isFinite(+isa) ? ': ' + pounds(isa) + ', as you last gave it.' : '.');
}

/** Show the ISA box or its one line, and the taxable account's boxes or the link to them (potsShownOf). */
export function paintPotBoxes(opts = lastOpts) {
  const o = opts || {};
  const isaGroup = el('entryIsaGroup'), aside = el('entryIsaAside');
  const isaShown = !o.isaAside || o.isaOpen;
  if (isaGroup) isaGroup.style.display = isaShown ? '' : 'none';
  if (aside) {
    aside.hidden = isaShown;
    if (!isaShown) aside.innerHTML = esc(isaAsideWords(val('entryIsa'))) + ' <a href="#" class="itemise-link" data-on-click="showIsaBox(); return false;">Change it</a>';
  }
  const giaShown = !!o.giaHeld || !!o.giaOpen;
  for (const id of ['entryGiaGroup', 'entryGiaBasisGroup']) { const g = el(id); if (g) g.style.display = giaShown ? '' : 'none'; }
  const offer = el('entryGiaOffer'); if (offer) offer.hidden = giaShown;
}

/**
 * Another plan opened: the entry card takes that plan's WHOLE shape (never merged onto the plan open before, whose ladder
 * shape would leave the bonds box empty and Calculate reading every pound as shares).
 */
export function resetMonthlyEntry(opts) {
  lastOpts = { contract: false, hasDiversifiers: false, byKind: false, held: null, ...(opts || {}) };
  return paintEntryMode(currentEntryMode(), lastOpts);
}

/** The figures the engine runs on, from whichever view is showing; the by-type boxes are written either way. `paidAhead`: the
 * "This month's payment has already been made" tick, which dated the entry a month on (togglePaidThisMonth) — the record says so
 * (models/Decision.js), so the preview's "This month" never reads the month before it as one that was missed. */
export function readMonthlyEntry(opts) {
  if (opts) lastOpts = { ...lastOpts, ...opts };
  const paidAhead = !!(el('entryPaidThisMonth') || {}).checked;
  const n = (id) => { const v = val(id); return v === '' ? 0 : (parseFloat(v) || 0); };
  if (currentEntryMode() === 'type') {
    const split = { equity: n('entryEquity'), bond: n('entryBond'), cash: n('entryCash'), diversifier: n('entryDiversifier') };
    return { ...split, problem: null, entered: enteredBlock('type', split, split), paidAhead };
  }
  // (7.27.0) a gilt-ladder plan in the full view: the shares and the other as typed (empty is none); the other is kept where a
  // plan with a sleeve keeps it (`typed.diversifiers`), the shares in the split the record keeps — no new key on the record
  const held = lastOpts.contract && lastOpts.byKind;
  const typed = { total: val('entryPlatTotal'), cash: val('entryPlatCash'), bonds: val('entryPlatBonds'), diversifiers: held ? val('entryPlatOther') : val('entryPlatDiversifiers') };
  const s = splitFromPlatform(held ? { ...typed, shares: val('entryPlatShares'), other: val('entryPlatOther') } : typed, lastOpts);
  showProblem(s.problem);
  if (s.problem) return { ...s, entered: null, paidAhead };
  setVal('entryEquity', s.equity); setVal('entryBond', s.bond); setVal('entryCash', s.cash); setVal('entryDiversifier', s.diversifier);
  return { ...s, entered: enteredBlock('platform', typed, s), paidAhead };
}

/** The refusal beside the boxes (7.27.0): the words, or nothing. */
function showProblem(problem) { const p = el('entryPlatProblem'); if (p) p.textContent = problem || ''; }

/** Switch views, carrying the figures across (platform → type derives the split; type → platform adds up). */
export function setEntryMode(mode) {
  if (mode === 'type' && currentEntryMode() === 'platform') { readMonthlyEntry(); }
  else if (mode === 'platform' && currentEntryMode() === 'type') {
    const n = (id) => parseFloat(val(id)) || 0;
    const e = n('entryEquity'), b = n('entryBond'), c = n('entryCash'), d = n('entryDiversifier');
    if (e + b + c + d > 0) {
      setVal('entryPlatTotal', e + b + c + d); setVal('entryPlatCash', c); setVal('entryPlatBonds', lastOpts.contract ? '' : b); setVal('entryPlatDiversifiers', d || '');
      if (lastOpts.contract && lastOpts.byKind) { setVal('entryPlatShares', e || ''); setVal('entryPlatOther', d || ''); }   // (7.27.0) the kinds carried across
    }
  }
  return paintEntryMode(mode);
}

/** The record the boxes were last filled from ('YYYY-MM', or null): what prefillForEntryMonth compares against. */
let lastPrefillFrom = null;
/** This calendar month as the month box holds it ('YYYY-MM'), by the browser's clock, as the planner's getCurrentMonth reads it. */
const thisMonth = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
/**
 * The month the pre-fill is for: `opts.month` when given outright; else the month box's value when it is EARLIER than
 * this calendar month — a month that was missed, being filled in — and null otherwise. The box at this month or later is
 * the ordinary entry, filled from the latest record as it always was: so a plan whose latest record is dated a month on
 * by "This month's payment has already been made" reopens with that record's figures, not the one before it, and never
 * blank when it is the only record.
 */
const entryMonthOf = (opts) => {
  if (opts && typeof opts.month === 'string' && opts.month) return opts.month;
  const m = val('entryMonth');
  return m && m < thisMonth() ? m : null;
};

/**
 * What the boxes are filled from: the record the entry's month reads from (prefillFromHistory); (7.27.0) on a gilt-ladder plan
 * in the full view, this month's entry, a statement of what is held newer than the last record instead (its kinds).
 */
function prefillOf(history, month) {
  const p = prefillFromHistory(history, { ...lastOpts, month });
  if (lastOpts.contract && lastOpts.byKind && !month) { const h = prefillFromHeld(lastOpts.held, p ? p.from : null); if (h) return h; }
  return p;
}

/**
 * Fill both views from the record the entry's month reads from and say so; nothing recorded leaves them blank. A month
 * earlier than this calendar month in the month box (#entryMonth), or one `opts.month` gives, that is earlier than the
 * latest record — a month that was missed — is filled from the record before it, never a later month's
 * (prefillFromHistory); this month or later is filled from the latest record, as always.
 */
export function prefillMonthlyEntry(history, opts) {
  if (opts) { const { month, ...rest } = opts; lastOpts = { ...lastOpts, ...rest }; }
  const month = entryMonthOf(opts);
  const p = prefillOf(history, month);
  const held = lastOpts.contract && lastOpts.byKind;
  lastPrefillFrom = p ? p.from : null;
  const note = el('entryPrefillNote'); if (note) note.textContent = prefillNote(p, month || val('entryMonth') || null);
  showProblem(null);
  // the ISA as last typed, less that month's ISA draw (7.12.0); blank when no record carries one
  setVal('entryIsa', isaPrefillOf(history, month));
  paintPotBoxes(lastOpts);   // the ISA kept aside says its figure as last given
  if (!p) { for (const id of ['entryPlatTotal', 'entryPlatCash', 'entryPlatBonds', 'entryPlatDiversifiers', 'entryPlatShares', 'entryPlatOther', 'entryEquity', 'entryBond', 'entryCash']) setVal(id, ''); return null; }
  setVal('entryPlatTotal', p.total); setVal('entryPlatCash', p.cash); setVal('entryPlatBonds', lastOpts.contract ? '' : p.bonds); setVal('entryPlatDiversifiers', p.diversifiers || '');
  if (held) { setVal('entryPlatShares', p.shares || ''); setVal('entryPlatOther', p.other || ''); }
  const s = splitFromPlatform(held ? { ...p, shares: p.shares, other: p.other } : p, lastOpts);
  if (!s.problem) { setVal('entryEquity', s.equity); setVal('entryBond', s.bond); setVal('entryCash', s.cash); setVal('entryDiversifier', s.diversifier); }
  return p;
}

/**
 * The entry card opened on a plan (7.12.0): the month box set to the first month with no record (YearPlan.firstMonthNotRecorded:
 * the one month to record, or, where this month and later are recorded already, the first month after them), then the boxes
 * filled for it. The "already been made" tick starts off (the month it moved belongs to the card as it was before).
 */
export function openMonthlyEntry(history, opts) {
  // the card opens afresh on this plan: "This month's payment has already been made" is off, with no note, until it is ticked
  // here (a tick left from the plan open before would mark this plan's record paid ahead, and its note name that plan's month)
  { const tick = el('entryPaidThisMonth'); if (tick) tick.checked = false; const note = el('entryPaidNote'); if (note) note.textContent = ''; }
  // the first month with no record (YearPlan.firstMonthNotRecorded): the one month to record, or, where this month and the next
  // are recorded already (a record made with "this month's payment has already been made"), the first month after them
  const t = { month: firstMonthNotRecorded({ decisionTool: { history: Array.isArray(history) ? history : [] } }, thisMonth()) };
  // the box moved: tell the form, so the line under Calculate names the same month as the box (7.12.0 round 3, walker 10:
  // "Press Calculate to work out November 2026" beside a box set to October); an input event, so nothing is filled twice
  if (t.month && t.month !== (el('entryMonth') && el('entryMonth').value)) { setVal('entryMonth', t.month); const b = el('entryMonth'); if (b) b.dispatchEvent(new Event('input', { bubbles: true })); }
  return prefillMonthlyEntry(history, opts);
}

/**
 * The month box has changed — a missed month typed in, or set by the hand-over from the preview (OpenPlace): fill the
 * boxes again only when the record to fill from is a different one. Moving the month on, or to a month that reads from
 * the same record, leaves whatever is typed alone; this month or later reads from the latest record (entryMonthOf), so
 * the hand-over on this month changes nothing.
 * @returns the pre-fill made, or null when nothing moved
 */
export function prefillForEntryMonth(history, opts) {
  const p = prefillOf(history, entryMonthOf(opts));
  if ((p ? p.from : null) === lastPrefillFrom) return null;
  return prefillMonthlyEntry(history, opts);
}

// ---- Helpers moved out of the shell (they were index.html's; same behaviour) ----

/**
 * Soft plausibility guard for fund values. If ALL THREE pots are under £10k the person has most likely typed
 * thousands (250 meaning £250,000). Ask before proceeding — a genuinely small or depleted set of pots can still
 * confirm and continue. ISA is excluded (it can legitimately be small or zero).
 */
export async function confirmFundsIfLow(equity, bond, cash, appConfirm) {
  const LOW = 10000;
  if (equity < LOW && bond < LOW && cash < LOW && (equity + bond + cash) > 0) {
    const fmt = (n) => '£' + Math.round(n || 0).toLocaleString();
    return await appConfirm(`These fund values look low — Shares ${fmt(equity)}, Bonds ${fmt(bond)}, Cash ${fmt(cash)}.\n\nEnter whole pounds (250000, not 250).\n\nContinue anyway?`);
  }
  return true;
}

/**
 * Installs the entry card's window functions: the per-fund popup, the "record what you hold" nudge, the taxable
 * account's cost pre-fill and the view switch; and the month box's listener, so a month earlier than the latest record
 * is pre-filled from the record before it.
 * @param {object} deps { holdingsLines: () => [], effectiveSubClass, liveCatalogueEntry, SUB_ASSET_PROFILES, getHistoryAsync, getDecisionSettingsAsync }
 */
export function installMonthlyEntryHandlers(deps) {
  const w = typeof window === 'undefined' ? globalThis : window;
  let modal = { fieldId: null, subtotal: 0 };
  w.setEntryMode = setEntryMode;
  w.showIsaBox = () => { lastOpts = { ...lastOpts, isaOpen: true }; paintPotBoxes(lastOpts); };
  w.showGiaBoxes = () => { lastOpts = { ...lastOpts, giaOpen: true }; paintPotBoxes(lastOpts); };
  w.paintPotBoxes = () => paintPotBoxes(lastOpts);   // after a paste fills the ISA, its line says the new figure
  // A month earlier than this calendar month set in the month box — a month that was missed (a report of 3 Nov
  // 2026: September and November recorded, October not) — reads its pre-fill from the record BEFORE it, not from the
  // latest (prefillForEntryMonth: the boxes are refilled only when the record to fill from changes, so moving the month on
  // leaves what is typed alone). The preview's hand-over sets the box the same way (src/ui/components/OpenPlace.js).
  const monthBox = el('entryMonth');
  if (monthBox && typeof deps.getHistoryAsync === 'function') {
    monthBox.addEventListener('change', async () => {
      // the month the boxes are filled for, said on the box once the fill has landed (data-prefilled-for): the fill reads the
      // records first, so figures typed before it lands would be written over (a GitHub run, 12 Dec 2026)
      const m = monthBox.value; delete monthBox.dataset.prefilledFor;
      try { prefillForEntryMonth(await deps.getHistoryAsync({ limit: 1000 }).catch(() => [])); } catch (e) { /* the boxes stay as they are */ }
      if (monthBox.value === m) monthBox.dataset.prefilledFor = m;
    });
  }
  w.openFundBucketModal = function (bucket, fieldId, title) {
    // The funds to type values for are what you HOLD (the plan record) — a strategy's funds-to-test list is never holdings (6.13.0).
    const bucketFunds = (deps.holdingsLines() || []).filter((f) => { const k = deps.effectiveSubClass(f); return f.ticker && k && deps.SUB_ASSET_PROFILES[k] && deps.SUB_ASSET_PROFILES[k].bucket === bucket; });
    modal = { fieldId, subtotal: 0 };
    el('fundModalTitle').textContent = title;
    const rows = el('fundModalRows');
    if (!bucketFunds.length) rows.innerHTML = '<p style="color:var(--text-muted);">No ' + esc(title.toLowerCase()) + ' listed yet. You can list what you hold on the <strong>Transition</strong> tab and come back, or just type the total into the box.</p>';
    else rows.innerHTML = bucketFunds.map((f) => {
      const cat = deps.liveCatalogueEntry(f.ticker); const prof = deps.SUB_ASSET_PROFILES[deps.effectiveSubClass(f)];
      return '<div style="display:flex; align-items:center; justify-content:space-between; gap:12px; margin:8px 0;"><span><strong>' + esc(f.ticker) + '</strong> <span style="color:var(--text-muted);font-size:12px;">' + esc(cat ? cat.name : (prof ? prof.label : '')) + '</span></span>'
        + '<span style="white-space:nowrap;">£ <input type="number" class="fund-modal-input" data-on-input="updateFundModalSubtotal()" style="width:120px;" placeholder="0"></span></div>';
    }).join('');
    w.updateFundModalSubtotal();
    el('fundBucketModal').style.display = 'flex';
  };
  w.updateFundModalSubtotal = function () {
    let sum = 0; document.querySelectorAll('#fundModalRows .fund-modal-input').forEach((inp) => { sum += (+inp.value || 0); });
    modal.subtotal = sum; el('fundModalSubtotal').textContent = 'Total: £' + Math.round(sum).toLocaleString();
  };
  w.applyFundBucketModal = function () { setVal(modal.fieldId, Math.round(modal.subtotal || 0)); w.closeFundBucketModal(); };
  w.closeFundBucketModal = function () { el('fundBucketModal').style.display = 'none'; };
  // Entry by fund needs a recorded portfolio — nudge to the Transition tab until there is one.
  w.updateEntryTagPrompt = function () {
    const box = el('entryTagPrompt'); if (!box) return;
    const hasTags = (deps.holdingsLines() || []).filter((f) => f.ticker).length > 0;
    if (hasTags) { box.style.display = 'none'; box.innerHTML = ''; return; }
    box.style.display = 'block';
    box.innerHTML = '<div class="alert alert-info" style="font-size:13px;">Once what you hold is listed on the <strong>Transition</strong> tab (paste it from your platform), the <em>enter per fund ▸</em> links let you type each fund\'s value here. Or just type the totals.</div>';
  };
  // Pre-fill the taxable account's cost basis from the last saved month (it must persist between months or CGT
  // cannot be worked out). The balance itself is entered fresh each month.
  w.prefillGiaBasis = async function () {
    try {
      const box = el('entryGiaBasis'); if (!box) return;
      const hist = await deps.getHistoryAsync({ sortDesc: true, limit: 50 });
      const last = hist.find((h) => h.giaBasisAfter != null);
      box.value = last ? Math.round(last.giaBasisAfter) : '';
      const bal = el('entryGia');
      if (bal && last && last.giaBalanceAfter > 0 && (!bal.value || +bal.value === 0)) bal.value = Math.round(last.giaBalanceAfter);
      // No GIA recorded yet: start from the plan's "taxable investments today" (copied from the Stress settings), cost unknown so left blank.
      if (bal && !last && (!bal.value || +bal.value === 0)) { const ds = await deps.getDecisionSettingsAsync(); if (ds && ds.taxableStart > 0) bal.value = Math.round(ds.taxableStart); }
    } catch (e) { /* not signed in yet */ }
  };
}

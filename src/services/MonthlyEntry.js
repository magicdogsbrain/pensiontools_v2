/**
 * Monthly entry, the platform view (decision 10, research/v7/v6-usability-audit.md §2.7 and §5).
 *
 * A platform shows a pension total, a cash figure and what the bond funds or gilts are worth — never "shares,
 * bonds, cash, diversifiers" by type. So the monthly entry asks for what the platform shows and derives the
 * per-type figures the engine has always received:
 *   shares = total − cash − bonds (− gold and trend, when the plan has that sleeve);
 *   a gilt-ladder plan: gilts = total − cash (nobody adds up 22 rungs), no shares.
 * 7.27.0, the full view (`byKind`): a gilt-ladder plan asks two more boxes, both optional and empty by default — shares, and
 * other (gold, trend and the like). The
 * gilts are then the total less the cash, the shares and the other. Left empty, the split is the one it always was. The
 * simple view does not pass `byKind`, so its boxes and split are as before.
 * The record keeps exactly what was typed plus the derived split (`entered`). Pure: no DOM, no storage.
 */

import { potsFromWords } from '../reading/potsFrom.js';

const num = (v) => { if (v === '' || v == null) return null; const n = typeof v === 'number' ? v : +String(v).replace(/[£,\s]/g, ''); return Number.isFinite(n) ? n : null; };
const whole = (v) => Math.round(num(v) || 0);

/** The two boxes a gilt-ladder plan adds in the full view (7.27.0): what the pension holds that is not gilts or cash. */
export const HELD_BOXES = Object.freeze({
  shares: { key: 'shares', id: 'entryPlatShares', label: 'of which shares', hint: 'Share funds and shares inside this pension. Leave it empty if you hold none.' },
  other: { key: 'other', id: 'entryPlatOther', label: 'of which other (gold, trend and the like)', hint: 'Anything else inside this pension that is not gilts, cash or shares. Leave it empty if you hold none.' }
});

/** The boxes the platform view asks for, in order, with their words. */
export function platformBoxes({ contract = false, hasDiversifiers = false, byKind = false } = {}) {
  const held = contract && byKind;
  const boxes = [
    { key: 'total', id: 'entryPlatTotal', label: 'Pension total', hint: held ? 'What your platform shows for the whole pension: everything in it.' : contract ? 'What your platform shows for the whole pension — the gilts and the cash together.' : 'What your platform shows for the whole pension.' },
    { key: 'cash', id: 'entryPlatCash', label: 'of which cash', hint: 'Cash and money-market funds inside the pension.' }
  ];
  if (held) boxes.push({ ...HELD_BOXES.shares }, { ...HELD_BOXES.other });
  if (!contract) boxes.push({ key: 'bonds', id: 'entryPlatBonds', label: 'of which bond funds or gilts', hint: 'Bond funds and any gilts held directly. Shares are the rest.' });
  if (!contract && hasDiversifiers) boxes.push({ key: 'diversifiers', id: 'entryPlatDiversifiers', label: 'of which gold and trend', hint: 'The gold / trend sleeve your plan holds.' });
  return boxes;
}

/**
 * The platform figures → the engine's per-type figures.
 * @returns {{ equity, bond, cash, diversifier, problem: string|null }}
 */
export function splitFromPlatform(typed, { contract = false, hasDiversifiers = false, byKind = false } = {}) {
  const t = typed || {};
  const total = num(t.total);
  if (total == null) return { equity: 0, bond: 0, cash: 0, diversifier: 0, problem: 'Enter the pension total — the one figure your platform shows for the whole pension.' };
  const cash = whole(t.cash);
  // (7.27.0) the full view on a gilt-ladder plan: shares and other as typed (empty is none), the gilts the rest
  const shares = contract && byKind ? whole(t.shares) : 0, other = contract && byKind ? whole(t.other) : 0;
  if (contract && (shares > 0 || other > 0)) {
    const bond = Math.round(total) - cash - shares - other;
    if (bond < 0) return { equity: shares, bond: 0, cash, diversifier: other, problem: HELD_OVER_TOTAL };
    return { equity: shares, bond, cash, diversifier: other, problem: null };
  }
  if (contract) {
    const bond = Math.round(total) - cash;
    if (bond < 0) return { equity: 0, bond: 0, cash, diversifier: 0, problem: 'The cash figure is more than the pension total — check the two figures.' };
    return { equity: 0, bond, cash, diversifier: 0, problem: null };
  }
  const bond = whole(t.bonds);
  const diversifier = hasDiversifiers ? whole(t.diversifiers) : 0;
  const equity = Math.round(total) - cash - bond - diversifier;
  if (equity < 0) return { equity: 0, bond, cash, diversifier, problem: 'The parts add up to more than the pension total — check the figures.' };
  return { equity, bond, cash, diversifier, problem: null };
}

/** The refusal when what is typed beside the gilts comes to more than the total (7.27.0): said beside the boxes; nothing is worked out or saved. */
export const HELD_OVER_TOTAL = 'Your cash, shares and other holdings come to more than the pension total. Nothing is worked out or saved until the figures add up: check them.';

/**
 * The figures to pre-fill from: the latest record's typed figures when it has them (6.23 on), else rebuilt from its
 * per-type figures. For an entry month EARLIER than the latest record — a month that was missed, being filled in — the
 * latest record BEFORE that month, the balances as they stood going into it, never a later month's; a month before
 * every record has nothing to pre-fill from. Records are read, never changed. Null when nothing is recorded.
 * @param {object} [o]  contract; `month` — the entry's 'YYYY-MM', when known
 * @returns {{ from: 'YYYY-MM', total, cash, bonds, diversifiers }|null}
 */
export function prefillFromHistory(history, { contract = false, month = null } = {}) {
  const list = (Array.isArray(history) ? history : []).filter((h) => h && h.date);
  if (!list.length) return null;
  const latestOf = (l) => l.reduce((a, b) => (String(b.date) > String(a.date) ? b : a));
  let last = latestOf(list);
  if (typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) && String(last.date).slice(0, 7) > month) {
    const before = list.filter((h) => String(h.date).slice(0, 7) < month);
    if (!before.length) return null;
    last = latestOf(before);
  }
  const e = last.entered;
  // (7.27.0) a gilt-ladder plan: the record's own kinds too — its shares and other, which the platform view no longer folds into
  // the gilts (the split the record keeps: `entered.split`, else its equity and the "other" it keeps by class)
  const kinds = (o) => (contract ? { ...o, shares: whole(e && e.split ? e.split.equity : last.equity), other: whole(e && e.split ? e.split.diversifier : last.byClass && last.byClass.other) } : o);
  if (e && e.mode === 'platform' && e.typed) {
    return kinds({ from: last.date, total: whole(e.typed.total), cash: whole(e.typed.cash), bonds: whole(e.typed.bonds), diversifiers: whole(e.typed.diversifiers) });
  }
  const equity = whole(last.equity), bond = whole(last.bond), cash = whole(last.cash);
  const diversifiers = e && e.split ? whole(e.split.diversifier) : 0;
  return kinds({ from: last.date, total: equity + bond + cash + diversifiers, cash, bonds: bond, diversifiers });   // a gilt-ladder record's bond figure is its gilts
}

/**
 * (7.27.0) A gilt-ladder plan's pre-fill from a statement of what is held (HeldToday.heldTodayOf) when it is newer than the
 * last record: its kinds — the total, the cash, the shares and the other, the gilts the rest. Null when the reading is a
 * record (prefillFromHistory reads that), has no date or no kinds, or is not newer than `lastFrom` (the last record's month).
 * @returns {{ from: string, fromHeld: string, asOf: string, total, cash, bonds, shares, other, diversifiers }|null}
 */
export function prefillFromHeld(held, lastFrom = null) {
  const h = held && typeof held === 'object' ? held : null;
  const pen = h && h.dated && h.pension ? h.pension : null;
  const c = pen && pen.byClass && typeof pen.byClass === 'object' ? pen.byClass : null;
  if (!c || !pen.asOf || pen.from === 'record') return null;
  const m = String(pen.asOf).slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(m)) return null;
  if (lastFrom && String(lastFrom).slice(0, 7) >= m) return null;
  const shares = whole(c.shares), bonds = whole(c.bonds), cash = whole(c.cash), other = whole(c.other);
  return { from: m, fromHeld: pen.from, asOf: String(pen.asOf), total: shares + bonds + cash + other, cash, bonds, shares, other, diversifiers: other };
}

/**
 * The ISA box's pre-fill (7.12.0): the ISA balance typed on the latest record that carries one (before `month` when the entry is
 * for an earlier month), less that month's own ISA draw — what the ISA holds now, as the person last said. Null when no record
 * carries one (the box then stays blank).
 */
export function isaPrefillOf(history, month = null) {
  let list = (Array.isArray(history) ? history : []).filter((h) => h && h.date && h.isaBalance != null && Number.isFinite(+h.isaBalance));
  if (typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)) list = list.filter((h) => String(h.date).slice(0, 7) < month);
  if (!list.length) return null;
  const last = list.reduce((a, b) => (String(b.date) > String(a.date) ? b : a));
  return Math.max(0, Math.round(+last.isaBalance - (+last.isa || 0)));
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/**
 * Where the boxes were filled from, naming the month of the record they came from (7.32.0): "Filled in from September 2026,
 * the last month recorded: change them to this month’s figures." Never "last month" for the month being worked out
 * (`month`, 'YYYY-MM', the entry's month): a record of that month or later (a month recorded already, or one recorded with
 * "This month's payment has already been made") is said as what was recorded for it.
 */
export function prefillNote(prefill, month = null) {
  if (!prefill || !prefill.from) return '';
  // (7.27.0) a statement of what is held, newer than the last record: where it came from, with its day or month
  if (prefill.fromHeld) return 'Filled in ' + potsFromWords({ from: prefill.fromHeld, asOf: prefill.asOf }).said + ' — change them to this month’s figures.';
  const from = String(prefill.from).slice(0, 7);
  const [y, m] = from.split('-').map(Number);
  const when = MONTHS[m - 1] ? MONTHS[m - 1] + ' ' + y : prefill.from;
  if (typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) && from >= month) return 'Filled in from what you recorded for ' + when + ': change them if your platform shows different figures today.';
  return 'Filled in from ' + when + ', the last month recorded: change them to this month’s figures.';
}

/** What goes on the record: the mode, exactly what was typed, and the split the engine ran on. No undefined. */
export function enteredBlock(mode, typed, split) {
  const clean = (o, keys) => { const out = {}; for (const k of keys) out[k] = whole(o && o[k]); return out; };
  const typedKeys = mode === 'platform' ? ['total', 'cash', 'bonds', 'diversifiers'] : ['equity', 'bond', 'cash', 'diversifier'];
  return { mode: mode === 'platform' ? 'platform' : 'type', typed: clean(typed, typedKeys), split: clean(split, ['equity', 'bond', 'cash', 'diversifier']) };
}

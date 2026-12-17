/**
 * One entry a month (the one-entry round): a paste from a platform on Monthly Entry is the month. The paste is read and
 * applied exactly as on Moving (HoldingsPaste.applyPaste: the same reader, the same "What is this?" answers, an answer
 * already given for a line on the saved list taken again), and the month's boxes are the list's own totals, summed the one
 * way the list is summed everywhere (MovingByClass.heldStatementOf):
 *
 *   monthBoxesOf(list)            → { total, cash, shares, other, bonds, isa, accounts } | null
 *       the pension's total and, of it, cash, shares, other and bonds (gilts and bond funds); every pension account summed in
 *       (`accounts`: each account's own total, where the list names more than one); the ISA's total where the list has one
 *   everythingWords(unseen)       → the words of the choice "This paste is everything in this account", naming the lines
 *       it would take off the list; null when there are none
 *   sameAsBoxes(boxes, typed)     → true when the figures in the boxes are still the paste's (to the pound)
 *
 * On Save to History the list goes with the record (`record.list`, MonthDecision.recordOf) and is saved as the plan's list.
 * Pure: no DOM, no storage.
 */
import { heldStatementOf } from './MovingByClass.js';
import { holdingsLines } from './HoldingsRecord.js';

const num = (v) => (Number.isFinite(+v) ? +v : 0);
const whole = (v) => Math.round(num(v));
const pounds = (v) => '£' + whole(v).toLocaleString('en-GB');

export function monthBoxesOf(list) {
  const st = heldStatementOf(list, '');
  if (!st || !st.pension) return null;
  const p = st.pension;
  const cash = whole(p.cash), shares = whole(p.shares), other = whole(p.other), bonds = whole(p.bonds);
  const total = cash + shares + other + bonds;
  const isa = st.isa ? whole(num(st.isa.cash) + num(st.isa.shares) + num(st.isa.other) + num(st.isa.bonds)) : null;
  // the pension's accounts, where the list names more than one: each one's own total (all of them are in `total`)
  const by = new Map();
  for (const l of holdingsLines(list)) {
    if (!l || String(l.wrapper || 'SIPP').toUpperCase() !== 'SIPP' || !(num(l.value) > 0)) continue;
    const a = typeof l.account === 'string' && l.account.trim() ? l.account.trim() : '';
    by.set(a, (by.get(a) || 0) + num(l.value));
  }
  const accounts = by.size > 1 ? [...by.entries()].map(([name, value]) => ({ name: name || 'Pension', value: whole(value) })) : null;
  return { total, cash, shares, other, bonds, isa, ...(accounts ? { accounts } : {}) };
}

export function everythingWords(unseen) {
  const names = (Array.isArray(unseen) ? unseen : []).map((l) => String((l && (l.name || l.ticker)) || '').trim()).filter(Boolean);
  if (!names.length) return null;
  return 'This paste is everything in this account: lines not in it are taken off my list (' + names.join(', ') + ').';
}

/** The figures in the boxes against the paste's: the same to the pound (an empty box is none). */
export function sameAsBoxes(boxes, typed) {
  if (!boxes || !typed) return false;
  const t = typed || {};
  return ['total', 'cash', 'shares', 'other'].every((k) => !(k in t) || whole(t[k]) === whole(boxes[k]));
}

/** The line under the boxes once a paste has filled them: where the figures came from, and what Save to History does with the list. */
export function pastedNote(boxes, { lines = 0 } = {}) {
  if (!boxes) return '';
  const acc = boxes.accounts ? ' Your ' + boxes.accounts.length + ' pension accounts are summed in: ' + boxes.accounts.map((a) => a.name + ' ' + pounds(a.value)).join(', ') + '.' : '';
  return 'Filled from your paste: ' + lines + ' line' + (lines === 1 ? '' : 's') + ', the pension ' + pounds(boxes.total) + '.' + acc + ' Save to History saves the list with this month’s record.';
}

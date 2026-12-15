/**
 * "What you hold" (research/v7/holdings-and-move.md §1, §2; road-to-7.md step 10): the ONE record of what the person
 * actually holds — scenario.holdings, line by line by type of account — read for the screen and changed one write at a
 * time. The funds a plan is tested on are never what the person holds (our ruling, 16 Sep 2026): nothing here reads
 * stressTool.settings.taggedFunds, and nothing is copied either way. Pure: the plans already brought up to date in memory,
 * today's date and what was typed in; out come the lines grouped by account, the headline, the mix as held and where new
 * money goes, the add box with its matches, the paste read line by line, the lock's snapshot line, and the exact patch
 * each change carries. Nothing here writes, runs anything, or reads a clock.
 *
 *   savedHold(plan, { today })               the record normalised, its summary and proportions, the lock snapshot, the stage
 *   boxesOf(plan)                            the boxes' starting text (empty)
 *   checkHold(plan, typed, { today })        text as typed → the add box checked, the lines' boxes, the paste read, the remove asked
 *   holdOf(entries, id, { today, typed })    everything the screen draws
 *   holdPatch(plan, change, { today })       → { ok, patch: { holdings }, previous, line, record }: ONE change of the record
 *     change = { kind: 'add', line } | { kind: 'edit', index, field, value } | { kind: 'remove', index }
 *            | { kind: 'paste', text, wrapper, answers }
 *   holdRecordOf(plan)                       the record as the planner reads it (HoldingsRecord.normaliseHoldings)
 *
 * Living on a locked ladder (7.12.0, held.js heldLadder): everything held counts as it is — no "Keep this" and no reading of
 * what is covered; the page says the gilts held and the cash years against what the pension holds ("Your plan's mix" says the
 * rest), and a pension line that is neither one of the plan's gilts nor cash has one optional box: the tax years the person
 * sets it against (`forYears`), a label only, never filled in for them. Moving, and pot plans, keep "Keep this" as before.
 *
 * Every path written is in schema.js HOLD_WRITES (tested); the record after a change is HoldingsRecord.holdingsWith's and
 * HoldingsPaste.applyPaste's — the same functions the planner's handlers call.
 */
import { normaliseHoldings, holdingsSummary, holdingsWith, normaliseLine, numOrNull, WRAPPERS, LINE_FIELDS, LINE_NUMBER_FIELDS, normaliseKeep, expectedOf } from '../../services/HoldingsRecord.js';
import { taxYearLabel, taxYearStartOf } from '../../services/PlanTiming.js';
import { gapsOf, gapsView } from './gaps.js';
import { heldLadder, heldSummaryView } from './held.js';
import { applyPaste, needsCategory, CATEGORY_CHOICES, isGiltCode, isGiltLine, parsePaste, giltFromName } from '../../services/HoldingsPaste.js';
import { proportions } from '../../services/Holdings.js';
import { heldMixOf, holdingsTotalsOf } from '../../reading/holdings.js';
import { SUB_ASSET_PROFILES, FUND_TAG_MAP, catalogueEntry } from '../../services/SubAssetModel.js';
import { searchFunds } from '../../services/FundCatalogue.js';
import { planStage } from '../../services/PlanReading.js';
import { readPasteText, PASTE_WHATS } from './paste.js';
import { pounds } from './income.js';
import { HOLD_FIELDS, HOLD_WRITES, HOLD_WRAPPERS, HOLD_WHATS, HOLD_KEEP_AS } from './schema.js';
import { SAVER_STAGES } from './steps.js';
import { dateOf, dayWords, monthWords, MONTHS } from './dates.js';
import { standInPays } from '../../services/TransitionPlanner.js';
import { isClosedPlan } from '../../services/PlanClosed.js';
import { closedReading } from '../../services/PlanClosedReading.js';
import { shownPlanNameOn } from '../../services/PlanName.js';
import { heldStatementOf } from '../../services/MovingByClass.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const blank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const up = (s) => String(s || '').toUpperCase().trim();
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const r0 = (v) => Math.round(+v || 0);
const isLocked = (plan) => !!(plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.locked);
const lockedAtOf = (plan) => (plan && plan.decisionTool && plan.decisionTool.settings && plan.decisionTool.settings.lockedAt) || (plan && plan.planDocument && plan.planDocument.lockedAt) || null;
/** The name a plan is shown by (services/PlanName.js, 7.12.0): the person's own, else one that follows its present figures. */
const nameOf = (plan, when) => shownPlanNameOn(plan, when);
const safeStage = (plan, now) => { try { return planStage(plan, { now }); } catch { return { key: 'unknown' }; } };
/** The plan document's order sheet, for matching a gilt typed or pasted by its code, SEDOL or year (matchRows). */
/** The plan document's gilt orders (the rungs a typed or pasted gilt is matched to): the document's only, in both views (step F6). */
export const ordersOf = (plan) => { const o = plan && plan.planDocument && plan.planDocument.strategy && plan.planDocument.strategy.r && plan.planDocument.strategy.r.plan && plan.planDocument.strategy.r.plan.orders; return Array.isArray(o) ? o : []; };
const BUCKET_WORDS = { shares: 'shares', bonds: 'bonds', cash: 'cash', diversifiers: 'diversifiers' };

/** The record as the planner reads it: normalised, every field present, null not undefined. */
export const holdRecordOf = (plan) => normaliseHoldings(plan && plan.holdings);

/** What a line is counted as (TransitionView.whatItIsHtml, as data): a bucket, a gilt, bank cash, cash or a fund; a line nothing places is shares, `assumed`. */
export function countedAs(line) {
  const L = line || {};
  // nothing has to be answered for a line to count (7.12.0 round 3): one nothing places counts as shares until the person says
  // what it is, as Holdings.proportions counts it (placedLines)
  if (needsCategory(L)) return { kind: 'bucket', bucket: 'shares', assumed: true };
  if (up(L.wrapper) === 'CASH') return { kind: 'bankCash', bucket: 'cash' };
  if (isGiltLine(L)) return { kind: 'gilt', bucket: 'bonds', code: up(L.ticker) || null };
  if (L.kind === 'cash' && !L.subClass) return { kind: 'cash', bucket: 'cash' };
  const key = L.subClass || FUND_TAG_MAP[up(L.ticker)];
  const prof = key ? SUB_ASSET_PROFILES[key] : null;
  return prof ? { kind: 'bucket', bucket: prof.bucket, subClass: key, label: prof.label } : { kind: 'fund', bucket: null };
}

/** The lines grouped by type of account, in the order Pension, ISA, Other account, Cash, each with its index in the record. */
export function linesByWrapper(rec) {
  const lines = (rec && Array.isArray(rec.lines) ? rec.lines : []).map((l, index) => ({ ...l, index, counted: countedAs(l) }));
  return WRAPPERS.map((wrapper) => ({ wrapper, lines: lines.filter((l) => up(l.wrapper) === wrapper) })).filter((g) => g.lines.length);
}

/** The saved facts: the record, its totals by account, the mix as held, where new money goes, the lock's snapshot, the stage. */
export function savedHold(plan, { today }) {
  const now = dateOf(today);
  const rec = holdRecordOf(plan);
  const sum = holdingsSummary(rec);
  const p = proportions(rec);
  const stage = safeStage(plan, now);
  const snap = isLocked(plan) && plan.planDocument && isObj(plan.planDocument.holdingsAtLock) ? plan.planDocument.holdingsAtLock : null;
  const atLock = snap ? { summary: holdingsSummary(normaliseHoldings({ lines: snap.lines })), updatedAt: snap.updatedAt || null, lockedOn: dayWords(lockedAtOf(plan)) } : null;
  return {
    locked: isLocked(plan), lockedOn: isLocked(plan) ? dayWords(lockedAtOf(plan)) : null, name: nameOf(plan, today),
    record: rec, summary: sum, groups: linesByWrapper(rec), proportions: p, atLock,
    stage, saver: SAVER_STAGES.includes(stage.key), orders: ordersOf(plan), now
  };
}

/** The boxes' starting text: nothing typed. */
export function boxesOf() {
  const out = {};
  for (const f of HOLD_FIELDS) out[f.path] = f.type === 'choice' ? f.default : '';
  return out;
}

function parseMoney(t, f) {
  if (blank(t)) return { error: f.required ? 'required' : null, value: null };
  const s = String(t).replace(/[£,\s]/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return { error: 'notANumber', value: null };
  const n = Math.round(+s * 100) / 100;
  if (n < f.min) return { error: 'tooLow', value: n };
  if (n > f.max) return { error: 'tooHigh', value: n };
  return { error: null, value: n };
}
function parseCount(t, f) {
  if (blank(t)) return { error: f.required ? 'required' : null, value: null };
  const s = String(t).replace(/[,\s]/g, '');
  if (!/^\d{1,9}(\.\d{1,4})?$/.test(s)) return { error: 'notANumber', value: null };
  const n = +s;
  if (n < f.min) return { error: 'tooLow', value: n };
  if (n > f.max) return { error: 'tooHigh', value: n };
  return { error: null, value: n };
}
function parsePercent(t) {
  if (blank(t)) return { error: null, value: null };
  const s = String(t).replace(/[%\s]/g, '');
  if (!/^\d{1,2}(\.\d{1,3})?$/.test(s)) return { error: 'notANumber', value: null };
  return { error: null, value: +s };
}
/** A month as typed ('2027-04', '4/2027', 'April 2027') → 'YYYY-MM' (answers/plan/about.js parseMonth's forms). */
export function parseMonthText(t) {
  const s = String(t == null ? '' : t).trim();
  let m = /^(\d{4})[-/](\d{1,2})$/.exec(s);
  if (m) return +m[2] >= 1 && +m[2] <= 12 ? m[1] + '-' + String(+m[2]).padStart(2, '0') : null;
  m = /^(\d{1,2})[-/](\d{4})$/.exec(s);
  if (m) return +m[1] >= 1 && +m[1] <= 12 ? m[2] + '-' + String(+m[1]).padStart(2, '0') : null;
  m = /^([A-Za-z]{3,9})\s+(\d{4})$/.exec(s);
  if (m) { const i = MONTHS.findIndex((n) => n.toLowerCase().startsWith(m[1].toLowerCase())); return i >= 0 ? m[2] + '-' + String(i + 1).padStart(2, '0') : null; }
  return null;
}
function parseField(raw, f) {
  if (f.type === 'money') return parseMoney(raw, f);
  if (f.type === 'count') return parseCount(raw, f);
  if (f.type === 'month') { if (blank(raw)) return { error: f.required ? 'required' : null, value: null }; const v = parseMonthText(raw); return v ? { error: null, value: v } : { error: 'notAMonth', value: null }; }
  if (f.type === 'text') return { error: null, value: blank(raw) ? '' : String(raw).trim().slice(0, f.max || 80) };
  const v = blank(raw) ? f.default : String(raw);
  return f.options.includes(v) ? { error: null, value: v } : { error: 'notAnOption', value: null };
}

/** The lines the add box would make of what is typed: gilts on the order sheet first, a gilt by its code, funds from the bundled list, cash. */
export function addMatches(text, { wrapper = 'SIPP', orders = [], value = null, units = null } = {}) {
  const t = String(text || '').trim();
  if (!t) return { matches: [], asTyped: null };
  const T = up(t);
  const base = { wrapper, sedol: null, units: units == null ? null : units, value: value == null ? null : value, ocf: null, contribution: null, subClass: null, kind: null, asOf: null };
  const out = [];
  const g = giltFromName(T);
  for (const o of orders) {
    const hit = (o.tidm && up(o.tidm) === T) || (o.sedol && up(o.sedol) === T) || (/^(20)?\d{2}$/.test(T) && String(o.matures || '').slice(0, 4).endsWith(T.slice(-2)) && T.length >= 2 && (T.length === 4 ? String(o.matures || '').slice(0, 4) === T : true)) || (g && g.year && String(o.matures || '').slice(0, 4) === String(g.year));
    if (hit) out.push({ id: 'gilt:' + up(o.tidm || o.sedol), kind: 'gilt', ticker: up(o.tidm), name: String(o.name || ''), line: { ...base, ticker: up(o.tidm) || null, name: String(o.name || ''), sedol: o.sedol || null, kind: 'gilt', subClass: 'indexLinked' } });
  }
  if (!out.length && isGiltCode(T)) out.push({ id: 'gilt:' + T, kind: 'gilt', ticker: T, name: '', line: { ...base, ticker: T, name: 'Gilt ' + T, kind: 'gilt' } });
  if (/^CASH$/i.test(t) || wrapper === 'CASH') out.push({ id: 'cash', kind: 'cash', ticker: '', name: 'Cash', line: { ...base, ticker: null, name: /^CASH$/i.test(t) ? 'Cash' : t, kind: 'cash' } });
  if (!/^CASH$/i.test(t)) for (const f of searchFunds(t, 6)) if (!out.some((m) => m.ticker === up(f.ticker))) out.push({ id: 'fund:' + up(f.ticker), kind: 'fund', ticker: up(f.ticker), name: f.name, line: { ...base, ticker: up(f.ticker), name: f.name, kind: 'fund', ocf: Number.isFinite(+f.ocf) ? +f.ocf : null } });
  const asTyped = out.some((m) => m.ticker === T) ? null : { id: 'typed', kind: 'typed', ticker: /^[A-Z][A-Z0-9.-]{1,9}$/.test(T) ? T : '', name: t, line: { ...base, ticker: /^[A-Z][A-Z0-9.-]{1,9}$/.test(T) ? T : null, name: t } };
  return { matches: out, asTyped };
}

/**
 * The line "Add a line" makes of what is typed in its boxes (step F6, lead4.md D19): the full view's code and name boxes read
 * through addMatches, the simple view's one reader — so a gilt on the order sheet, or typed by its code, is a gilt in both views,
 * a bundled fund is that fund, "CASH" (or the CASH account) is cash, and anything else is kept as typed. The name typed wins
 * over the matched one. Null when nothing is typed.
 */
export function typedLineOf({ ticker = '', name = '', wrapper = 'SIPP', value = null, units = null } = {}, { orders = [] } = {}) {
  const code = String(ticker || '').trim(), label = String(name || '').trim();
  if (!code && !label) return null;
  const w = HOLD_WRAPPERS.includes(up(wrapper)) ? up(wrapper) : 'SIPP';
  const a = addMatches(code || label, { wrapper: w, orders, value, units });
  const C = up(code);
  const hit = a.matches.find((m) => m.kind === 'gilt') || (C ? a.matches.find((m) => m.ticker && m.ticker === C) : null) || (w === 'CASH' || /^CASH$/i.test(code || label) ? a.matches.find((m) => m.kind === 'cash') : null);
  const line = hit ? hit.line : a.asTyped ? a.asTyped.line : { wrapper: w, ticker: C || null, name: label, sedol: null, units, value, ocf: null, contribution: null, subClass: null, kind: null, asOf: null };
  return { ...line, ticker: line.ticker || (C || null), name: label || line.name || '' };
}

/** The index in the record of a line mergeLedger reports as not seen (a copy): the first line of that account with the same identity. */
function indexOfUnseen(rec, u) {
  return rec.lines.findIndex((l) => up(l.wrapper) === up(u.wrapper) && up(l.ticker) === up(u.ticker) && String(l.name || '') === String(u.name || '') && (u.sedol ? up(l.sedol) === up(u.sedol) : true));
}

/** Text as typed → the add box checked, every line's boxes as shown, the paste read, the remove asked. */
export function checkHold(plan, typed, { today }) {
  const s = savedHold(plan, { today });
  const boxes = boxesOf(plan);
  const t = typed || {};
  const shown = { ...boxes, ...t };
  const values = {}, errors = {};
  for (const f of HOLD_FIELDS) {
    const p = parseField(shown[f.path], f);
    if (p.error) errors[f.path] = p.error; else values[f.path] = p.value;
  }
  // the add box: what the text would add
  const add = addMatches(values['add.text'], { wrapper: values['add.wrapper'] || 'SIPP', orders: s.orders, value: values['add.value'] == null ? null : values['add.value'], units: values['add.units'] == null ? null : values['add.units'] });
  const addOk = !errors['add.value'] && !errors['add.units'] && !errors['add.wrapper'];
  // every line's boxes: a number typed over the saved value, checked
  const lines = s.record.lines.map((l, index) => {
    const fields = {};
    for (const field of ['units', 'value', 'contribution', 'ocf']) {
      const path = `line.${index}.${field}`;
      const raw = Object.prototype.hasOwnProperty.call(t, path) ? t[path] : null;
      const saved = l[field] == null ? '' : String(l[field]);
      const p = raw == null ? { error: null, value: l[field] } : field === 'ocf' ? parsePercent(raw) : field === 'units' ? parseCount(raw, { min: 0, max: 100000000, required: false }) : parseMoney(raw, { min: 0, max: 50000000, required: false });
      if (p.error) errors[path] = p.error;
      const changed = raw != null && !p.error && String(p.value == null ? '' : p.value) !== saved;
      fields[field] = { path, shown: raw == null ? saved : String(raw), saved, error: p.error || null, changed, change: changed ? { kind: 'edit', index, field, value: p.value == null ? '' : p.value } : null };
    }
    const sc = t[`line.${index}.subClass`];
    const whatChoice = HOLD_WHATS.includes(sc) ? CATEGORY_CHOICES.find((c) => c.key === sc) : null;
    fields.subClass = { path: `line.${index}.subClass`, shown: HOLD_WHATS.includes(sc) ? sc : '', change: whatChoice ? { kind: 'edit', index, field: 'subClass', value: whatChoice.subClass || '' } : null };
    return { index, fields };
  });
  // the paste: read against the record's lines (the merge is the planner's)
  const pasteWrapper = HOLD_WRAPPERS.includes(values['paste.wrapper']) ? values['paste.wrapper'] : 'SIPP';
  const answers = {};
  for (const [k, v] of Object.entries(t)) { const m = /^paste\.(\d+)\.what$/.exec(k); if (m && PASTE_WHATS.includes(v)) answers[+m[1]] = v; }
  const paste = readPasteText(values['paste.text'] || '', { wrapper: pasteWrapper, answers, orders: s.orders, current: s.record.lines });
  const unseen = paste.merged ? paste.merged.unseen.map((u) => ({ index: indexOfUnseen(s.record, u), ticker: up(u.ticker), name: u.name || '', value: u.value == null ? null : +u.value })).filter((u) => u.index >= 0) : [];
  const removeIndex = Number.isInteger(values['remove.index']) && values['remove.index'] >= 0 && values['remove.index'] < s.record.lines.length ? values['remove.index'] : null;
  return { ok: Object.keys(errors).length === 0, values, errors, shown, boxes, add: { ...add, ok: addOk, text: values['add.text'] || '', wrapper: values['add.wrapper'] || 'SIPP' }, lines, paste: { ...paste, answers, unseen }, removeIndex, saved: s };
}

// ---- the writes -------------------------------------------------------------------------------------------------------------

const declared = (patch) => { for (const k of Object.keys(patch)) if (!HOLD_WRITES.includes(k)) throw new Error('hold: "' + k + '" is not a declared field path'); return patch; };
const lineName = (l) => (l && (l.name || l.ticker || l.sedol)) || '';

/**
 * ONE change of the record (§2.2): the record after it is HoldingsRecord.holdingsWith's (add, edit, remove) or
 * HoldingsPaste.applyPaste's (a paste), stamped with `today` — the planner's own functions; the write is the whole record
 * as one field. A locked plan is allowed (decision 1): the record is what is true today, not the plan.
 */
export function holdPatch(plan, change, { today }) {
  const c = change && typeof change === 'object' ? change : {};
  const rec = holdRecordOf(plan);
  const previous = { holdings: plan && Object.prototype.hasOwnProperty.call(plan, 'holdings') ? copy(plan.holdings) : undefined, heldNow: plan && Object.prototype.hasOwnProperty.call(plan, 'heldNow') ? copy(plan.heldNow) : undefined };
  const fail = (why) => ({ ok: false, errors: { change: why }, patch: {}, previous: {}, line: null, record: rec });
  let next, line;
  try {
    if (c.kind === 'add') {
      const l = normaliseLine(c.line);
      if (!l) return fail('noIdentity');
      if (!HOLD_WRAPPERS.includes(l.wrapper)) return fail('wrapper');
      next = holdingsWith(rec, { kind: 'add', line: l }, { today });
      line = { id: 'added', slots: { name: lineName(l), wrapper: l.wrapper } };
    } else if (c.kind === 'edit') {
      const i = +c.index;
      if (!(i >= 0 && i < rec.lines.length)) return fail('index');
      if (!LINE_FIELDS.includes(c.field)) return fail('field');
      if (LINE_NUMBER_FIELDS.includes(c.field) && c.value !== '' && c.value != null && numOrNull(c.value) == null) return fail('notANumber');
      if (c.field === 'wrapper' && !HOLD_WRAPPERS.includes(up(c.value))) return fail('wrapper');
      next = holdingsWith(rec, { kind: 'edit', index: i, field: c.field, value: c.field === 'wrapper' ? up(c.value) : c.value }, { today });
      line = { id: 'edited', slots: { name: lineName(rec.lines[i]) } };
    } else if (c.kind === 'remove') {
      const i = +c.index;
      if (!(i >= 0 && i < rec.lines.length)) return fail('index');
      next = holdingsWith(rec, { kind: 'remove', index: i }, { today });
      line = { id: 'removed', slots: { name: lineName(rec.lines[i]), wrapper: rec.lines[i].wrapper } };
    } else if (c.kind === 'keep') {
      // "Keep this" (7.6.0): the line kept as a stand-in for some years or by choice, or kept no longer (keep null)
      const i = +c.index;
      if (!(i >= 0 && i < rec.lines.length)) return fail('index');
      const keep = c.keep == null ? null : normaliseKeep(c.keep);
      if (c.keep != null && !keep) return fail('keep');
      next = holdingsWith(rec, { kind: 'keep', index: i, keep }, { today });
      line = { id: keep ? 'kept' : 'unkept', slots: { name: lineName(rec.lines[i]) } };
    } else if (c.kind === 'expected') {
      // money expected later (7.6.0): added, changed or removed
      if (!['add', 'edit', 'remove'].includes(c.op)) return fail('unknown');
      const item = c.item && typeof c.item === 'object' ? c.item : {};
      if (c.op !== 'remove' && Object.prototype.hasOwnProperty.call(item, 'amount') && !(numOrNull(item.amount) > 0)) return fail('notANumber');
      if (c.op === 'add' && !(numOrNull(item.amount) > 0)) return fail('required');
      next = holdingsWith(rec, { kind: 'expected', op: c.op, id: c.id, item }, { today });
      line = { id: c.op === 'add' ? 'expectedAdded' : c.op === 'remove' ? 'expectedRemoved' : 'expectedEdited', slots: {} };
    } else if (c.kind === 'paste') {
      const wrapper = HOLD_WRAPPERS.includes(c.wrapper) ? c.wrapper : 'SIPP';
      const parsed = parsePaste(String(c.text || ''));
      if (!parsed.rows.length) return fail('nothingRead');
      const done = applyPaste(rec, parsed.rows, c.answers && typeof c.answers === 'object' ? c.answers : {}, wrapper, { today, orders: ordersOf(plan) });
      next = done.record;
      line = { id: 'pasted', slots: { updated: String(done.updated.length), added: String(done.added.length), wrapper } };
    } else return fail('unknown');
  } catch (e) { return fail(e && e.message ? e.message : 'failed'); }
  // (7.25.0) the statement of what is held by class goes with the list, written whole (null when the list holds nothing):
  // the readers take it, never the list (services/MovingByClass.js mixTodayOf)
  return { ok: true, errors: {}, patch: declared({ holdings: next, heldNow: heldStatementOf(next, String(today)) || null }), previous, line, record: next };
}

// ---- the words ---------------------------------------------------------------------------------------------------------------

const pct = (f) => String(Math.round((+f || 0) * 100));
/** The mix as held, in words' slots (Holdings.describeMix, as data): the four shares, the total, the yearly charge, the lines not counted. */
// the four shares are the one reader's (src/reading/holdings.js heldMixOf; step F6) and the total the record's (holdingsTotalsOf),
// as the full view's What you hold card says them
export function mixWords(p, rec = null) {
  if (!p || !(p.total > 0)) return null;
  const m = rec ? heldMixOf({ holdings: rec }) : null;
  const four = m ? Object.fromEntries(Object.entries(m).map(([k, v]) => [k, String(v)])) : { shares: pct(p.buckets.shares), bonds: pct(p.buckets.bonds), diversifiers: pct(p.buckets.diversifiers), cash: pct(p.buckets.cash) };
  return { ...four, total: pounds(rec ? holdingsTotalsOf({ holdings: rec }).total : p.total), charge: (p.weightedOcf * 100).toFixed(2), untagged: p.untagged.map((u) => u.ticker || u.name || '').filter(Boolean) };
}
/** Where new money goes (§2.1): the monthly figure and the pounds a month to each bucket, or null when nothing is paid in. */
export function newMoneyWords(p) {
  if (!p || !(p.contributions && p.contributions.monthly > 0)) return null;
  const m = p.contributions.monthly;
  const parts = ['shares', 'bonds', 'diversifiers', 'cash'].filter((b) => p.contributions.byBucket[b] > 0.004).map((b) => ({ bucket: b, word: BUCKET_WORDS[b], amount: pounds(m * p.contributions.byBucket[b]) }));
  return { monthly: pounds(m), parts };
}

/** The headline's slots: the totals by account and the date, or null when nothing is recorded. */
export function headlineOf(sum, updatedAt) {
  if (!sum || !(sum.count > 0)) return null;
  return { pension: pounds(sum.byWrapper.SIPP), isa: pounds(sum.byWrapper.ISA), gia: sum.byWrapper.GIA > 0 ? pounds(sum.byWrapper.GIA) : null, cash: sum.byWrapper.CASH > 0 ? pounds(sum.byWrapper.CASH) : null, total: pounds(sum.total), lines: String(sum.count), date: updatedAt ? dayWords(updatedAt) : null };
}

// ---- "Keep this" and money expected later (7.6.0) ----------------------------------------------------------------------------

/**
 * What "Keep this" can offer on this plan: only a locked plan with a plan document (the move reads against it). A ladder
 * offers "stands in for" the tax years from this one (or the plan's first) for twelve years at most, to the plan's last;
 * a pot plan offers only "kept by choice". Null on a plan not locked.
 */
export function keepChoices(plan, { today }) {
  const now = dateOf(today);
  const doc = isLocked(plan) && plan.planDocument && isObj(plan.planDocument) ? plan.planDocument : null;
  if (!doc) return null;
  const p = doc.strategy && doc.strategy.r && doc.strategy.r.plan;
  const ladder = !!(doc.strategy && doc.strategy.contract && p && Array.isArray(p.orders));
  if (!ladder) return { ladder: false, years: [], today };
  const thisTY = taxYearStartOf(now);
  const first = Math.max(thisTY, +p.firstTaxYear || thisTY);
  const last = Math.min(+p.lastTaxYear > 0 ? +p.lastTaxYear : first + 11, first + 11);
  const years = [];
  for (let Y = first; Y <= last; Y++) years.push(Y);
  return { ladder: true, years, today };
}

/**
 * One line's "Keep this", as typed over what is saved: the choice, the years, the gaps box, the change it makes, the way to stop.
 * No year is chosen for the person (7.12.0): when a gilt matures never says which year it is for.
 */
function keepLine(l, index, t, K) {
  const saved = normaliseKeep(l.keep);
  const asT = t[`line.${index}.keepAs`];
  const as = HOLD_KEEP_AS.includes(asT) ? asT : saved ? saved.as : 'mine';
  const yT = t[`line.${index}.keepYears`];
  const on = yT != null ? String(yT).split(',').map((y) => +y).filter((y) => Number.isInteger(y) && y > 2000) : saved && saved.as === 'rung' ? saved.taxYears : [];
  const gT = t[`line.${index}.keepGaps`];
  const gaps = gT != null ? gT === '1' : !!(saved && saved.fundsGaps);
  let change = null, error = null;
  // "choose a year" is said only once the person has touched the years (unticked the last one), never before
  let errorSlots = null;
  if (as === 'rung' && K.ladder) {
    // a gilt cannot pay for a year that ends before it matures: refused, in the words the full view says it (tooEarlyOf)
    const early = on.length ? tooEarlyOf(l, on, { today: K.today }) : null;
    if (early) { error = 'tooEarly'; errorSlots = early; }
    else if (on.length) change = { kind: 'keep', index, keep: { as: 'rung', taxYears: on.slice().sort((a, b) => a - b) } };
    else if (yT != null) error = 'noYears';
  }
  else if (as === 'mine') change = { kind: 'keep', index, keep: { as: 'mine', fundsGaps: gaps } };
  const ys = [...new Set([...K.years, ...on])].sort((a, b) => a - b);
  return {
    saved: saved ? { as: saved.as, years: (saved.taxYears || []).map(taxYearLabel), fundsGaps: !!saved.fundsGaps } : null,
    as, gaps, error, errorSlots, change, stop: saved ? { kind: 'keep', index, keep: null } : null,
    years: ys.map((Y) => ({ Y: String(Y), label: taxYearLabel(Y), on: on.includes(Y), value: on.includes(Y) ? on.filter((x) => x !== Y).join(',') : [...on, Y].join(',') })),
    paths: { as: `line.${index}.keepAs`, years: `line.${index}.keepYears`, gaps: `line.${index}.keepGaps` }
  };
}

/** Tax years as typed ("2028/29", "2028", "2028/29, 2029/30") → the April each starts, sorted; null when something typed is not one.
 * The one parser of typed tax years, in both views (step F6). */
export function typedTaxYears(text) {
  const parts = String(text || '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
  const ys = parts.map((x) => { const m = /^(20\d{2})(?:\/(\d{2}))?$/.exec(x); return m && (!m[2] || +m[2] === (+m[1] + 1) % 100) ? +m[1] : null; });
  return ys.some((y) => y == null) ? null : [...new Set(ys)].sort((a, b) => a - b);
}
/**
 * Why a kept gilt cannot stand in for the years chosen (7.12.0 round 3; step F6, one refusal in both views): every year ends
 * before the gilt matures. Its maturity is the bundled list's, or its name's (TransitionPlanner.standInPays); a line with none
 * is never refused. → the slots of GAPS.keep.tooEarly ({ date, years, ends }), or null.
 */
export function tooEarlyOf(line, years, { today } = {}) {
  let m = null; try { m = standInPays(line, { today: dateOf(today) }).matures; } catch { m = null; }
  if (!m || !Array.isArray(years) || !years.length) return null;
  const early = years.filter((Y) => (Y + 1) + '-04-05' < m);
  if (early.length < years.length) return null;
  return { date: dayWords(m), years: early.map(taxYearLabel).join(', '), ends: early.length === 1 ? 'ends' : 'end' };
}

/**
 * The one optional box on a pension line living on a ladder (7.12.0): the tax years the person sets it against — empty unless
 * they set some, never worked out for them. Saved as the keep that exists ({ as: 'rung', taxYears }); emptied, the keep is
 * taken off. A line kept by choice before (`{ as: 'mine' }`) reads as nothing here, and is left as stored unless years are typed.
 */
function forYearsLine(l, index, t) {
  const k = normaliseKeep(l.keep);
  const saved = k && k.as === 'rung' ? k.taxYears : [];
  const path = `line.${index}.forYears`;
  const raw = Object.prototype.hasOwnProperty.call(t, path) ? t[path] : null;
  const savedText = saved.map(taxYearLabel).join(', ');
  let change = null, error = null;
  if (raw != null) {
    if (blank(raw)) { if (saved.length) change = { kind: 'keep', index, keep: null }; }
    else {
      const ys = typedTaxYears(raw);
      if (!ys || !ys.length) error = 'notAYear';
      else if (ys.join() !== saved.join()) change = { kind: 'keep', index, keep: { as: 'rung', taxYears: ys } };
    }
  }
  return { path, shown: raw == null ? savedText : String(raw), saved: saved.length ? { years: savedText } : null, change, error };
}

/** Money expected later, as typed over what is saved: each item with its amount and month boxes (each saves on leaving), and the add box. */
function expectedView(rec, t, values, errors) {
  const items = expectedOf(rec).map((e) => {
    const fields = {};
    for (const field of ['amount', 'by']) {
      const path = `expected.${e.id}.${field}`;
      const raw = Object.prototype.hasOwnProperty.call(t, path) ? t[path] : null;
      const saved = field === 'amount' ? String(e.amount) : (e.by ? monthWords(e.by) : '');
      let p = { error: null, value: field === 'amount' ? e.amount : e.by };
      if (raw != null) p = field === 'amount' ? parseMoney(raw, { min: 0, max: 50000000, required: true }) : (blank(raw) ? { error: null, value: null } : (parseMonthText(raw) ? { error: null, value: parseMonthText(raw) } : { error: 'notAMonth', value: null }));
      if (field === 'amount' && !p.error && !(p.value > 0)) p = { error: 'tooLow', value: p.value };
      if (p.error) errors[path] = p.error;
      const changed = raw != null && !p.error && String(p.value == null ? '' : p.value) !== String(field === 'amount' ? e.amount : (e.by || ''));
      fields[field] = { path, shown: raw == null ? saved : String(raw), error: p.error || null, change: changed ? { kind: 'expected', op: 'edit', id: e.id, item: { [field]: p.value } } : null };
    }
    return { id: e.id, label: e.label || '', wrapper: e.wrapper, amount: pounds(e.amount), by: e.by ? monthWords(e.by) : null, fields, remove: { kind: 'expected', op: 'remove', id: e.id } };
  });
  const amount = values['expected.amount'];
  const add = amount > 0 && !errors['expected.by'] ? { kind: 'expected', op: 'add', item: { label: values['expected.label'] || null, amount, by: values['expected.by'] || null, wrapper: 'SIPP' } } : null;
  return { items, add };
}

/** Everything the screen draws. */
export function holdOf(entries, id, { today, typed = null, source = 'account' } = {}) {
  const list = (entries || []).filter((e) => e && e.plan && typeof e.plan === 'object' && e.plan.id != null);
  const entry = list.find((e) => String(e.plan.id) === String(id)) || null;
  if (!entry) return { found: false, id: String(id || '') };
  const plan = entry.plan;
  const readonly = !!(entry.newer || entry.failed);
  // a closed plan's record moved to the plan that carries it on (6.56.0, PlanClosed.js): read here, changed there
  const closed = isClosedPlan(plan) ? closedReading(plan, list, dateOf(today)) : null;
  const c = checkHold(plan, typed || {}, { today });
  const s = c.saved;
  const fields = HOLD_FIELDS.map((f) => ({
    path: f.path, type: f.type, options: f.type === 'choice' ? f.options : null, applies: true,
    shown: blank(c.shown[f.path]) ? (f.type === 'choice' && f.default != null ? f.default : '') : String(c.shown[f.path]),
    saved: null, error: c.errors[f.path] || null
  }));
  // living on a ladder (7.12.0): everything held counts as it is — the one reading (held.js), no "Keep this"
  let held = null; try { held = !closed ? heldLadder(plan, { today }) : null; } catch { held = null; }
  // the tax-years box is offered on a gilt only: shares and funds never mature (7.12.0 round 3, walker 7)
  const forYearsAt = held ? new Set(held.lines.filter((x) => x.kind === 'gilt').map((x) => x.at)) : null;
  // "Keep this" (7.6.0): only on a locked plan with a plan document, and only where the record can be changed here
  const K = !readonly && !closed && !held ? keepChoices(plan, { today }) : null;
  const groups = s.groups.map((g) => ({ wrapper: g.wrapper, total: pounds(g.lines.reduce((t, l) => t + (+l.value || 0), 0)), lines: g.lines.map((l) => ({
    index: l.index, ticker: l.ticker || '', name: l.name || '', sedol: l.sedol || '', asOf: l.asOf ? dayWords(l.asOf) : null, counted: l.counted, kind: l.kind, value: l.value == null ? null : pounds(l.value), units: l.units == null ? null : String(r0(l.units)),
    fields: c.lines[l.index].fields,
    ...(held ? (forYearsAt.has(l.index) ? { forYears: forYearsLine(l, l.index, typed || {}) } : {})
      : K ? { keep: keepLine(l, l.index, typed || {}, K) } : l.keep ? { keep: { saved: { as: l.keep.as, years: (l.keep.taxYears || []).map(taxYearLabel), fundsGaps: !!l.keep.fundsGaps } } } : {})
  })) }));
  const keepExtra = {};
  if (K) {
    const ex = expectedView(s.record, typed || {}, c.values, c.errors);
    let g = null; try { g = gapsOf(plan, { today }); } catch { g = null; }
    // the gaps as drawn (gapsView: the table, and the sentences as ids and slots, worded alike in both apps)
    const ki = c.values['keep.index'];
    Object.assign(keepExtra, { canKeep: true, keepLadder: K.ladder, keepIndex: Number.isInteger(ki) && ki >= 0 && ki < s.record.lines.length ? ki : null, expected: ex.items, expectedAdd: ex.add, gaps: gapsView(g), ok: Object.keys(c.errors).length === 0, errors: c.errors });
  } else if (held) {
    // living on a ladder (7.12.0): the gilts held and the cash years in the words "Your plan's mix" uses, and the way there;
    // money expected later is still recorded here
    for (const g of groups) for (const l of g.lines) if (l.forYears && l.forYears.error) c.errors[l.forYears.path] = l.forYears.error;
    Object.assign(keepExtra, { heldLadder: true, heldSummary: heldSummaryView(held), mixHref: '#/plan/' + plan.id + '/move' });
    if (!readonly) { const ex = expectedView(s.record, typed || {}, c.values, c.errors); Object.assign(keepExtra, { expected: ex.items, expectedAdd: ex.add, ok: Object.keys(c.errors).length === 0, errors: c.errors }); }
  }
  const removeLine = c.removeIndex != null ? (() => { const l = s.record.lines[c.removeIndex]; return { index: c.removeIndex, name: lineName(l), wrapper: l.wrapper }; })() : null;
  const pasteChange = c.paste.merged && c.paste.rows.length ? { kind: 'paste', text: c.paste.text, wrapper: c.paste.wrapper, answers: c.paste.answers } : null;
  return {
    found: true, id: String(plan.id), name: s.name, locked: s.locked, lockedOn: s.lockedOn, readonly, editable: !readonly && !closed, closed, source,
    saver: s.saver, stageKey: s.stage.key,
    headline: headlineOf(s.summary, s.record.updatedAt), recordSource: s.record.source, updatedAt: s.record.updatedAt ? dayWords(s.record.updatedAt) : null,
    groups, count: s.record.lines.length,
    mix: mixWords(s.proportions, s.record), newMoney: newMoneyWords(s.proportions),
    atLock: s.atLock ? { ...headlineOf(s.atLock.summary, s.atLock.updatedAt), lockedOn: s.atLock.lockedOn } : null,
    fields, errors: c.errors, ok: c.ok,
    add: c.add, paste: { text: c.paste.text, wrapper: c.paste.wrapper, empty: c.paste.empty, rows: c.paste.rows, counts: c.paste.counts, leftOut: c.paste.leftOut, warnings: c.paste.warnings, unseen: c.paste.unseen, canAdd: !!pasteChange, change: pasteChange, merged: c.paste.merged ? { added: c.paste.merged.added.length, updated: c.paste.merged.updated.length } : null },
    remove: removeLine, whats: HOLD_WHATS.slice(), wrappers: HOLD_WRAPPERS.slice(),
    ...keepExtra
  };
}

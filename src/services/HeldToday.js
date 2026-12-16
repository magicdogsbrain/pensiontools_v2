/**
 * What a person holds today (7.26.0): ONE reading, the newest dated figure they have given.
 *
 * The candidates are the ones the pots as last recorded are read from (services/DrawingPot.js, PlanDocument.potsAsRecorded:
 * the month records, What you hold — the plan's statement `heldNow`, or its saved list on a plan not yet brought up to date)
 * and, from 7.26.0, the newest saving record (accumulationTool.history), the newest check-in (accumulationTool.checkIns), a
 * statement typed into the plan (`heldNow` with `from: 'typed'`) and what a lock was priced on (the plan document's
 * `pots.from` / `pots.asOf`). One rule for every account (DrawingPot.newestPart): the newest month wins; two of the same month,
 * the one written later when both say when, else the order DrawingPot.heldTiesOf gives.
 *
 *   heldTodayOf(plan, { settings })  → {
 *     dated    true when a figure with a date was found for the pension
 *     from     where the pension came from: 'record' (a month recorded on the Decision tool), 'saving' (a saving record),
 *              'checkIn', 'holdings' (What you hold: a saved list), 'typed' (typed into the plan, with its day), or 'plan' (the
 *              figures typed into the plan's settings, undated)
 *     asOf     the pension's month ('YYYY-MM') or day ('YYYY-MM-DD'); null for the plan's own
 *     pension  { value, byClass?: { shares, bonds, cash, other }, from, asOf }
 *     isa, gia { value, from, asOf } | null    — the ISA and the taxable account, each by the same rule; null with none dated
 *     diversifiers { value, from, asOf } | null — on a plan that holds a diversifier sleeve, what What you hold says of them
 *   }
 *   heldPotsOf(settings, held)        → the settings' pots made what is held (in memory): the pension by class where the source
 *                                       holds classes, else in the plan's own shares; the ISA and taxable account; a bought
 *                                       way's own totals (strategyParams.sippTotal / isaTotal) too
 *
 * Pure: no storage, no clock.
 */
import { heldStatementOf } from './MovingByClass.js';
import { decisionPotRecordOf, monthRecordCandidates, heldCandidate, savingRecordCandidate, checkInCandidate, pricedCandidate, heldCandidatesOf, heldTiesOf, newestPart, monthOf } from './DrawingPot.js';
import { normaliseHoldings } from './HoldingsRecord.js';
import { sippTodayOf } from './PotsAtRetirement.js';
import { heldNowOf, isStatedPlan, lockedPlan } from '../storage/stated.js';

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => (Number.isFinite(+v) ? +v : 0);
/** The ways that hold a split and so a diversifier sleeve (PlanDocument.POT_STRATEGIES). */
const POT_STRATEGIES = ['pots-and-valves', 'buckets-in-order'];
const CLASS_KEYS = ['shares', 'bonds', 'cash', 'other'];

/** The moment a record already there when a statement was said is read as written at: before any statement (an ISO moment sorts after it). */
const SAID_BEFORE = '0000';

/** Whether the plan holds a diversifier sleeve: its document's allocation when it has one, else its settings (measureDocOf). */
function holdsSleeve(plan, settings) {
  const d = plan && isObj(plan.planDocument) ? plan.planDocument : null;
  if (d && d.pots && d.strategy) return POT_STRATEGIES.includes(d.strategy.id || 'pots-and-valves') && num(d.pots.allocation && d.pots.allocation.diversifierStart) > 0;
  const s = settings || (plan && plan.stressTool && plan.stressTool.settings) || {};
  return POT_STRATEGIES.includes(s.strategyId || 'pots-and-valves') && num(s.diversifierStart) > 0;
}

export function heldTodayOf(plan, { settings = null } = {}) {
  const p = plan || {};
  const history = Array.isArray(p.decisionTool && p.decisionTool.history) ? p.decisionTool.history.filter(isObj).slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))).slice(-500) : [];
  const held = isStatedPlan(p) ? heldNowOf(p) : undefined;
  const heldNow = heldCandidate({ held, holdings: normaliseHoldings(p.holdings) });
  const acc = isObj(p.accumulationTool) ? p.accumulationTool : {};
  const more = [savingRecordCandidate(acc.history), checkInCandidate(acc.checkIns), pricedCandidate(p.planDocument)];
  const ds = p.decisionTool && isObj(p.decisionTool.settings) ? p.decisionTool.settings : {};
  const recordsWrittenBy = !lockedPlan(p) && typeof ds.unlockedAt === 'string' ? ds.unlockedAt : null;
  // (7.32.0) a statement said on a locked plan keeps the newest month recorded when it was said (`lastRecord`): a record of that
  // month or before was there already, so the statement, said after it, is the newer figure even in the same month; a record of a
  // later month is newer than the statement and is read instead (DrawingPot.newestPart: the later `writtenAt` wins a tie)
  const seen = held && held.from === 'typed' && typeof held.lastRecord === 'string' && /^\d{4}-\d{2}$/.test(held.lastRecord) ? held.lastRecord : null;
  const candidates = heldCandidatesOf({ history, heldNow, more, recordsWrittenBy })
    .map((c) => (seen && c && c.from === 'record' && String(c.asOf || '').slice(0, 7) <= seen ? { ...c, writtenAt: SAID_BEFORE } : c));
  const sleeve = holdsSleeve(p, settings);
  const { recordTie, isaTie } = heldTiesOf(sleeve);
  const pen = newestPart(candidates, 'pension', recordTie);
  const dated = !!(pen && monthOf(pen.asOf));
  const one = (x) => (x && monthOf(x.asOf) ? { value: x.value, from: x.from, asOf: x.asOf } : null);
  const out = { dated, from: dated ? pen.from : 'plan', asOf: dated ? pen.asOf : null, pension: null, isa: one(newestPart(candidates, 'isa', isaTie)), gia: one(newestPart(candidates, 'gia', recordTie)), diversifiers: null };
  if (dated) {
    // the classes: a statement's or a record's own (7.15.0 on); a record made before them, from its equity, bond and cash
    let byClass = isObj(pen.part.byClass) ? { ...pen.part.byClass } : null;
    if (!byClass && pen.from === 'record') {
      const found = decisionPotRecordOf(history);
      const r = found && found.rec;
      if (r && String(r.date).slice(0, 7) === String(pen.asOf).slice(0, 7)) byClass = { shares: num(r.equity), bonds: num(r.bond), cash: num(r.cash), other: num(r.diversifier) };
    }
    // a plan not yet brought up to date: the saved list's own classes, as the upgrade will state them (MovingByClass
    // heldStatementOf), so the plan reads the same before and after it
    if (!byClass && pen.from === 'holdings' && held === undefined) {
      const st = heldStatementOf(p.holdings, '');
      if (st && st.pension) byClass = { ...st.pension };
    }
    // (7.32.0) a lock priced on what a statement said (typed, or the saved list's): the document keeps the figure and its day,
    // never its classes, and is written later than the statement, so it is the newer of the two. The figure is the statement's
    // own, to the pound and of the same day: the classes are the statement's, as they read before the lock
    if (!byClass && heldNow && heldNow.from === pen.from && heldNow.parts && heldNow.parts.pension && isObj(heldNow.parts.pension.byClass)) {
      const sp = heldNow.parts.pension;
      const day = (x) => String(x || '').slice(0, 10);
      if (Math.abs(num(sp.value) - num(pen.value)) < 1 && day(sp.asOf !== undefined ? sp.asOf : heldNow.asOf) === day(pen.asOf)) byClass = { ...sp.byClass };
    }
    // (7.27.0) a contract way's record: its other holdings are inside the pension's value (`otherIn`), not a sleeve beside it
    out.pension = { value: pen.value, from: pen.from, asOf: pen.asOf, ...(byClass ? { byClass } : {}), ...(pen.part && pen.part.otherIn ? { otherIn: true } : {}) };
    // a month record keeps the pension without the sleeve (equity + bond + cash): on a plan holding one, the diversifiers What
    // you hold says sit beside it (as the band counts them, PlanDocument.potsAsRecorded); a statement holds them in its "other"
    if (sleeve && heldNow && heldNow.parts.diversifiers && (pen.from === 'record' || pen.from === 'saving' || pen.from === 'checkIn')) {
      const d = heldNow.parts.diversifiers;
      out.diversifiers = { value: d.value, from: heldNow.from, asOf: d.asOf !== undefined ? d.asOf : heldNow.asOf };
    }
  }
  return out;
}

/**
 * The settings' pots made what is held (`held`, heldTodayOf's), in memory only. The pension by class where the source holds
 * classes — a month record's amounts, a statement's (its "other" the diversifier sleeve on a plan that has one, else counted
 * with shares, as the way tests it) — else split in the plan's own shares, as the saver's box does (PlanReading.potsAs). A month
 * record's own diversifiers (its byClass.other), or What you hold's beside it, fill a sleeve the plan has. The ISA and the
 * taxable account where one is dated. A bought way's own totals follow (strategyParams.sippTotal and isaTotal, when the way
 * keeps them: answers/plan/bought.js boughtSettings is the precedent). Settings with no dated pension are returned as they are.
 */
export function heldPotsOf(settings, held, { potsAs } = {}) {
  const s = settings || {};
  if (!held || !held.dated || !held.pension) return s;
  const sleeve = num(s.diversifierStart) > 0;
  let out;
  const c = held.pension.byClass;
  if (isObj(c)) {
    // (7.27.0) a record made on a way that pays by contract holds its other holdings inside the pension, as a statement does
    const otherIn = held.pension.from === 'record' && held.pension.otherIn === true;
    const isRecord = held.pension.from === 'record' && !otherIn;
    // a record's pension is its shares, bonds and cash (the value read); a statement's is all four classes
    const other = num(c.other);
    const shares = num(c.shares) + (!isRecord && !sleeve ? other : 0);
    const split = { equityMin: Math.round(shares), bondMin: Math.round(num(c.bonds)), cashTarget: Math.round(num(c.cash)) };
    const recordOther = isRecord && sleeve ? (held.diversifiers ? num(held.diversifiers.value) : other) : 0;
    out = { ...s, ...split, diversifierStart: sleeve ? Math.round(isRecord ? recordOther : other) : 0 };
    // the classes as written can differ from the value read by a rounding: the pension is the value read (plus the sleeve's)
    const want = Math.round(num(held.pension.value) + (isRecord && sleeve ? recordOther : 0));
    const have = out.equityMin + out.bondMin + out.cashTarget + out.diversifierStart;
    if (have !== want) out.equityMin += want - have;
  } else {
    const total = num(held.pension.value) + (held.diversifiers ? num(held.diversifiers.value) : 0);
    out = typeof potsAs === 'function' ? potsAs(s, total) : { ...s, equityMin: Math.round(total), bondMin: 0, cashTarget: 0, diversifierStart: 0 };
  }
  if (held.isa) out.isaBalance = Math.max(0, Math.round(num(held.isa.value)));
  if (held.gia) out.taxableStart = Math.max(0, Math.round(num(held.gia.value)));
  const sp = isObj(s.strategyParams) ? s.strategyParams : null;
  if (sp && num(sp.sippTotal) > 0) {
    out.strategyParams = { ...sp, sippTotal: Math.round(sippTodayOf(out)) };
    if (held.isa && sp.isaTotal != null) out.strategyParams.isaTotal = out.isaBalance;
  }
  return out;
}

/** The pension's classes as the plan's pots hold them, for a statement of what is held (CLASS_KEYS order). */
export function classesOfPots(s) {
  const x = s || {};
  return { shares: Math.round(num(x.equityMin)), bonds: Math.round(num(x.bondMin)), cash: Math.round(num(x.cashTarget)), other: Math.round(num(x.diversifierStart)) };
}

export { CLASS_KEYS };

/** The Decision settings' pots a lock seeds (PlanCommit.seedDecisionFromStress). */
export const SEED_POT_KEYS = Object.freeze(['equityMin', 'bondMin', 'cashTarget', 'diversifierStart', 'isaBalance', 'taxableStart']);

/**
 * The Stress settings the Decision tool is seeded from (7.26.0): the settings as read, except on a plan with months recorded
 * whose pots are read from what is held but were not typed since it was last unlocked. There the Decision tool keeps the pots
 * it was seeded with, so that unlocking and locking again with nothing changed leaves every month recorded under the settings
 * it was recorded under (PlanCommit.decisionSettingsChecksum, PlanLock.planDependents), as before 7.26.0; pots typed while
 * unlocked seed it as they did. The document and the Stress settings are still priced on what is held.
 */
export function seedSettingsOf(plan, ss) {
  const s = ss || {};
  if (!isObj(s.potsFrom)) return s;
  const p = plan || {};
  const history = Array.isArray(p.decisionTool && p.decisionTool.history) ? p.decisionTool.history.filter(isObj) : [];
  if (!history.length) return s;
  const ds = p.decisionTool && isObj(p.decisionTool.settings) ? p.decisionTool.settings : {};
  const held = isObj(p.heldNow) ? p.heldNow : null;
  const typedSince = s.potsFrom.from === 'typed' && held && held.from === 'typed' && (typeof ds.unlockedAt !== 'string' || String(held.writtenAt || '') > ds.unlockedAt);
  if (typedSince) return s;
  const out = { ...s };
  for (const k of SEED_POT_KEYS) if (typeof ds[k] === 'number') out[k] = ds[k];
  // a bought way's own totals follow what is held (heldPotsOf): the seed keeps the ones it has
  if (isObj(ds.strategyParams) && isObj(s.strategyParams) && (ds.strategyId || 'pots-and-valves') === (s.strategyId || 'pots-and-valves')) {
    out.strategyParams = { ...s.strategyParams };
    for (const k of ['sippTotal', 'isaTotal']) if (k in ds.strategyParams) out.strategyParams[k] = ds.strategyParams[k]; else delete out.strategyParams[k];
  }
  return out;
}

/**
 * What a person typed as held, as a statement (7.26.0, `heldNow` with `from: 'typed'`): written when pots are typed into a plan
 * that has stopped and is not locked (the full view's Settings, the simple view's pots page), dated today, by class. The
 * pension's classes are the pots typed (the diversifier sleeve as "other"); the ISA and the taxable account are one figure
 * each, in the class the plan grows them as (cash, else shares). Pure: `now` handed in.
 */
export function typedHeldOf(settings, { now }) {
  const s = settings || {};
  const at = now instanceof Date ? now : new Date(now);
  const pad = (n) => String(n).padStart(2, '0');
  const day = at.getFullYear() + '-' + pad(at.getMonth() + 1) + '-' + pad(at.getDate());
  const zero = () => ({ shares: 0, bonds: 0, cash: 0, other: 0 });
  const pension = classesOfPots(s);
  const isaV = Math.max(0, Math.round(num(s.isaBalance)));
  const isa = zero(); isa[s.isaGrowth === 'invested' ? 'shares' : 'cash'] = isaV;
  const giaV = Math.max(0, Math.round(num(s.taxableStart)));
  const taxable = zero(); taxable[s.taxableMix === 'cash' ? 'cash' : ['gilt', 'gilts', 'bond', 'bonds'].includes(s.taxableMix) ? 'bonds' : 'shares'] = giaV;
  const all = zero();
  for (const k of CLASS_KEYS) all[k] = pension[k] + isa[k] + taxable[k];
  return { asOf: day, writtenAt: at.toISOString(), from: 'typed', pension, isa, taxable, all, lines: 0, ladderYears: null };
}

/**
 * What you hold today, said on a locked plan (7.32.0): the boxes of the card "What you hold today" (src/ui/heldSayUi.js) as the
 * statement a plan that is not locked writes from its typed pots (typedHeldOf, the same builder and shape, `from: 'typed'`), so
 * every reader, a copy, a download, an opened file, the upgrade and close-and-carry-on take it exactly as they take that one.
 *
 *   heldSayCheckOf(typed)   the boxes checked: { ok, said: { cash, bonds, shares, other, isa, taxable } } | { ok: false, problems }
 *                           problems by box: 'notNumber' (not a figure, or below nothing); `pension: 'nothing'` when every
 *                           pension box is empty. An empty ISA or taxable box is £0.
 *   statedHeldPatch(plan, typed, { now, settings })  → { ok, patch: { heldNow } } | { ok: false, problems } | { ok: false, why }
 *     why 'notLocked' (a plan not locked says what it holds through its Settings), 'closed', 'saving' (a plan still saving has
 *     its pension today on the Saving tab). `settings` the plan's Stress settings as read (how its ISA and taxable account are
 *     held, for the class each one figure is kept in). `lastRecord`: the newest month recorded when it is said (HeldToday's rule).
 * Pure: `now` handed in.
 */
export const HELD_SAY_BOXES = Object.freeze(['cash', 'bonds', 'shares', 'other', 'isa', 'taxable']);
const PENSION_BOXES = Object.freeze(['cash', 'bonds', 'shares', 'other']);

export function heldSayCheckOf(typed) {
  const t = isObj(typed) ? typed : {};
  const problems = {};
  const said = {};
  let any = false;
  for (const k of HELD_SAY_BOXES) {
    const raw = typeof t[k] === 'string' ? t[k].replace(/[£,\s]/g, '') : t[k];
    if (raw === '' || raw == null) { said[k] = 0; continue; }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) { problems[k] = 'notNumber'; continue; }
    said[k] = Math.round(n);
    if (PENSION_BOXES.includes(k)) any = true;
  }
  if (!any && !Object.keys(problems).some((k) => PENSION_BOXES.includes(k))) problems.pension = 'nothing';
  return Object.keys(problems).length ? { ok: false, problems } : { ok: true, said };
}

export function statedHeldPatch(plan, typed, { now, settings = null } = {}) {
  if (!(now instanceof Date)) throw new Error('statedHeldPatch: the moment comes in as `now`');
  const p = plan || {};
  if (p.closedAt != null) return { ok: false, why: 'closed' };
  if (!lockedPlan(p)) return { ok: false, why: 'notLocked' };
  const s = settings || (p.stressTool && p.stressTool.settings) || {};
  if (s.retired === false) return { ok: false, why: 'saving' };
  const c = heldSayCheckOf(typed);
  if (!c.ok) return c;
  const d = c.said;
  const st = typedHeldOf({ equityMin: d.shares, bondMin: d.bonds, cashTarget: d.cash, diversifierStart: d.other, isaBalance: d.isa, taxableStart: d.taxable, isaGrowth: s.isaGrowth, taxableMix: s.taxableMix }, { now });
  const history = Array.isArray(p.decisionTool && p.decisionTool.history) ? p.decisionTool.history.filter(isObj) : [];
  const rec = monthRecordCandidates(history).map((x) => String(x.asOf || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)).sort().pop() || null;
  return { ok: true, patch: { heldNow: { ...st, lastRecord: rec } } };
}

/** The pots a person types (any one changed writes the statement): the pension's classes, the ISA, the taxable account. */
export const TYPED_POT_KEYS = Object.freeze(['equityMin', 'bondMin', 'cashTarget', 'diversifierStart', 'isaBalance', 'taxableStart']);

/**
 * The write of pots typed (7.26.0): `{ heldNow }` with the statement of what is held, on a plan that has stopped and is not
 * locked; `{}` otherwise (a saver's typed pension is the pension today, PensionToday.pensionTodayPatch; a locked plan's pots
 * are frozen). Never a month in `decisionTool.history`. `settings` are the pots as typed (the whole form as saved).
 */
export function typedHeldPatch(plan, settings, { now }) {
  const s = settings || {};
  if (!plan || s.retired === false || lockedPlan(plan)) return {};
  const st = typedHeldOf(s, { now });
  const sum = (c) => CLASS_KEYS.reduce((t, k) => t + num(c[k]), 0);
  // a pension of nothing is written only over a dated figure (else that figure, older, would still be read: the pots typed
  // would not be what the plan reads back); on a plan with nothing dated it is no statement at all
  if (sum(st.pension) <= 0 && !heldTodayOf(plan, { settings: s }).dated) return {};
  return { heldNow: st };
}

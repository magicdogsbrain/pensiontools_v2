/**
 * 7.27.0: on a way that pays by contract (the full gilt ladder, the ladder with rotation, the schedule bought up front) the
 * month's record can say what the pension holds by kind, and every reader reads it the same way.
 *   1. the entry: the shares box (and the other box where there is some), the gilts the rest, the refusal, the pre-fill
 *   2. the month's result: the plan's sum as before; the cash the plan sets aside beside what is held, as information
 *   3. one reading on every page: a record with shares, and a statement of the same day, read the same by kind
 *   4. the Review's block of what is held beside what the plan holds today, shown only beyond the margin
 *   5. the lock from the record on Pots & Valves starts from the recorded figures
 * Every person and figure here is made up.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.mock('../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { handlersOf } from './helpers/handlers.js';
import { platformBoxes, splitFromPlatform, enteredBlock, prefillFromHistory, prefillFromHeld, prefillNote, HELD_OVER_TOTAL } from '../src/services/MonthlyEntry.js';
import { platformEntryHtml, paintEntryMode, readMonthlyEntry, resetMonthlyEntry, entryOptionsOf, prefillMonthlyEntry, HELD_LINE } from '../src/ui/monthlyEntry.js';
import { monthInputsOf, decideMonth, recordOf } from '../src/services/MonthDecision.js';
import { heldInsteadOf, heldInsteadWords, CONTRACT_IDS } from '../src/services/DecisionOverlay.js';
import { contractRecord, contractOtherOf } from '../src/services/ContractWays.js';
import { heldTodayOf } from '../src/services/HeldToday.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { heldAgainstPlanOf, HELD_MARGIN } from '../src/services/HeldAgainstPlan.js';
import { planHoldsTodayOf } from '../src/services/MovingByClass.js';
import { sectionsOf } from '../src/ui/reviewView.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { contextFor } from '../src/reading/context.js';
import { heldVsPlanFor } from '../src/ui/heldVsPlan.js';
import { decisionSettingsChecksum } from '../src/storage/DecisionRepository.js';
import { defaultTaxYearConfig } from '../src/models/TaxYear.js';

const NOW = new Date(2026, 11, 12, 12, 0, 0);
const MONTH = '2026-12';
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const LADDER = () => asRead(read('tests/fixtures/plans/03-gilt-ladder-locked.json'));   // locked on the full gilt ladder, drawing
const PNV = () => asRead(read('tests/fixtures/plans/02-pnv-draft.json'));
const BUCKETS = () => asRead(read('tests/fixtures/plans/04-buckets-running.json'));
const clone = (x) => JSON.parse(JSON.stringify(x));

/** The month worked out from the platform view's figures, as the Decision tool's Calculate does, and the record it keeps. */
function month(plan, typed, { byKind = true } = {}) {
  const I = monthInputsOf(plan, { now: NOW });
  const split = splitFromPlatform(typed, { contract: I.contract, hasDiversifiers: false, byKind });
  if (split.problem) return { problem: split.problem };
  const entered = enteredBlock('platform', typed, split);
  const taxYears = I.taxYears && I.taxYears['26/27'] ? I.taxYears : { ...(I.taxYears || {}), '26/27': { ...defaultTaxYearConfig(), startMonth: 12 } };
  const d = decideMonth(I, MONTH, { equity: split.equity, bond: split.bond, cash: split.cash, isa: 0, diversifier: split.diversifier, gia: 0 }, { entered, taxYears, byKind });
  return { I, d, record: recordOf(d, I.settings) };
}
const withRecord = (plan, record) => ({ ...plan, decisionTool: { ...plan.decisionTool, history: [...(plan.decisionTool.history || []).filter((r) => r.date !== record.date), record] } });

describe('1. the entry: what is held by kind on a gilt-ladder plan', () => {
  it('the boxes: total, cash, shares; other only where there is some; the simple view (no byKind) as before', () => {
    expect(platformBoxes({ contract: true, byKind: true }).map((b) => b.key)).toEqual(['total', 'cash', 'shares']);
    expect(platformBoxes({ contract: true, byKind: true, hasOther: true }).map((b) => b.key)).toEqual(['total', 'cash', 'shares', 'other']);
    expect(platformBoxes({ contract: true }).map((b) => b.key)).toEqual(['total', 'cash']);
    expect(platformBoxes({ contract: false, byKind: true }).map((b) => b.key)).toEqual(['total', 'cash', 'bonds']);   // not a gilt ladder: as before
  });
  it('the split: the gilts are the rest; empty boxes give the split 7.26.2 gave, byte for byte', () => {
    expect(splitFromPlatform({ total: 400000, cash: 20000, shares: 150000, other: 10000 }, { contract: true, byKind: true }))
      .toEqual({ equity: 150000, bond: 220000, cash: 20000, diversifier: 10000, problem: null });
    const empty = splitFromPlatform({ total: 400000, cash: 20000, shares: '', other: '' }, { contract: true, byKind: true });
    expect(empty).toEqual(splitFromPlatform({ total: 400000, cash: 20000 }, { contract: true }));
    expect(enteredBlock('platform', { total: 400000, cash: 20000, bonds: '', diversifiers: '' }, empty))
      .toEqual(enteredBlock('platform', { total: 400000, cash: 20000 }, splitFromPlatform({ total: 400000, cash: 20000 }, { contract: true })));
  });
  it('cash, shares and other over the total: refused in words, nothing worked out', () => {
    const s = splitFromPlatform({ total: 100000, cash: 30000, shares: 60000, other: 20000 }, { contract: true, byKind: true });
    expect(s.problem).toBe(HELD_OVER_TOTAL);
    expect(HELD_OVER_TOTAL).not.toMatch(/should/i);
  });
  it('the platform view draws the shares box, the line under the boxes and the refusal line; every handler parses', () => {
    const html = platformEntryHtml({ contract: true, byKind: true, hasOther: false });
    expect(html).toContain('id="entryPlatShares"');
    expect(html).not.toContain('id="entryPlatOther"');
    expect(html).toContain('id="entryPlatProblem"');
    expect(html).toContain(HELD_LINE);
    expect([...handlersOf(html)]).toEqual(['setEntryMode']);
    expect(platformEntryHtml({ contract: true, byKind: true, hasOther: true })).toContain('id="entryPlatOther"');
  });
  it('the form refuses beside the boxes and keeps the shares in the split the record keeps (no new key)', () => {
    document.body.innerHTML = '<div id="entryPlatform"></div><div id="entryByType"><input id="entryEquity"><input id="entryBond"><input id="entryCash"><div id="entryDiversifierGroup"><input id="entryDiversifier"></div></div><p id="entryModeNote"></p>';
    localStorage.clear();
    resetMonthlyEntry({ contract: true, byKind: true, hasOther: true });
    const set = (id, v) => { document.getElementById(id).value = String(v); };
    set('entryPlatTotal', 100000); set('entryPlatCash', 30000); set('entryPlatShares', 60000); set('entryPlatOther', 20000);
    const bad = readMonthlyEntry();
    expect(bad.problem).toBe(HELD_OVER_TOTAL);
    expect(bad.entered).toBeNull();
    expect(document.getElementById('entryPlatProblem').textContent).toBe(HELD_OVER_TOTAL);
    set('entryPlatShares', 40000); set('entryPlatOther', 5000);
    const ok = readMonthlyEntry();
    expect(ok.problem).toBeNull();
    expect(document.getElementById('entryPlatProblem').textContent).toBe('');
    expect(ok).toMatchObject({ equity: 40000, bond: 25000, cash: 30000, diversifier: 5000 });
    expect(Object.keys(ok.entered.typed).sort()).toEqual(['bonds', 'cash', 'diversifiers', 'total']);
    expect(ok.entered.split).toEqual({ equity: 40000, bond: 25000, cash: 30000, diversifier: 5000 });
    expect(document.getElementById('entryDiversifierGroup').style.display).toBe('');
    resetMonthlyEntry({ contract: true, byKind: true, hasOther: false });
    expect(document.getElementById('entryDiversifierGroup').style.display).toBe('none');
  });
  it('the pre-fill: the last record\'s own kinds; a newer statement\'s kinds, said with its day', () => {
    const rec = { date: '2026-11', equity: 150000, bond: 220000, cash: 20000, entered: { mode: 'platform', typed: { total: 400000, cash: 20000, bonds: 0, diversifiers: 10000 }, split: { equity: 150000, bond: 220000, cash: 20000, diversifier: 10000 } } };
    expect(prefillFromHistory([rec], { contract: true })).toMatchObject({ from: '2026-11', total: 400000, cash: 20000, shares: 150000, other: 10000 });
    const old = { date: '2026-11', equity: 0, bond: 380000, cash: 20000 };   // a record made before 7.27.0
    expect(prefillFromHistory([old], { contract: true })).toMatchObject({ total: 400000, cash: 20000, shares: 0, other: 0 });
    const held = { dated: true, pension: { from: 'holdings', asOf: '2026-12-03', byClass: { shares: 100000, bonds: 250000, cash: 30000, other: 0 } } };
    const p = prefillFromHeld(held, '2026-11');
    expect(p).toMatchObject({ from: '2026-12', total: 380000, cash: 30000, shares: 100000, other: 0 });
    expect(prefillNote(p)).toMatch(/^Filled in from what you said you hold on 3 December 2026/);
    expect(prefillFromHeld(held, '2026-12')).toBeNull();   // the record of the same month is newer or as new: it wins
    expect(prefillFromHeld({ dated: true, pension: { ...held.pension, from: 'record' } }, null)).toBeNull();
  });
  it('the other box shows where the plan has a sleeve, the last record holds some, or the statement does', () => {
    expect(entryOptionsOf('full-il-gilt', {}, { byKind: true, history: [] }).hasOther).toBe(false);
    expect(entryOptionsOf('full-il-gilt', { diversifierStart: 5000 }, { byKind: true }).hasOther).toBe(true);
    expect(entryOptionsOf('full-il-gilt', {}, { byKind: true, history: [{ date: '2026-11', byClass: { other: 4000 } }] }).hasOther).toBe(true);
    expect(entryOptionsOf('gilt-rotation', {}, { byKind: true, held: { dated: true, pension: { byClass: { other: 1 } } } }).hasOther).toBe(true);
    expect(entryOptionsOf('pots-and-valves', {}, { byKind: true }).contract).toBe(false);
  });
  it('prefillMonthlyEntry fills the shares box from the last record', () => {
    document.body.innerHTML = '<div id="entryPlatform"></div><div id="entryByType"><input id="entryEquity"><input id="entryBond"><input id="entryCash"><div id="entryDiversifierGroup"><input id="entryDiversifier"></div></div>';
    localStorage.clear();
    resetMonthlyEntry({ contract: true, byKind: true });
    prefillMonthlyEntry([{ date: '2026-11', equity: 150000, bond: 230000, cash: 20000 }], { contract: true, byKind: true });
    expect(document.getElementById('entryPlatTotal').value).toBe('400000');
    expect(document.getElementById('entryPlatShares').value).toBe('150000');
  });
});

describe('2. the month\'s result on a locked gilt ladder', () => {
  it('the ways that pay by contract are the three', () => {
    expect([...CONTRACT_IDS].sort()).toEqual(['floor-the-schedule', 'full-il-gilt', 'gilt-rotation']);
  });
  it('the plan\'s sum does not move with shares; the record keeps what is held', () => {
    const plan = LADDER();
    const gilts = month(plan, { total: 600000, cash: 40000 });
    const held = month(plan, { total: 600000, cash: 40000, shares: 200000, other: 15000 });
    for (const k of ['sippDraw', 'stdSipp', 'isaDraw', 'totalMonthlyNet', 'monthlyTax', 'taxFree', 'source', 'drawFromEquity', 'drawFromBond', 'drawFromCash', 'inProtection']) { expect(held.d[k], k).toBeDefined(); expect(held.d[k], k).toEqual(gilts.d[k]); }
    expect(held.d.sippDraw).toBeGreaterThan(0);
    expect(held.record.equity).toBe(200000);
    expect(held.record.bond).toBe(345000);
    expect(held.record.cash).toBe(40000);
    expect(held.record.byClass).toMatchObject({ shares: 200000, bonds: 345000, cash: 40000, other: 15000 });
    expect(contractRecord(held.record)).toBe(true);
    expect(contractOtherOf(held.record)).toBe(15000);
    expect(held.record.total).toBe(600000);
    // left empty, the record is the one 7.26.2 keeps
    expect(gilts.record.equity).toBe(0);
    expect(gilts.record.bond).toBe(560000);
  });
  it('a caller that does not ask by kind (the simple view) gets the month 7.26.2 gave for the same pots', () => {
    const plan = LADDER();
    const I = monthInputsOf(plan, { now: NOW });
    const pots = { equity: 300000, bond: 100000, cash: 40000, isa: 0, diversifier: 0, gia: 0 };
    const plain = decideMonth(I, MONTH, pots);
    const kinds = decideMonth(I, MONTH, pots, { byKind: true });
    expect(plain.strategyOverlay.heldDiffers).toBeUndefined();
    expect(kinds.strategyOverlay.heldDiffers).toBe(true);
    expect(plain.drawFromEquity).toBeGreaterThan(0);   // the engine read the shares as 7.26.2 did
    expect(kinds.drawFromEquity).toBe(0);              // by kind: the plan's sum, on the gilts and cash as before
    expect(kinds.sippDraw).toBe(plain.sippDraw);
  });
  it('the words when the cash is less than the plan sets aside and shares are held: both figures, nothing to sell', () => {
    const lp = { cashYears: { need: 54000, months: 18 } };
    const h = heldInsteadOf(lp, { cash: 20000, shares: 150000 });
    expect(h.words).toBe('Your plan pays the next 18 months from cash it sets aside: £54,000. You hold £20,000 in cash and £150,000 in shares.');
    expect(heldInsteadWords({ months: 1, need: 3000, cash: 0, shares: 10, other: 5 })).toBe('Your plan pays the next month from cash it sets aside: £3,000. You hold £0 in cash, £10 in shares and £5 in other holdings.');
    expect(heldInsteadOf(lp, { cash: 60000, shares: 150000 })).toBeNull();   // enough cash: nothing said
    expect(heldInsteadOf(lp, { cash: 20000 })).toBeNull();   // nothing held beside gilts and cash: nothing said
    expect(h.words).not.toMatch(/should|sell/i);
  });
  it('the month on the plan says it: the note carries the words when the cash is short', () => {
    const plan = LADDER();
    const m = month(plan, { total: 600000, cash: 1000, shares: 200000 });
    const ov = m.d.strategyOverlay;
    expect(ov.heldDiffers).toBe(true);
    expect(ov.heldInstead).toMatchObject({ cash: 1000, shares: 200000, other: 0 });
    expect(ov.note).toContain(ov.heldInstead.words);
    expect(m.record.strategyNote).toContain('You hold £1,000 in cash and £200,000 in shares.');
    // left empty: no such words, and the note is the one 7.26.2 gave
    const g = month(plan, { total: 600000, cash: 1000 });
    expect(g.d.strategyOverlay.heldInstead).toBeUndefined();
    expect(g.d.strategyOverlay.heldDiffers).toBeUndefined();
  });
  it('a locked plan\'s settings and their checksum do not move when a month is recorded', () => {
    const plan = LADDER();
    const before = clone({ ss: plan.stressTool.settings, ds: plan.decisionTool.settings });
    const sum = decisionSettingsChecksum(plan.decisionTool.settings);
    const m = month(plan, { total: 600000, cash: 40000, shares: 200000 });
    const after = withRecord(plan, m.record);
    expect(clone({ ss: after.stressTool.settings, ds: after.decisionTool.settings })).toEqual(before);
    expect(decisionSettingsChecksum(after.decisionTool.settings)).toBe(sum);
    expect(m.record.settingsChecksum === undefined || m.record.settingsChecksum === month(plan, { total: 600000, cash: 40000 }).record.settingsChecksum).toBe(true);
  });
  it('Pots & Valves and Buckets: the shares box does not exist and the month is the same with or without the full view', () => {
    for (const plan of [PNV(), BUCKETS()]) {
      const typed = { total: 500000, cash: 30000, bonds: 120000, shares: 99999 };
      const a = month(plan, typed, { byKind: true }), b = month(plan, typed, { byKind: false });
      expect(a.problem).toBeUndefined();
      expect(a.record).toEqual(b.record);
      expect(a.record.equity).toBe(350000);
    }
  });
});

describe('3. one reading of what is held', () => {
  it('a record with shares and a statement of the same day read the same by kind', () => {
    const plan = LADDER();
    const m = month(plan, { total: 600000, cash: 40000, shares: 200000, other: 15000 });
    const byRecord = withRecord(plan, m.record);
    const settings = effectiveStressSettings(byRecord, { now: NOW });
    const r = heldTodayOf(byRecord, { settings });
    expect(r.pension.from).toBe('record');
    expect(r.pension.value).toBe(600000);
    expect(r.pension.byClass).toMatchObject({ shares: 200000, bonds: 345000, cash: 40000, other: 15000 });
    // the same figures typed as a statement of what is held, that day, on the plan as it was before the month
    const byStatement = { ...plan, heldNow: { from: 'typed', asOf: '2026-12-01', pension: { shares: 200000, bonds: 345000, cash: 40000, other: 15000 } } };
    const s = heldTodayOf(byStatement, { settings: effectiveStressSettings(byStatement, { now: NOW }) });
    expect(s.pension.from).toBe('typed');
    expect(s.pension.value).toBe(r.pension.value);
    expect(s.pension.byClass).toEqual(r.pension.byClass);
    // and the lock's pots read from either are the same four figures
    const open = (p) => { const o = clone(p); o.decisionTool.settings.locked = false; delete o.planDocument; o.stressTool.settings = { ...o.stressTool.settings, strategyId: 'pots-and-valves' }; return effectiveStressSettings(o, { now: NOW }); };
    const pick = (x) => [x.equityMin, x.bondMin, x.cashTarget, x.diversifierStart || 0];
    expect(pick(open(byRecord))).toEqual(pick(open(byStatement)));
  });
  it('unlock and lock on Pots & Valves: the lock starts from the recorded figures', () => {
    const plan = LADDER();
    const m = month(plan, { total: 600000, cash: 40000, shares: 200000, other: 15000 });
    const rec = withRecord(plan, m.record);
    const open = clone(rec);
    open.decisionTool.settings.locked = false;
    delete open.planDocument;
    open.stressTool.settings = { ...open.stressTool.settings, strategyId: 'pots-and-valves' };
    const s = effectiveStressSettings(open, { now: NOW });
    // no gold-and-trend sleeve: the other holdings are counted with shares, as a statement's are
    expect({ equity: s.equityMin, bond: s.bondMin, cash: s.cashTarget, other: s.diversifierStart || 0 }).toEqual({ equity: 215000, bond: 345000, cash: 40000, other: 0 });
    const sleeve = clone(open);
    sleeve.stressTool.settings.diversifierStart = 10000;
    const t = effectiveStressSettings(sleeve, { now: NOW });
    expect({ equity: t.equityMin, bond: t.bondMin, cash: t.cashTarget, other: t.diversifierStart }).toEqual({ equity: 200000, bond: 345000, cash: 40000, other: 15000 });
  });
});

describe('4. the Review: what is held beside what the plan holds today', () => {
  const lp = { cashYears: { need: 40000, months: 12 } };
  const ladder = { rungs: [] };
  it('the margin is a twentieth of the pension', () => { expect(HELD_MARGIN).toBe(0.05); });
  it('within the margin nothing shows; beyond it, it does; gilts and cash alone never show it', () => {
    const plan = planHoldsTodayOf({ strategyId: 'full-il-gilt', ladder, lp, y: 0.01, total: 400000, todayIso: '2026-12-12', spareInvested: false });
    const of = (amounts) => heldAgainstPlanOf({ held: { dated: true, pension: { from: 'record', asOf: '2026-12', value: 400000, byClass: amounts } }, strategyId: 'full-il-gilt', ladder, lp, y: 0.01, todayIso: '2026-12-12' });
    const pc = plan.amounts;
    const under = of({ shares: 19000, bonds: pc.bonds, cash: pc.cash - 19000, other: 0 });
    expect(under.differs).toBe(false);
    const over = of({ shares: 21000, bonds: pc.bonds, cash: pc.cash - 21000, other: 0 });
    expect(over.differs).toBe(true);
    expect(over.margin).toBe(20000);
    const giltsOnly = of({ shares: 0, bonds: 100000, cash: 300000, other: 0 });
    expect(giltsOnly.differs).toBe(false);
  });
  it('the block shows on a locked gilt ladder with shares recorded, and not when the shares are left empty', () => {
    const plan = LADDER();
    const show = (p) => {
      const settings = effectiveStressSettings(p, { now: NOW });
      const base = reviewBaseOf(p, contextFor(p, { now: NOW, plans: [p] }), { settings });
      const V = heldVsPlanFor(p, { now: NOW, settings, phase: base.phase });
      return sectionsOf({ ...base, heldVsPlan: V }).map((x) => ({ id: x.id, html: x.html }));
    };
    const empty = show(withRecord(plan, month(plan, { total: 600000, cash: 40000 }).record));
    expect(empty.map((x) => x.id)).not.toContain('held');
    const shares = show(withRecord(plan, month(plan, { total: 600000, cash: 40000, shares: 250000 }).record));
    const ids = shares.map((x) => x.id);
    expect(ids).toContain('held');
    expect(ids.indexOf('held')).toBe(ids.indexOf('where') + 1);
    const block = shares.find((x) => x.id === 'held').html;
    expect(block).toContain('The chance and the figures on this page are worked out on what your plan holds, not on what you hold.');
    expect(block).toContain('£250,000');
    expect(block).not.toMatch(/should|danger|warn/i);
  });
});

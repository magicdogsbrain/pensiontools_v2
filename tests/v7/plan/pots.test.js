/**
 * T1 (research/v7/editing-in-v7.md 9.5): the pure reader and writer of "Your pots and tax".
 *  - potsOf on the 12 corpus plans × 3 dates; a plan as saved writes nothing; the lumpy plan's facts (an ordinary account at
 *    the higher rate, earnings) and the saver's (the planner's projection at the stop);
 *  - read∘write∘read is identity over random editable plans and random typed boxes (fast-check): only POTS_WRITES paths,
 *    every other byte unchanged, Undo byte for byte, a second write empty, the read-back equal to what was typed;
 *  - the written plan read by the planner's own readers — chargesPctOf, isaGrowthOf, bandsOf, sippTodayOf and
 *    createSimulationConfigFromSettings — shows what the screen showed;
 *  - absent keys stay absent when untouched; a locked plan from before charges or the ISA choice never gains either key;
 *  - the bought list is the planner's; the problems in their ids; a locked plan writes nothing; the stale rule; the
 *    sub-step, the address and the plan page's section and link.
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { potsOf, potsPatch, applyPatch, boxesOf, savedPots, checkPots, splitTotal, sharesOf, notUsedBy, BOUGHT } from '../../../src/answers/plan/pots.js';
import { answerAge, bandsOf } from '../../../src/answers/plan/about.js';
import { POTS_FIELDS, POTS_WRITES, POTS_HELD_WRITES, ALL_WRITES, ABOUT_WRITES, INCOME_WRITES, SPEND_WRITES, LASTS_WRITES, LOCK_WRITES, UNLOCK_WRITES, DOCUMENT_WRITES, WAY_WRITES, MIX_WRITES, isPotsPath, isPlanEditPath, ISA_GROWTHS, ISA_USES, TAXABLE_MIXES, GIA_BANDS, TAX_MODES, TAX_FREES, HOUSEHOLD_WRITES, PLANS_WRITES, CLOSE_WRITES, LATER_DRAFT_WRITES } from '../../../src/answers/plan/schema.js';
import { SUB_STEPS, ALL_SUB_STEPS } from '../../../src/answers/plan/steps.js';
import { planPage } from '../../../src/answers/plan/read.js';
import { parse, format, screenName, PLAN_SUB_STEPS } from '../../../src/v7/router/routes.js';
import { effectiveStressSettings, laterDraftReading } from '../../../src/services/PlanReading.js';
import { chargesPctOf, normaliseChargesPct } from '../../../src/services/Charges.js';
import { isaGrowthOf } from '../../../src/services/IsaGrowth.js';
import { sippTodayOf, potScaleOf } from '../../../src/services/PotsAtRetirement.js';
import { ISA_STRATEGIES } from '../../../src/services/IsaDrawdown.js';
import { RISK_PRESETS } from '../../../src/services/GlidepathService.js';
import { BOUGHT_STRATEGIES } from '../../../src/ui/strategySettingsUse.js';
import { createSimulationConfigFromSettings } from '../../../src/storage/StressRepository.js';
import { runPositionOf } from '../../../src/services/PlanFromToday.js';
import { deriveTiming } from '../../../src/services/PlanTiming.js';
import { POTS } from '../../../src/v7/copy/pots.js';
import { pensionToday, isaToday, giaToday, pensionBoxOf } from '../../../src/reading/money.js';
import { potAtStop } from '../../../src/reading/atStop.js';
import { money, moneyK } from '../../../src/reading/format.js';
import { PLAN } from '../../../src/v7/copy/plan.js';
import { corpus, entriesAt, entryOf, household, DATES, TODAY, noon } from './_plans.js';

const C = corpus();
const text = (v) => JSON.stringify(v);
const strip = (plan) => { const out = JSON.parse(JSON.stringify(plan)); for (const p of ALL_WRITES) { const parts = p.split('.'); let o = out; for (let i = 0; i < parts.length - 1 && o; i++) o = o[parts[i]]; if (o) delete o[parts[parts.length - 1]]; } return out; };
// the first pension typed on a plan with none is written as its pension today (accumulationTool.settings/.history, as the full
// view's pot box writes it): a plan that had no accumulationTool keeps the empty holder the write made, which reads as nothing
const noEmptyHolder = (plan) => { const out = JSON.parse(JSON.stringify(plan)); if (out.accumulationTool && typeof out.accumulationTool === 'object' && !Object.keys(out.accumulationTool).length) delete out.accumulationTool; return out; };
const isLocked = (p) => !!(p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
// a draft saved with a later start (7.4.0) is written with its reading by every save (moveStart.withLaterDraft, tested in
// tests/laterStart.test.js): the pure step writer alone is not its whole save, so it is left out here
const EDITABLE = Object.values(C).filter((p) => !isLocked(p) && !laterDraftReading(entryOf(p).plan, { now: noon(TODAY) }));
const LUMPY = C['12-lumpy-db-gia'];
const SAVER = C['10-couple-b'];
const FRESH = C['01-fresh-default'];
const S = 'stressTool.settings.';

describe('T1 — the reading, on every corpus plan at three dates', () => {
  for (const today of DATES) {
    it(`at ${today}: found, every field has words, every derived line has words, a plan as saved writes nothing`, () => {
      const entries = entriesAt(today);
      for (const e of entries) {
        const a = potsOf(entries, e.plan.id, { today });
        expect(a.found).toBe(true);
        expect(a.fields.map((f) => f.path)).toEqual(POTS_FIELDS.map((f) => f.path));
        for (const f of a.fields) { expect(POTS.fields[f.path], f.path).toBeTruthy(); if (f.type === 'choice') for (const o of f.options) expect(POTS.fields[f.path].options[o], `${f.path}.${o}`).toBeTypeOf('string'); }
        for (const d of a.derived) { expect(POTS.derived[d.id], d.id).toBeTypeOf('string'); for (const v of Object.values(d.slots)) expect(v, d.id).not.toBeUndefined(); }
        for (const id of Object.values(a.useNotes)) expect(POTS.useNotes[id], id).toBeTypeOf('string');
        expect(a.errors, e.plan.id).toEqual({});
        expect(a.patch, e.plan.id).toEqual({});
        expect(a.locked).toBe(isLocked(e.plan));
        expect(a.editable).toBe(!a.locked);
        expect(a.savedLine).toMatchObject({ id: 'pots' });
        // every figure shown is the planner's own reading of the plan
        const s = savedPots(e.plan, { today });
        const ss = effectiveStressSettings(e.plan, { now: noon(today) });
        if (!a.locked) {
          // the pension box is the one reading's (step F1, lead4.md D3): the pension today on a saver's plan, the plan's own
          // pots (what its runs start from) on a plan drawing, nothing (an empty box) when no pension is known
          const box = pensionBoxOf(e.plan, { now: noon(today), settings: ss });
          if (!s.fundsMode) expect(s.values.pension).toBe(box.value == null ? 0 : box.value);
          if (!s.fundsMode && box.today) expect(s.values.pension).toBe(Math.round(pensionToday(e.plan, { now: noon(today), settings: ss }).value));
          else if (box && box.value != null) expect(s.values.pension).toBe(sippTodayOf(ss));
          expect(s.values.charges).toBe(chargesPctOf(ss));
          expect(s.values.isaGrowth).toBe(isaGrowthOf(ss));
          expect({ pa: s.values.pa, brl: s.values.brl, hrl: s.values.hrl }).toEqual(bandsOf(ss));
        }
        expect(a.notUsed).toEqual(notUsedBy(s.strategyId));
      }
    });
  }
  // (7.26.0, on purpose) the plan has stopped, is not locked and states what it holds (dated 11 September 2026): the boxes show
  // that, its pots in its saved list's classes, the ISA as held (until 7.26.0 they showed the figures first typed: 440,000 and 60,000)
  it('the lumpy plan (12): an ordinary account at the higher rate, earnings, bed-and-ISA on; retired, so no pots at the stop; the pots what it holds', () => {
    const s = savedPots(entryOf(LUMPY).plan, { today: TODAY });
    expect(s.later).toBe(false);
    expect(s.values).toMatchObject({ pension: 441900, isa: 59950, isaGrowth: 'cash', isaUse: 'minimiseEarlyTax', taxable: 85000, taxableMix: 'balanced', giaBand: 'higher', earnings: 12000, bedAndIsa: 'yes', charges: 0.5, pa: 12570, brl: 50270, hrl: 125140, taxMode: 'inflates', taxFree: 'drawdown', ufplsYears: null, ufplsThenIsa: 'no', bandFill: 'no' });
    expect(s.values.pots).toEqual({ equity: 281900, bond: 119800, cash: 40200, div: 0 });
    expect(boxesOf(entryOf(LUMPY).plan, { today: TODAY })).toEqual({ pension: '441900', isa: '59950', isaGrowth: 'cash', isaUse: 'minimiseEarlyTax', taxable: '85000', taxableMix: 'balanced', giaBand: 'higher', earnings: '12000', bedAndIsa: 'yes', charges: '0.5', pa: '12570', brl: '50270', hrl: '125140', taxMode: 'inflates', taxFree: 'drawdown', ufplsThenIsa: 'no', bandFill: 'no' });
    const v = potsOf(entriesAt(TODAY), LUMPY.id, { today: TODAY });
    expect(v.derived.map((d) => d.id)).toEqual(['pots.todayTaxable', 'pots.split', 'isa.cash', 'isa.use.minimiseEarlyTax', 'charges.some', 'tax.bands', 'tax.free.drawdown', 'tax.saves']);
    // (step F1, lead4.md D3) the money today every page says (src/reading/money.js: What you hold here), not the boxes' figures
    const rd = { now: noon(TODAY) };
    expect(v.derived[0].slots).toEqual({ pension: money(pensionToday(entryOf(LUMPY).plan, rd).value), isa: money(isaToday(entryOf(LUMPY).plan, rd).value), taxable: money(giaToday(entryOf(LUMPY).plan, rd).value) });
    expect(v.derived[1].slots).toEqual({ shares: '£281,900', bonds: '£119,800', cash: '£40,200', div: '' });
    expect(v.fields.find((f) => f.path === 'stopSipp')).toBeUndefined();   // no box for the pots at the stop (step F1)
    expect(v.fields.find((f) => f.path === 'taxableMix').applies).toBe(true);
    expect(v.fields.find((f) => f.path === 'ufplsYears').applies).toBe(false);
    expect(v.savedLine).toEqual({ id: 'pots', slots: { pension: '£441,900', isa: '£59,950', charges: '0.5' } });
    expect(v.useNotes).toEqual({});
    expect(v.notUsed).toEqual([]);
  });
  it('the saver (10): stopping later, the planner\'s own projection at the stop is shown and the boxes are blank; a fresh plan (01): no ordinary account, so its mix and band are not asked', () => {
    const s = savedPots(entryOf(SAVER).plan, { today: TODAY });
    expect(s.later).toBe(true);
    // (step F1, lead4.md D4) the pots at the stop: the one model (src/reading/atStop.js), never a box
    const worked = potAtStop(entryOf(SAVER).plan, { now: noon(TODAY) });
    expect(worked.source).toBe('worked');
    expect(s.atStop).toEqual(worked);
    const v = potsOf(entriesAt(TODAY), SAVER.id, { today: TODAY });
    expect(v.fields.find((f) => f.path === 'stopSipp')).toBeUndefined();
    expect(v.derived.find((d) => d.id === 'stop.projection').slots).toEqual({ sipp: moneyK(worked.middle), isa: moneyK(worked.isa) });
    expect(v.derived.find((d) => d.id === 'stop.band').slots).toEqual({ low: moneyK(worked.low), sipp: moneyK(worked.middle), high: moneyK(worked.high) });
    const f = potsOf(entriesAt(TODAY), FRESH.id, { today: TODAY });
    expect(f.fields.find((f) => f.path === 'taxableMix').applies).toBe(false);
    expect(f.derived.map((d) => d.id)).toContain('pots.today');
    expect(f.derived.map((d) => d.id)).not.toContain('stop.projection');
  });
  it('a locked plan (03, a gilt ladder): the document\'s pots and assumptions, the dial it is sized on, the parts a bought strategy ignores; 06 (locked before charges and the ISA choice) says so and never gains a key', () => {
    const l = savedPots(entryOf(C['20-locked-start-after-stop']).plan, { today: TODAY });
    expect(l.locked).toBe(true);
    expect(l.bought).toBe(true);
    expect(l.pinned).toEqual({ sipp: 640000, isa: 35000 });
    expect(l.values).toMatchObject({ pension: 640000, isa: 35000, isaUse: 'minimiseEarlyTax', charges: 0, pa: 12570 });
    const v = potsOf(entriesAt(TODAY), C['20-locked-start-after-stop'].id, { today: TODAY });
    // (step F2, D6) how the tax-free part is taken is read for every way of drawing (each "a year before tax"): never "not used"
    expect(v.notUsed).toEqual(['ufplsYears', 'ufplsThenIsa', 'bandFill', 'earnings', 'bedAndIsa']);
    expect(v.useNotes).toMatchObject({ pension: 'pinned', isa: 'pinned', isaGrowth: 'isaGrowthLocked' });   // locked before the choice: that note wins over the bought one
    expect(v.derived.map((d) => d.id)).toContain('pots.pinned');
    expect(v.derived.map((d) => d.id)).toContain('isa.use.minimiseEarlyTax');
    // the same ladder locked with its ISA held aside: a bought strategy never draws a held ISA, so no "rescue" line
    const held = JSON.parse(JSON.stringify(C['20-locked-start-after-stop']));
    held.planDocument.pots.isaPolicy = 'hold'; held.stressTool.settings.isaDrawdownStrategy = 'hold';
    const hv = potsOf(entriesAt(TODAY, [held]), held.id, { today: TODAY });
    expect(hv.derived.map((d) => d.id)).toContain('isa.use.holdBought');
    const old = savedPots(entryOf(C['06-pre-6.4-no-timing']).plan, { today: TODAY });
    expect(old.hasChargesKey).toBe(false);
    expect(old.hasIsaGrowthKey).toBe(false);
    expect(old.values.charges).toBe(0);
    expect(old.values.isaGrowth).toBe(null);
    const ov = potsOf(entriesAt(TODAY), C['06-pre-6.4-no-timing'].id, { today: TODAY });
    expect(ov.useNotes).toMatchObject({ charges: 'chargesLocked', isaGrowth: 'isaGrowthLocked' });
    expect(ov.derived.map((d) => d.id)).toContain('charges.locked');
    expect(ov.derived.map((d) => d.id)).toContain('isa.fixed');
    expect(ov.fields.find((f) => f.path === 'charges').applies).toBe(false);
    expect(ov.fields.find((f) => f.path === 'isaGrowth').applies).toBe(false);
    expect(potsPatch(entryOf(C['06-pre-6.4-no-timing']).plan, { charges: '0.5', isaGrowth: 'cash' }, { today: TODAY })).toEqual({ ok: false, errors: { plan: 'locked' }, patch: {}, previous: {} });
  });
  it('a plan whose pots come from its funds list (07): the pension box is not drawn and the line says where the figure comes from', () => {
    const v = potsOf(entriesAt(TODAY), C['07-pre-6.13-flat-params'].id, { today: TODAY });
    expect(v.fundsMode).toBe(true);
    expect(v.fields.find((f) => f.path === 'pension').applies).toBe(false);
    expect(v.derived.find((d) => d.id === 'pots.fromFunds').slots).toEqual({ pension: '£680,000' });
    expect(v.derived.map((d) => d.id)).toContain('isa.funds');
    expect(v.fields.find((f) => f.path === 'isaGrowth').applies).toBe(false);
    expect(potsPatch(entryOf(C['07-pre-6.13-flat-params']).plan, { pension: '1' }, { today: TODAY }).patch).toEqual({});
  });
});

describe('T1 — the write: the planner\'s keys, as its Save writes them', () => {
  // the lumpy plan with nothing dated (no saved list, no statement): its pots are the figures typed, as these writes were
  // written for (a plan read from what it holds is below: 7.26.0, the pots typed are also what is held today)
  const typedOnly = (raw) => { const p = JSON.parse(JSON.stringify(raw)); delete p.holdings; delete p.heldNow; return p; };
  const plan = entryOf(typedOnly(LUMPY)).plan;
  it('(7.26.0) on the plan as it is, read from what it holds: a pension typed writes the pots and the statement of what is held, dated today; the ISA as shown writes nothing', () => {
    const held = entryOf(LUMPY).plan;
    const p = potsPatch(held, { pension: '500,000' }, { today: TODAY });
    expect(p.ok).toBe(true);
    expect(Object.keys(p.patch).sort()).toEqual(['heldNow', S + 'bondMin', S + 'cashTarget', S + 'equityMin']);
    expect(p.patch.heldNow).toMatchObject({ asOf: TODAY, from: 'typed', lines: 0, ladderYears: null, isa: { cash: 59950 } });
    expect(p.patch.heldNow.pension.shares + p.patch.heldNow.pension.bonds + p.patch.heldNow.pension.cash).toBe(500000);
    const after = applyPatch(held, p.patch);
    expect(savedPots(after, { today: TODAY }).values.pension).toBe(500000);
    expect(potsPatch(held, {}, { today: TODAY }).patch).toEqual({});   // as saved: nothing
  });
  it('the pension pot total is written as the three pots in the saved proportions, cash the remainder; the planner adds them back to the total', () => {
    const p = potsPatch(plan, { pension: '500,000' }, { today: TODAY });
    expect(p.ok).toBe(true);
    // (7.26.0) the plan has stopped and is not locked: the pots typed are also what is held today (heldNow, from 'typed')
    expect(Object.keys(p.patch).sort()).toEqual(['heldNow', S + 'bondMin', S + 'cashTarget', S + 'equityMin']);
    expect(p.patch).toEqual({ [S + 'equityMin']: 318182, [S + 'bondMin']: 136364, [S + 'cashTarget']: 45454, heldNow: expect.objectContaining({ from: 'typed', asOf: TODAY, pension: { shares: 318182, bonds: 136364, cash: 45454, other: 0 } }) });
    expect(p.previous).toEqual({ [S + 'equityMin']: 280000, [S + 'bondMin']: 120000, [S + 'cashTarget']: 40000, heldNow: undefined });
    const after = applyPatch(plan, p.patch);
    expect(sippTodayOf(effectiveStressSettings(after, { now: noon(TODAY) }))).toBe(500000);
    expect(savedPots(after, { today: TODAY }).values.pension).toBe(500000);
    expect(sharesOf(savedPots(after, { today: TODAY }).values.pots).equity).toBeCloseTo(280000 / 440000, 4);
    // the engine's starting pots are the written ones
    const cfg = createSimulationConfigFromSettings({}, effectiveStressSettings(after, { now: noon(TODAY) }));
    expect(cfg.equityStart + cfg.bondStart + cfg.cashStart).toBe(500000);
    expect(potsPatch(after, {}, { today: TODAY }).patch).toEqual({});
    // a pot with no saved split takes the balanced preset, the planner's own fallback
    expect(splitTotal(100000, sharesOf({ equity: 0, bond: 0, cash: 0, div: 0 }))).toEqual({ equity: 50000, bond: 40000, div: 0, cash: 10000 });
    expect(sharesOf({ equity: 0, bond: 0, cash: 0, div: 0 })).toEqual({ equity: RISK_PRESETS.balanced.equity, bond: RISK_PRESETS.balanced.bond, cash: RISK_PRESETS.balanced.cash, div: 0 });
    // with a diversifiers sleeve, the sleeve keeps its share
    const withDiv = JSON.parse(JSON.stringify(plan)); withDiv.stressTool.settings.diversifierStart = 40000;
    const q = potsPatch(withDiv, { pension: '960,000' }, { today: TODAY });
    expect(q.patch).toEqual({ [S + 'equityMin']: 560000, [S + 'bondMin']: 240000, [S + 'cashTarget']: 80000, [S + 'diversifierStart']: 80000, heldNow: expect.objectContaining({ pension: { shares: 560000, bonds: 240000, cash: 80000, other: 80000 } }) });
  });
  it('the ISA, how it grows and is used, the ordinary account, earnings, bed-and-ISA, charges, the bands, the tax-free part and band fill: read back by the planner\'s own readers', () => {
    const typed = { isa: '70,000', isaGrowth: 'invested', isaUse: 'maximiseLongevity', taxable: '90,000', taxableMix: 'gilt', giaBand: 'basic', earnings: '0', bedAndIsa: 'no', charges: '0.35', pa: '12,000', brl: '45,000', hrl: '120,000', taxMode: 'frozen', taxFree: 'ufpls', ufplsYears: '10', ufplsThenIsa: 'yes', bandFill: 'yes' };
    const p = potsPatch(plan, typed, { today: TODAY });
    expect(p.ok).toBe(true);
    expect(p.patch).toEqual({
      [S + 'isaBalance']: 70000, [S + 'isaGrowth']: 'invested', [S + 'isaDrawdownStrategy']: 'maximiseLongevity',
      [S + 'taxableStart']: 90000, [S + 'taxableMix']: 'gilt', [S + 'giaTaxBand']: 'basic', [S + 'relevantEarnings']: 0, [S + 'bedAndIsa']: false,
      [S + 'chargesPct']: 0.35, [S + 'pa']: 12000, [S + 'brl']: 45000, [S + 'hrl']: 120000, [S + 'taxMode']: 'frozen',
      [S + 'accessMethod']: 'ufpls', [S + 'ufplsYears']: 10, [S + 'ufplsThenPcls']: true, [S + 'bandFillRecycle']: true,
      // (7.26.0) the ISA and the ordinary account typed on a plan that has stopped: what is held today too
      heldNow: expect.objectContaining({ from: 'typed', asOf: TODAY, isa: { shares: 70000, bonds: 0, cash: 0, other: 0 }, taxable: { shares: 0, bonds: 90000, cash: 0, other: 0 } })
    });
    const after = applyPatch(plan, p.patch);
    const ss = effectiveStressSettings(after, { now: noon(TODAY) });
    expect(chargesPctOf(ss)).toBe(0.35);
    expect(isaGrowthOf(ss)).toBe('invested');
    expect(bandsOf(ss)).toEqual({ pa: 12000, brl: 45000, hrl: 120000 });
    const cfg = createSimulationConfigFromSettings({}, ss);
    expect(cfg).toMatchObject({ pa: 12000, brl: 45000, hrl: 120000, taxMode: 'frozen', accessMethod: 'ufpls', ufplsYears: 10, ufplsThenPcls: true, bandFillRecycle: true, taxableStart: 90000, taxableMix: 'gilt', giaTaxBand: 'basic', bedAndIsa: false, relevantEarnings: 0, isaBalance: 70000, isaDrawdownStrategy: 'maximiseLongevity', chargesPct: 0.35, isaGrowth: 'invested' });
    expect(savedPots(after, { today: TODAY }).values).toMatchObject({ isa: 70000, isaGrowth: 'invested', isaUse: 'maximiseLongevity', taxable: 90000, taxableMix: 'gilt', giaBand: 'basic', earnings: 0, bedAndIsa: 'no', charges: 0.35, pa: 12000, brl: 45000, hrl: 120000, taxMode: 'frozen', taxFree: 'ufpls', ufplsYears: 10, ufplsThenIsa: 'yes', bandFill: 'yes' });
    expect(potsPatch(after, {}, { today: TODAY }).patch).toEqual({});
    // a charge typed off the grid lands on it, as the planner's own Save puts it (normaliseChargesPct)
    expect(potsPatch(plan, { charges: '0.47' }, { today: TODAY }).patch).toEqual({ [S + 'chargesPct']: normaliseChargesPct(0.47) });
    expect(potsPatch(plan, { charges: '0.47' }, { today: TODAY }).patch[S + 'chargesPct']).toBe(0.45);
    // the ISA held: bed-and-ISA is not asked and not written
    const held = potsPatch(plan, { isaUse: 'hold', bedAndIsa: 'no' }, { today: TODAY });
    expect(held.patch).toEqual({ [S + 'isaDrawdownStrategy']: 'hold' });
    expect(checkPots(plan, { isaUse: 'hold' }, { today: TODAY }).applies.bedAndIsa).toBe(false);
    // the tax-free part kept separate: the years and the tick are left as stored
    const kept = potsPatch(after, { taxFree: 'drawdown' }, { today: TODAY });
    expect(kept.patch).toEqual({ [S + 'accessMethod']: 'drawdown' });
  });
  it('a key the plan lacks is written only on a value that differs from what the engines read for the absent key (01: no ordinary account, no tax-free choice, no charges box in the stored plan)', () => {
    const fresh = entryOf(FRESH).plan;
    expect(fresh.stressTool.settings.taxableStart).toBeUndefined();
    expect(fresh.stressTool.settings.accessMethod).toBeUndefined();
    expect(fresh.stressTool.settings.bedAndIsa).toBeUndefined();
    // (step F2, lead4.md D6) nothing chosen reads as the one default rule: a quarter of each payment tax-free
    const same = potsPatch(fresh, { taxable: '0', bedAndIsa: 'yes', taxFree: 'ufpls', bandFill: 'no', earnings: '0' }, { today: TODAY });
    expect(same.patch).toEqual({});
    const chosen = potsPatch(fresh, { bedAndIsa: 'no', taxFree: 'drawdown', earnings: '20,000' }, { today: TODAY });
    expect(chosen.patch).toEqual({ [S + 'bedAndIsa']: false, [S + 'accessMethod']: 'drawdown', [S + 'relevantEarnings']: 20000 });
    expect(chosen.previous).toEqual({ [S + 'bedAndIsa']: undefined, [S + 'accessMethod']: undefined, [S + 'relevantEarnings']: undefined });
    // (step F2, D2) the rule's value is an assumption, said as one ("We assumed …"): the tax-free boxes are not "from your plan,
    // saved"; once chosen, they are
    const shownOf = (plan) => potsOf([{ plan }], plan.id, { today: TODAY }).fields.filter((f) => ['taxFree', 'ufplsYears', 'ufplsThenIsa'].includes(f.path));
    expect(shownOf(fresh).map((f) => [f.path, f.assumed])).toEqual([['taxFree', true], ['ufplsYears', true], ['ufplsThenIsa', true]]);
    expect(potsOf([{ plan: fresh }], fresh.id, { today: TODAY }).fields.filter((f) => f.assumed).map((f) => f.path)).toEqual(['taxFree', 'ufplsYears', 'ufplsThenIsa']);
    const madeChoice = applyPatch(fresh, potsPatch(fresh, { taxFree: 'drawdown' }, { today: TODAY }).patch);
    expect(shownOf(madeChoice).map((f) => f.assumed)).toEqual([false, false, false]);
    // the migration gave the unlocked plan its charge and its ISA choice: the box shows them, and the same value writes nothing
    expect(fresh.stressTool.settings.chargesPct).toBe(0.5);
    expect(fresh.stressTool.settings.isaGrowth).toBe('cash');
    expect(potsPatch(fresh, { charges: '0.5', isaGrowth: 'cash' }, { today: TODAY }).patch).toEqual({});
    // Undo of a key that was absent puts it back as absent
    const after = applyPatch(fresh, chosen.patch);
    expect(text(applyPatch(after, chosen.previous))).toBe(text(fresh));
  });
  it('the pots at the stop are never typed or written here (step F1, lead4.md D4): a stored figure is not read, and none is written', () => {
    const saver = entryOf(SAVER).plan;
    expect(potsPatch(saver, { stopSipp: '300,000' }, { today: TODAY }).patch).toEqual({});
    const stored = { ...saver, stressTool: { ...saver.stressTool, settings: { ...saver.stressTool.settings, potAtRetirement: { sipp: 300000, isa: null, source: 'override' } } } };
    expect(potsOf([{ plan: stored }], stored.id, { today: TODAY }).derived).toEqual(potsOf([{ plan: saver }], saver.id, { today: TODAY }).derived);
    // a plan made from an answer: the answer's own figures are not said as the pot at the stop either
    const seeded = JSON.parse(JSON.stringify(saver));
    seeded.fromAnswer = { savedOn: '2026-09-20T10:00:00.000Z', answer: { lasted: 9 }, who: 'you', people: [{ who: 'you', ageToday: 58, ageAtStop: 62, years: 32, stop: { kind: 'later', yearsFromNow: 4 }, pension: { today: 221000, atStop: { careful: 260000, middling: 300000 } }, savings: { today: 9000, atStop: { careful: 11000, middling: 14000 } } }] };
    expect(potsOf([{ plan: seeded }], seeded.id, { today: TODAY }).derived.map((d) => d.id)).not.toContain('stop.answer');
  });
  it('a saver\'s pension typed here is the pension today everywhere: the saved pot and this month\'s record, as the full view writes it', () => {
    const saver = entryOf(SAVER).plan;
    const p = potsPatch(saver, { pension: '333,000' }, { today: TODAY });
    expect(p.ok).toBe(true);
    const after = applyPatch(saver, p.patch);
    expect(pensionToday(after, { now: noon(TODAY) }).value).toBe(333000);
  });
  it('a locked plan: no patch, whatever is typed', () => {
    expect(potsPatch(entryOf(C['20-locked-start-after-stop']).plan, { pension: '1' }, { today: TODAY })).toEqual({ ok: false, errors: { plan: 'locked' }, patch: {}, previous: {} });
  });
  it('the problems, in their ids', () => {
    const errs = (typed) => checkPots(plan, typed, { today: TODAY }).errors;
    expect(errs({ pension: '' })).toEqual({ pension: 'required' });
    expect(errs({ pension: 'abc' })).toEqual({ pension: 'notANumber' });
    expect(errs({ pension: '50,000,001' })).toEqual({ pension: 'tooHigh' });
    expect(errs({ isa: '' })).toEqual({});
    expect(errs({ isa: '-1' })).toEqual({ isa: 'notANumber' });
    expect(errs({ isaGrowth: 'gold' })).toEqual({ isaGrowth: 'notAnOption' });
    expect(errs({ isaGrowth: '' })).toEqual({ isaGrowth: 'required' });
    expect(errs({ isaUse: 'x' })).toEqual({ isaUse: 'notAnOption' });
    expect(errs({ taxableMix: 'x' })).toEqual({ taxableMix: 'notAnOption' });
    expect(errs({ taxable: '0', taxableMix: 'x' })).toEqual({});
    expect(errs({ charges: '' })).toEqual({ charges: 'required' });
    expect(errs({ charges: '3.5' })).toEqual({ charges: 'range' });
    expect(errs({ charges: 'x' })).toEqual({ charges: 'notANumber' });
    expect(errs({ pa: '' })).toEqual({ pa: 'required' });
    expect(errs({ brl: '12,000' })).toEqual({ brl: 'belowAllowance' });
    expect(errs({ hrl: '50,000' })).toEqual({ hrl: 'belowBasic' });
    expect(errs({ taxMode: 'x' })).toEqual({ taxMode: 'notAnOption' });
    expect(errs({ taxFree: 'ufpls', ufplsYears: '0' })).toEqual({ ufplsYears: 'tooLow' });
    expect(errs({ taxFree: 'ufpls', ufplsYears: '61' })).toEqual({ ufplsYears: 'tooHigh' });
    expect(errs({ taxFree: 'ufpls', ufplsYears: '' })).toEqual({});
    expect(errs({ taxFree: 'drawdown', ufplsYears: 'x' })).toEqual({});
    expect(errs({ bandFill: 'maybe' })).toEqual({ bandFill: 'notAnOption' });
    for (const [k, e] of Object.entries(errs({ pension: '', isaGrowth: '', charges: '3.5', brl: '12,000', hrl: '1', taxFree: 'ufpls', ufplsYears: '61' }))) expect(POTS.errors[k][e], k).toBeTypeOf('string');
    expect(potsPatch(plan, { pension: '' }, { today: TODAY }).patch).toEqual({});
  });
});

describe('T1 — the planner\'s own lists and rules, matched', () => {
  it('the bought strategies are the planner\'s; the choices are the planner\'s own values', () => {
    expect([...BOUGHT].sort()).toEqual([...BOUGHT_STRATEGIES].sort());
    expect(ISA_USES).toEqual([ISA_STRATEGIES.TAX_EFFICIENT, ISA_STRATEGIES.LONGEVITY, ISA_STRATEGIES.HOLD]);
    expect(ISA_GROWTHS).toEqual(['cash', 'invested']);
    expect(TAXABLE_MIXES).toEqual(['equity', 'gilt', 'bond', 'balanced', 'cash']);
    expect(GIA_BANDS).toEqual(['basic', 'higher']);
    expect(TAX_MODES).toEqual(['inflates', 'frozen']);
    expect(TAX_FREES).toEqual(['drawdown', 'ufpls']);
    expect(notUsedBy('pots-and-valves')).toEqual([]);
    expect(notUsedBy('buckets-in-order')).toEqual([]);
    for (const id of BOUGHT) expect(notUsedBy(id).length).toBeGreaterThan(0);
  });
  it('a total split in the saved shares adds back to the total, whatever the shares', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 5000000 }), fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 0, max: 1000 }), (total, e, b, c, d) => {
      const p = splitTotal(total, sharesOf({ equity: e, bond: b, cash: c, div: d }));
      expect(p.equity + p.bond + p.cash + p.div).toBe(total);
      expect(p.equity).toBeGreaterThanOrEqual(0); expect(p.bond).toBeGreaterThanOrEqual(0); expect(p.div).toBeGreaterThanOrEqual(0);
    }));
  });
});

/** Random typed boxes that pass the checks for a plan, as a person would type them. */
function validTyped(plan) {
  const s = savedPots(plan, { today: TODAY });
  const money = (max) => fc.integer({ min: 0, max }).map(String);
  const maybe = (arb) => fc.oneof(fc.constant(undefined), arb);
  return fc.record({
    pension: maybe(money(2000000)),
    stopSipp: s.later ? maybe(fc.oneof(fc.constant(''), fc.integer({ min: 1, max: 2000000 }).map(String))) : fc.constant(undefined),
    stopIsa: s.later ? maybe(fc.oneof(fc.constant(''), fc.integer({ min: 1, max: 500000 }).map(String))) : fc.constant(undefined),
    isa: maybe(money(500000)),
    isaGrowth: s.isaFunds ? fc.constant(undefined) : maybe(fc.constantFrom(...ISA_GROWTHS)),
    isaUse: maybe(fc.constantFrom(...ISA_USES)),
    taxable: maybe(money(300000)),
    taxableMix: maybe(fc.constantFrom(...TAXABLE_MIXES)),
    giaBand: maybe(fc.constantFrom(...GIA_BANDS)),
    earnings: maybe(money(100000)),
    bedAndIsa: maybe(fc.constantFrom('yes', 'no')),
    charges: maybe(fc.integer({ min: 0, max: 60 }).map((k) => (k * 0.05).toFixed(2))),
    pa: maybe(fc.integer({ min: 1, max: 20000 }).map(String)),
    brl: maybe(fc.integer({ min: 20001, max: 80000 }).map(String)),
    hrl: maybe(fc.integer({ min: 80001, max: 200000 }).map(String)),
    taxMode: maybe(fc.constantFrom(...TAX_MODES)),
    taxFree: maybe(fc.constantFrom(...TAX_FREES)),
    ufplsYears: maybe(fc.oneof(fc.constant(''), fc.integer({ min: 1, max: 60 }).map(String))),
    ufplsThenIsa: maybe(fc.constantFrom('yes', 'no')),
    bandFill: maybe(fc.constantFrom('yes', 'no'))
  }).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)));
}

describe('T1 — properties: read∘write∘read is identity; only declared keys change; Undo puts the plan back exactly; the planner reads what the screen showed', () => {
  it('for random editable plans and random boxes', () => {
    fc.assert(fc.property(fc.constantFrom(...EDITABLE).chain((raw) => { const plan = entryOf(raw).plan; return validTyped(plan).map((typed) => ({ plan, typed })); }), ({ plan, typed }) => {
      const c = checkPots(plan, typed, { today: TODAY });
      expect(c.errors).toEqual({});
      const p = potsPatch(plan, typed, { today: TODAY });
      expect(p.ok).toBe(true);
      for (const k of Object.keys(p.patch)) { expect([...POTS_WRITES, ...POTS_HELD_WRITES]).toContain(k); expect(ABOUT_WRITES).not.toContain(k); expect(INCOME_WRITES).not.toContain(k); expect(SPEND_WRITES).not.toContain(k); }
      expect(Object.keys(p.previous).sort()).toEqual(Object.keys(p.patch).sort());
      const after = applyPatch(plan, p.patch);
      expect(text(noEmptyHolder(strip(after)))).toBe(text(noEmptyHolder(strip(plan))));
      // read again: every box holds what was typed (the saved value where nothing was typed)
      const read = savedPots(after, { today: TODAY });
      const bx = boxesOf(after, { today: TODAY });
      for (const [path, t] of Object.entries(typed)) {
        if (!c.applies[path]) continue;
        const f = POTS_FIELDS.find((x) => x.path === path);
        if (f.type === 'money') expect(bx[path] === undefined ? null : +bx[path], path).toBe(t === '' ? (f.default != null ? f.default : null) : +t);
        else if (f.type === 'count') expect(bx[path] === undefined ? null : +bx[path], path).toBe(t === '' ? null : +t);
        else if (f.type === 'percent') expect(+bx[path], path).toBe(normaliseChargesPct(+t));
        else expect(bx[path], path).toBe(t);
      }
      // the planner's own readers see the same
      const ss = effectiveStressSettings(after, { now: noon(TODAY) });
      // the pension box as both views fill it (src/reading/money.js pensionBoxOf): a saver's runs grow the pension today
      const box = pensionBoxOf(after, { now: noon(TODAY), settings: ss });
      if (read.pensionNotSet) expect(ss.potsNotSet).toBe(true);
      else if (box.today) expect(Math.round(pensionToday(after, { now: noon(TODAY), settings: ss }).value)).toBe(read.values.pension);
      else expect(sippTodayOf(ss)).toBe(read.values.pension);
      expect(chargesPctOf(ss)).toBe(read.values.charges);
      expect(isaGrowthOf(ss)).toBe(read.values.isaGrowth);
      expect(bandsOf(ss)).toEqual({ pa: read.values.pa, brl: read.values.brl, hrl: read.values.hrl });
      const cfg = createSimulationConfigFromSettings({}, ss);
      expect(cfg.taxMode).toBe(read.values.taxMode);
      // A phased (UFPLS) start counts its years from year 0: on a plan whose pots belong to a year at or past the phase's
      // end, the planner runs it as drawdown from there (PlanFromToday.planAsSeenFromToday). The box keeps what was typed.
      const lived = runPositionOf(ss, deriveTiming(ss, noon(TODAY))).elapsedYears;
      const phaseOver = read.values.taxFree === 'ufpls' && +read.values.ufplsYears > 0 && +read.values.ufplsYears <= lived;
      expect(cfg.accessMethod).toBe(phaseOver ? 'drawdown' : read.values.taxFree);
      expect(cfg.bandFillRecycle).toBe(read.values.bandFill === 'yes');
      expect(cfg.bedAndIsa).toBe(read.values.bedAndIsa === 'yes');
      expect(cfg.taxableStart).toBe(read.values.taxable);
      expect(cfg.relevantEarnings).toBe(read.values.earnings);
      expect(cfg.isaDrawdownStrategy || 'minimiseEarlyTax').toBe(read.values.isaUse);
      // writing the read boxes again changes nothing; Undo: the previous values back, byte for byte
      expect(potsPatch(after, {}, { today: TODAY }).patch).toEqual({});
      expect(potsPatch(after, boxesOf(after, { today: TODAY }), { today: TODAY }).patch).toEqual({});
      expect(text(noEmptyHolder(applyPatch(after, p.previous)))).toBe(text(plan));
    }), { numRuns: 120 });
  });
});

describe('T1 — the stale-answer rule gains the pots when the record carries them', () => {
  const base = entryOf(SAVER).plan;
  const ss = base.stressTool.settings;
  const withAnswer = (extra = {}) => ({ ...JSON.parse(JSON.stringify(base)), lastModified: '2026-09-20T10:00:00.000Z', fromAnswer: { savedOn: '2026-09-20T10:00:00.000Z', answer: { lasted: 9 }, who: 'you', people: [{ who: 'you', ageToday: ss.currentAge, ageAtStop: ss.retireAge, years: ss.duration, stop: { kind: 'later', yearsFromNow: 4 }, ...extra }] } });
  const now = (p) => effectiveStressSettings(p, { now: noon(TODAY) });
  it('a record without pots is judged on the other facts; with them, a changed pension or ISA makes the answer older than its inputs; a £0 pension today seeded as the middling pot at the stop matches as the seed wrote it', () => {
    expect(answerAge(withAnswer(), now(withAnswer()))).toBe(null);
    const matching = withAnswer({ pension: { today: 221000, atStop: { careful: 250000, middling: 278542 } }, savings: { today: 9000, atStop: { careful: 9000, middling: 9955 } } });
    expect(answerAge(matching, now(matching))).toBe(null);
    const pot = applyPatch({ ...matching, lastModified: '2026-10-02T09:00:00.000Z' }, potsPatch(matching, { pension: '250,000' }, { today: TODAY }).patch);
    expect(answerAge(pot, now(pot))).toMatchObject({ diffs: ['pension'], changedOn: '2 October 2026' });
    // retaken in 7.10.0 (spec-7100 §5): no longer a to-do; the plan page still says the answer is older than its inputs
    expect(planPage([{ plan: pot }], pot.id, 'plan', { today: TODAY }).due.map((d) => d.pid)).not.toContain('P.recheck');
    expect(planPage([{ plan: pot }], pot.id, 'plan', { today: TODAY }).answerStale).toMatchObject({ diffs: ['pension'] });
    const isa = applyPatch({ ...matching, lastModified: '2026-10-02T09:00:00.000Z' }, potsPatch(matching, { isa: '10,000' }, { today: TODAY }).patch);
    expect(answerAge(isa, now(isa))).toMatchObject({ diffs: ['isa'] });
    // PlanSeed writes the middling pot at the stop as today's pots when today's was £0 on a plan stopping later
    const seededZero = withAnswer({ pension: { today: 0, atStop: { careful: 200000, middling: 221000 } }, savings: { today: 9000, atStop: { careful: 9000, middling: 9955 } } });
    expect(answerAge(seededZero, now(seededZero))).toBe(null);
  });
});

describe('T1 — the sub-step, the address and the plan page\'s section', () => {
  it('"pots" sits under "plan" beside the other three; the address parses and formats; the screen is plan.pots', () => {
    expect(SUB_STEPS.plan).toEqual(['about', 'income', 'spend', 'pots', 'lasts', 'way', 'mix']);
    expect(ALL_SUB_STEPS).toEqual(['about', 'income', 'spend', 'pots', 'lasts', 'way', 'mix']);
    expect(PLAN_SUB_STEPS).toEqual(['about', 'income', 'spend', 'pots', 'lasts', 'way', 'mix', 'household', 'hold', 'move', 'budget', 'saving', 'checkin', 'review']);   // 7.10.0: "Your review", one page in every phase
    // (before:) a saver's check-in too (release step R3); the household, hold and move rail steps draw their own screens (road-to-7.md steps 9, 10); the budget and "What you pay in" too (step 11b)
    const r = parse('#/plan/AboutPlan01/pots');
    expect(r).toEqual({ screen: 'plan', q: null, step: 'pots', planId: 'AboutPlan01', focus: null });
    expect(format(r)).toBe('#/plan/AboutPlan01/pots');
    expect(screenName(r)).toBe('plan.pots');
  });
  it('every corpus plan: the plan step\'s "Pots" section links to the step', () => {
    const entries = entriesAt(TODAY);
    for (const e of entries) {
      const pg = planPage(entries, e.plan.id, 'plan', { today: TODAY });
      const plan = pg.steps.find((s) => s.id === 'plan');
      expect(plan.sections.map((s) => s.id)).toEqual(['about', 'pays', 'pots', 'income', 'way', 'mix']);
      const pots = plan.sections.find((s) => s.id === 'pots');
      expect(pots.href).toBe('#/plan/' + e.plan.id + '/pots');
      expect(pots.sub).toBe('pots');
      expect(pots.lines.length).toBeGreaterThan(0);
      for (const l of pots.lines) expect(PLAN.lines[l.id], l.id).toBeTypeOf('string');
    }
  });
  it('the fields and their words line up; the draft paths; the declared writes are the planner\'s Stress keys and nothing of the Decision settings', () => {
    for (const f of POTS_FIELDS) { expect(POTS.fields[f.path].label, f.path).toBeTypeOf('string'); expect(POTS.errors[f.path], f.path).toBeTruthy(); }
    for (const p of POTS_FIELDS.map((f) => f.path)) expect(isPotsPath(p), p).toBe(true);
    for (const p of ['pots', 'pension.x', 'equityMin', 'chargesPct', 'first.amount', 'steps.ids']) expect(isPotsPath(p), p).toBe(false);
    expect(isPlanEditPath('charges')).toBe(true);
    expect(isPlanEditPath('first.amount')).toBe(true);
    // the planner's Stress keys, and (step F1) a saver's pension today, written as "What you pay in" writes it
    for (const p of POTS_WRITES) expect(p).toMatch(/^stressTool\.settings\.[a-zA-Z]+$|^accumulationTool\.(settings|history)$/);
    expect(ALL_WRITES).toEqual([...new Set([...ABOUT_WRITES, ...INCOME_WRITES, ...SPEND_WRITES, ...POTS_WRITES, ...LASTS_WRITES, ...LOCK_WRITES, ...UNLOCK_WRITES, ...DOCUMENT_WRITES, ...WAY_WRITES, ...MIX_WRITES, ...HOUSEHOLD_WRITES, 'holdings', 'heldNow', 'transition', 'planAmendments', 'budgetTool.settings', 'accumulationTool.settings', 'accumulationTool.history', 'accumulationTool.checkIns', 'accumulationTool.checkInEvery', 'accumulationTool.path', 'accumulationTool.pathArchive', 'decisionTool.history', 'decisionTool.taxYears', 'journey', ...PLANS_WRITES, ...LATER_DRAFT_WRITES, ...CLOSE_WRITES, 'phases', 'tasks', 'decisionTool.recordMonths', 'lastModified'])]);   // the record and the tick-offs, each one field (road-to-7.md step 10); the plan menu's name and main flag (step 11); the whole budget, the Accumulation settings and the pot record list (step 11b)
    expect(new Set(ALL_WRITES).size).toBe(ALL_WRITES.length);
  });
  it('a plan not in the list, and the partner link both ways', () => {
    expect(potsOf(entriesAt(TODAY), 'NoSuchPlan', { today: TODAY }).found).toBe(false);
    const { ladder, saver } = household();
    const entries = [entryOf(ladder), entryOf(saver)];
    expect(potsOf(entries, saver.id, { today: TODAY }).partners).toEqual([{ id: 'HouseLadder01', name: 'Ladder plan' }]);
    expect(potsOf(entries, ladder.id, { today: TODAY }).partners).toEqual([{ id: 'HouseSaver02', name: 'Saving plan' }]);
  });
});

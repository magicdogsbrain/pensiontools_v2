/**
 * L1 (research/v7/editing-in-v7.md 10.6): the pure reader and writer of "Does it last?", and the words of a result.
 *  - lastsOf on the 12 corpus plans × 3 dates; a plan as saved writes nothing; the dials are what the planner's own
 *    config builder reads; the lumpy plan's facts, a bought strategy's "not used", a locked plan's document figure;
 *  - read∘write∘read is identity over random editable plans and random typed boxes (fast-check): only LASTS_WRITES paths,
 *    every other byte unchanged, Undo byte for byte, a second write empty, the read-back equal to what was typed, and the
 *    written plan read by createSimulationConfigFromSettings shows what the screen showed;
 *  - absent keys stay absent when untouched, and gain a key only on a value the engine would read differently;
 *  - verdictOf and verdictWord over a made-up result: the words are OneAnswer's, yes/close/no at the bar, every row id
 *    and history row id has words; the run key moves with the stamp, the settings and the lock, and with nothing else;
 *  - the problems in their ids; a locked plan writes nothing; the sub-step, the address, the plan page's links.
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { lastsOf, lastsPatch, applyPatch, boxesOf, savedLasts, checkLasts, runKeyOf, verdictOf, verdictWord, startRow, notUsedBy, cutPctOf, multOf, FAMILY, CONTRACT, extrasView } from '../../../src/answers/plan/lasts.js';
import { LASTS_FIELDS, LASTS_WRITES, ALL_WRITES, ABOUT_WRITES, INCOME_WRITES, SPEND_WRITES, POTS_WRITES, isLastsPath, isPlanEditPath, LOCK_WRITES, UNLOCK_WRITES, DOCUMENT_WRITES, WAY_WRITES, MIX_WRITES, HOUSEHOLD_WRITES, PLANS_WRITES, CLOSE_WRITES, LATER_DRAFT_WRITES } from '../../../src/answers/plan/schema.js';
import { SUB_STEPS, ALL_SUB_STEPS } from '../../../src/answers/plan/steps.js';
import { planPage } from '../../../src/answers/plan/read.js';
import { parse, format, screenName, PLAN_SUB_STEPS } from '../../../src/v7/router/routes.js';
import { effectiveStressSettings, laterDraftReading } from '../../../src/services/PlanReading.js';
import { createSimulationConfigFromSettings } from '../../../src/storage/StressRepository.js';
import { simulationConfigFromSettings } from '../../../src/services/SimulationConfig.js';
import { oneAnswer, futuresOutOfTen } from '../../../src/services/OneAnswer.js';
import { ON_COURSE_SHARE } from '../../../src/services/OnCourse.js';
import { BOUGHT_STRATEGIES } from '../../../src/ui/strategySettingsUse.js';
import { STRATEGY_NAMES } from '../../../src/strategies/stressTest.js';
import { LASTS } from '../../../src/v7/copy/lasts.js';
import { PLAN } from '../../../src/v7/copy/plan.js';
import { corpus, entriesAt, entryOf, household, DATES, TODAY, noon } from './_plans.js';

const C = corpus();
const strip = (plan) => { const out = JSON.parse(JSON.stringify(plan)); for (const p of ALL_WRITES) { const parts = p.split('.'); let o = out; for (let i = 0; i < parts.length - 1 && o; i++) o = o[parts[i]]; if (o) delete o[parts[parts.length - 1]]; } return out; };
const isLocked = (p) => !!(p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
// a draft saved with a later start (7.4.0) is written with its reading by every save (moveStart.withLaterDraft, tested in
// tests/laterStart.test.js): the pure step writer alone is not its whole save, so it is left out here
const EDITABLE = Object.values(C).filter((p) => !isLocked(p) && !laterDraftReading(entryOf(p).plan, { now: noon(TODAY) }));
const LUMPY = C['12-lumpy-db-gia'];
const ROTATION = C['07-pre-6.13-flat-params'];
const LADDER = C['20-locked-start-after-stop'];
const FRESH = C['01-fresh-default'];
const S = 'stressTool.settings.';
const KEYS = ['disableProtection', 'consecutiveLimit', 'protectionMult', 'protectionEscalateMonths', 'recoveryBuffer', 'hodlEnabled', 'hodlValue'];

/** A Pots & Valves result as stressTestStrategy returns it (the parts the words read), as tests/oneAnswer.test.js has it. */
const R = {
  strategyId: 'pots-and-valves', name: 'Pots & Valves', affordable: true,
  ruin: { hist: 0, mc: 4.1 }, n: { hist: 657, mc: 1000 }, coverage: 99.6,
  worst12: { min: 31000, median: 40000 }, terminal: { p10: 135978, p50: 1806699, p90: 4200000, histMedian: 1500000 },
  cones: { wealth: { p10: [1], p50: [1], p90: [1] }, income: { p10: [1], p50: [1], p90: [1] } },
  cuts: { futures: 1000, cutN: 190, cutPct: 19, ranOutN: 41, typicalCutPerYear: 4000, typicalCutYears: 3, typicalCutTotal: 12000, worstCutTotal: 31000 },
  guaranteedToAge: 'State Pension only (from age 67)'
};
const P = { durationYears: 39, startAge: 56, targetAnnual: 40000 };
const fakeResult = (strategyId = 'pots-and-valves', more = {}) => ({
  strategyId, ran: { family: FAMILY.includes(strategyId), cutsOn: FAMILY.includes(strategyId), cutPct: 20, months: 3 }, market: FAMILY.includes(strategyId) ? null : { gilts: { source: 'assumption', asOf: '2026-12-10', yield: 0.02 }, equity: null },
  a: oneAnswer({ ...R, strategyId, cuts: FAMILY.includes(strategyId) ? R.cuts : null }, P), reason: null,
  history: {
    worst: [{ year: 1929, month: 9, s: 704, failed: true, failAge: 84, terminal: 0, worst12: 31000, unfair: true }, { year: 1966, month: 1, s: 1140, failed: false, terminal: 20000, worst12: 33000, cutYears: 4, cutReal: 16000, unfair: true }],
    named: [{ year: 1929, label: 'the Great Depression', kind: 'pnv', available: true, failed: false, terminal: 240000, worst12: 31000, cutYears: 4, cutReal: 16000 }, { year: 2008, label: 'the 2008 crisis', kind: 'pnv', tooShort: true, lastStart: 1986, available: false }]
  },
  // the year-by-year tables and the named stresses (road-to-7.md step 11b), in lastsRun.js extrasOf's shape
  extras: {
    prices: 0.025, startAge: 56, duration: 39,
    schedule: strategyId === 'pots-and-valves' ? [{ year: 0, age: 56, pension: 30000, state: 0, tax: 3486, net: 26514, isa: 8000, spendable: 34514, isaLeft: 120000 }] : null,
    glidepath: strategyId === 'pots-and-valves' ? { tent: false, diversifiers: false, reserve: false, rows: [{ year: 0, age: 56, shares: 300000, bonds: 200000, cash: 80000, diversifiers: 0, reserve: 0, sharesPct: 52, isa: 120000, total: 580000 }] } : null,
    own: strategyId === 'pots-and-valves' ? null : [{ year: 1, age: 56, incomeMid: 40000, incomeBad: 36000, leftMid: 900000 }],
    scenarios: [{ year: 1929, label: 'Great Depression', key: 'GREAT_DEPRESSION', kind: FAMILY.includes(strategyId) ? 'pnv' : 'none', available: FAMILY.includes(strategyId), failed: false, terminal: 240000, worst12: 31000, cutYears: 4, cutReal: 16000, decade: { first: -0.64, decade: -0.39, prices: -0.21 } }],
    synthetic: { name: 'Synthetic Worst', decade: { first: -0.27, decade: -0.49, prices: 0.75 }, hardest: { year: 1929, month: 9 } }
  },
  stored: null, basis: { today: TODAY, engine: 'one-test' }, ...more
});

describe('L1 — the reading, on every corpus plan at three dates', () => {
  for (const today of DATES) {
    it(`at ${today}: found, every field and derived line has words, a plan as saved writes nothing, the dials are what the planner's config reads, the run key is set`, () => {
      const entries = entriesAt(today);
      for (const e of entries) {
        const a = lastsOf(entries, e.plan.id, { today });
        expect(a.found).toBe(true);
        expect(a.fields.map((f) => f.path)).toEqual(LASTS_FIELDS.map((f) => f.path));
        for (const f of a.fields) { expect(LASTS.fields[f.path], f.path).toBeTruthy(); if (f.type === 'choice') for (const o of f.options) expect(LASTS.fields[f.path].options[o], `${f.path}.${o}`).toBeTypeOf('string'); }
        for (const d of a.derived) { expect(LASTS.derived[d.id], d.id).toBeTypeOf('string'); for (const v of Object.values(d.slots)) expect(v, d.id).not.toBeUndefined(); }
        expect(a.errors, e.plan.id).toEqual({});
        expect(a.patch, e.plan.id).toEqual({});
        expect(a.locked).toBe(isLocked(e.plan));
        expect(a.editable).toBe(!a.locked);
        expect(a.savedLine).toMatchObject({ id: expect.stringMatching(/^lasts(Off)?$/) });
        // (7.12.0) a plan with no figures of its own (01, the fresh default) is not run: it says what to add
        expect(a.runKey).toBe(a.noFigures ? null : runKeyOf(e.plan));
        expect(a.noFigures).toBe(e.plan.id === C['01-fresh-default'].id);
        expect(a.notUsed).toEqual(notUsedBy(a.strategyId));
        expect(a.family).toBe(FAMILY.includes(a.strategyId));
        // the dials are the planner's own reading: what createSimulationConfigFromSettings hands the engine
        const ss = effectiveStressSettings(e.plan, { now: noon(today) });
        const cfg = createSimulationConfigFromSettings({}, ss);
        const s = savedLasts(e.plan, { today });
        expect(s.values.cutsOn).toBe(cfg.disableProtection ? 'no' : 'yes');
        expect(s.values.cutAfterMonths).toBe(cfg.consecutiveLimit ?? 3);
        expect(s.values.cutPct).toBe(cutPctOf(cfg.protectionMult));
        expect(s.values.deeperAfterMonths).toBe(cfg.protectionEscalateMonths);
        expect(s.values.buffer).toBe(cfg.recoveryBuffer);
        expect(s.values.reserveOn).toBe(cfg.hodlEnabled ? 'yes' : 'no');
        // the end age the band says: the plan's start age and its length, the "About" step's own rule
        expect(s.endAge).toBe((s.timing.shapeAgeNow || 57) + (ss.duration || 35));   // 7.9.0: to that birthday
        // a locked plan carries its document's figure, read not run
        if (a.locked && e.plan.planDocument && e.plan.planDocument.strategy && e.plan.planDocument.strategy.r) {
          expect(a.document).not.toBe(null);
          expect(a.document.a.chancePct).toBe(oneAnswer(e.plan.planDocument.strategy.r, e.plan.planDocument.strategy.p).chancePct);
        }
      }
    });
  }
  it('the lumpy plan (12): cuts on, 3 months, 20%, half for 12 months, a £15,000 buffer, no reserve; the derived lines', () => {
    const s = savedLasts(entryOf(LUMPY).plan, { today: TODAY });
    expect(s.values).toEqual({ cutsOn: 'yes', cutAfterMonths: 3, cutPct: 20, deeperAfterMonths: 12, buffer: 15000, reserveOn: 'no', reserveAmount: 25000 });
    expect(boxesOf(entryOf(LUMPY).plan, { today: TODAY })).toEqual({ cutsOn: 'yes', cutAfterMonths: '3', cutPct: '20', deeperAfterMonths: '12', buffer: '15000', reserveOn: 'no', reserveAmount: '25000' });
    const v = lastsOf(entriesAt(TODAY), LUMPY.id, { today: TODAY });
    expect(v.derived.map((d) => d.id)).toEqual(['cuts.staged', 'reserve.off']);
    expect(v.derived[0].slots).toEqual({ months: '3', half: '10', first: '12', full: '20', buffer: '£15,000' });
    expect(v.fields.find((f) => f.path === 'reserveAmount').applies).toBe(false);
    expect(v.fields.find((f) => f.path === 'cutPct').applies).toBe(true);
    expect(v.notUsed).toEqual([]);
    expect(v.savedLine).toEqual({ id: 'lasts', slots: { pct: '20', months: '3', reserve: 'no reserve' } });
    expect(v.document).toBe(null);
  });
  it('a bought strategy (07, a gilt rotation): every dial says "not used", the derived line says why; a locked ladder (03): the document\'s figure, no write', () => {
    const r = lastsOf(entriesAt(TODAY), ROTATION.id, { today: TODAY });
    expect(r.bought).toBe(true);
    expect(r.notUsed).toEqual(LASTS_FIELDS.map((f) => f.path));
    expect(r.derived.map((d) => d.id)).toContain('notUsed.bought');
    const l = lastsOf(entriesAt(TODAY), LADDER.id, { today: TODAY });
    expect(l.locked).toBe(true);
    expect(l.editable).toBe(false);
    expect(l.document).toMatchObject({ lockedOn: '1 July 2026', ladder: true, ran: { family: false, cutsOn: false } });
    expect(l.document.a.chancePct).toBe(100);
    expect(lastsPatch(entryOf(LADDER).plan, { cutPct: '30' }, { today: TODAY })).toEqual({ ok: false, errors: { plan: 'locked' }, patch: {}, previous: {} });
    expect(notUsedBy('pots-and-valves')).toEqual([]);
    expect(notUsedBy('buckets-in-order')).toEqual([]);
    for (const id of BOUGHT_STRATEGIES) expect(notUsedBy(id)).toEqual(LASTS_FIELDS.map((f) => f.path));
    expect([...FAMILY, ...BOUGHT_STRATEGIES].sort()).toEqual(Object.keys(STRATEGY_NAMES).sort());
    for (const id of CONTRACT) expect(BOUGHT_STRATEGIES).toContain(id);
  });
  it('a plan shown as saved is not run: no run key, read-only', () => {
    const entries = entriesAt(TODAY).map((e) => (e.plan.id === LUMPY.id ? { ...e, newer: true } : e));
    const v = lastsOf(entries, LUMPY.id, { today: TODAY });
    expect(v.readonly).toBe(true);
    expect(v.editable).toBe(false);
    expect(v.runKey).toBe(null);
  });
});

/** Random typed boxes a plan would accept. */
function validTyped() {
  const maybe = (arb) => fc.oneof(fc.constant(undefined), arb);
  return fc.record({
    cutsOn: maybe(fc.constantFrom('yes', 'no')),
    cutAfterMonths: maybe(fc.integer({ min: 1, max: 24 }).map(String)),
    cutPct: maybe(fc.integer({ min: 0, max: 95 }).map(String)),
    deeperAfterMonths: maybe(fc.integer({ min: 0, max: 60 }).map(String)),
    buffer: maybe(fc.integer({ min: 0, max: 1000000 }).map(String)),
    reserveOn: maybe(fc.constantFrom('yes', 'no')),
    reserveAmount: maybe(fc.integer({ min: 1, max: 5000000 }).map(String))
  }).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)));
}

describe('L1 — properties: read∘write∘read is identity; only declared keys change; Undo puts the plan back exactly; the planner reads what the screen showed', () => {
  it('for random editable plans and random boxes', () => {
    fc.assert(fc.property(fc.constantFrom(...EDITABLE).chain((raw) => { const plan = entryOf(raw).plan; return validTyped().map((typed) => ({ plan, typed })); }), ({ plan, typed }) => {
      const c = checkLasts(plan, typed, { today: TODAY });
      expect(c.errors).toEqual({});
      const p = lastsPatch(plan, typed, { today: TODAY });
      expect(p.ok).toBe(true);
      for (const k of Object.keys(p.patch)) { expect(LASTS_WRITES).toContain(k); expect(ABOUT_WRITES).not.toContain(k); expect(INCOME_WRITES).not.toContain(k); expect(SPEND_WRITES).not.toContain(k); expect(POTS_WRITES).not.toContain(k); }
      expect(Object.keys(p.previous).sort()).toEqual(Object.keys(p.patch).sort());
      const written = applyPatch(plan, p.patch);
      // every other byte unchanged
      expect(JSON.stringify(strip(written))).toBe(JSON.stringify(strip(plan)));
      // the read-back equals what was typed, where the box applies
      const back = boxesOf(written, { today: TODAY });
      for (const f of LASTS_FIELDS) if (c.applies[f.path] && typed[f.path] !== undefined) expect(back[f.path], f.path).toBe(String(c.values[f.path]));
      // a second write is empty; Undo is byte for byte
      expect(lastsPatch(written, {}, { today: TODAY }).patch).toEqual({});
      expect(JSON.stringify(applyPatch(written, p.previous))).toBe(JSON.stringify(plan));
      // the planner's own config builder reads the written plan as the screen showed it
      const cfg = createSimulationConfigFromSettings({}, effectiveStressSettings(written, { now: noon(TODAY) }));
      const v = c.values;
      expect(!!cfg.disableProtection).toBe(v.cutsOn === 'no');
      if (c.applies.cutAfterMonths) {
        expect(cfg.consecutiveLimit).toBe(v.cutAfterMonths);
        expect(cutPctOf(cfg.protectionMult)).toBe(v.cutPct);
        expect(cfg.protectionEscalateMonths).toBe(v.deeperAfterMonths);
        expect(cfg.recoveryBuffer).toBe(v.buffer);
      }
      expect(!!cfg.hodlEnabled).toBe(v.reserveOn === 'yes');
      if (c.applies.reserveAmount) expect(cfg.hodlValue).toBe(v.reserveAmount);
      // the service and the repository's wrapper are the same function
      expect(simulationConfigFromSettings({}, effectiveStressSettings(written, { now: noon(TODAY) }))).toEqual(cfg);
    }), { numRuns: 150 });
  });
  it('the cut as a percent and the planner\'s multiplier round-trip on every whole percent', () => {
    for (let pct = 0; pct <= 95; pct++) expect(cutPctOf(multOf(pct))).toBe(pct);
    expect(multOf(20)).toBe(0.8);
    expect(multOf(15)).toBe(0.85);
    expect(cutPctOf(undefined)).toBe(20);
  });
  it('absent keys stay absent when untouched, and gain a key only on a value the engine would read differently', () => {
    const plan = entryOf(FRESH).plan;
    const bare = JSON.parse(JSON.stringify(plan));
    for (const k of KEYS) delete bare.stressTool.settings[k];
    expect(lastsPatch(bare, {}, { today: TODAY }).patch).toEqual({});
    expect(lastsPatch(bare, { cutPct: '20', cutAfterMonths: '3', deeperAfterMonths: '12', buffer: '15000', cutsOn: 'yes', reserveOn: 'no' }, { today: TODAY }).patch).toEqual({});
    expect(lastsPatch(bare, { cutPct: '30' }, { today: TODAY }).patch).toEqual({ [S + 'protectionMult']: 0.7 });
    expect(lastsPatch(bare, { cutsOn: 'no' }, { today: TODAY }).patch).toEqual({ [S + 'disableProtection']: true });
    expect(lastsPatch(bare, { reserveOn: 'yes', reserveAmount: '30,000' }, { today: TODAY }).patch).toEqual({ [S + 'hodlEnabled']: true, [S + 'hodlValue']: 30000 });
    // cuts off: the cut boxes are not written (the planner's boxes keep their values while "Disable Protection Mode" is ticked)
    expect(lastsPatch(bare, { cutsOn: 'no', cutPct: '30' }, { today: TODAY }).patch).toEqual({ [S + 'disableProtection']: true });
    // Undo on an absent key puts nothing back (the key is absent again)
    const p = lastsPatch(bare, { cutPct: '30' }, { today: TODAY });
    expect(p.previous).toEqual({ [S + 'protectionMult']: undefined });
    expect(JSON.stringify(applyPatch(applyPatch(bare, p.patch), p.previous))).toBe(JSON.stringify(bare));
  });
  it('the problems, in their ids', () => {
    const plan = entryOf(LUMPY).plan;
    const e = (typed) => checkLasts(plan, typed, { today: TODAY }).errors;
    expect(e({ cutAfterMonths: '0' })).toEqual({ cutAfterMonths: 'tooLow' });
    expect(e({ cutAfterMonths: '25' })).toEqual({ cutAfterMonths: 'tooHigh' });
    expect(e({ cutPct: 'abc' })).toEqual({ cutPct: 'notANumber' });
    expect(e({ cutPct: '96' })).toEqual({ cutPct: 'tooHigh' });
    expect(e({ cutPct: '' })).toEqual({ cutPct: 'required' });
    expect(e({ deeperAfterMonths: '61' })).toEqual({ deeperAfterMonths: 'tooHigh' });
    expect(e({ buffer: '2,000,000' })).toEqual({ buffer: 'tooHigh' });
    expect(e({ reserveOn: 'yes', reserveAmount: '' })).toEqual({ reserveAmount: 'required' });
    expect(e({ reserveOn: 'yes', reserveAmount: '0' })).toEqual({ reserveAmount: 'tooLow' });
    expect(e({ cutsOn: 'no', cutPct: 'abc' })).toEqual({});   // the cut boxes do not apply while cuts are off
    for (const [path, msgs] of Object.entries(LASTS.errors)) for (const id of Object.keys(msgs)) expect(typeof LASTS.errors[path][id]).toBe('string');
    expect(lastsPatch(plan, { cutPct: 'abc' }, { today: TODAY }).ok).toBe(false);
  });
});

describe('L1 — the words of a result, and the run key', () => {
  it('verdictWord: on course at the 9-in-10 bar, close from 85%, else not yet', () => {
    expect(ON_COURSE_SHARE).toBe(0.9);
    expect(verdictWord(1)).toBe('yes');
    expect(verdictWord(0.9)).toBe('yes');
    expect(verdictWord(0.899)).toBe('close');
    expect(verdictWord(0.85)).toBe('close');
    expect(verdictWord(0.849)).toBe('no');
    expect(verdictWord(0)).toBe('no');
    expect(verdictWord(NaN)).toBe('no');
  });
  it('verdictOf: the headline\'s words are OneAnswer\'s; the rows and the history rows have words; the figures are the planner\'s to the pound', () => {
    const saved = lastsOf(entriesAt(TODAY), LUMPY.id, { today: TODAY });
    const v = verdictOf(fakeResult(), saved);
    expect(v.ok).toBe(true);
    expect(v.verdict).toBe('yes');
    expect(v.slots.words).toBe(futuresOutOfTen(0.959).words);
    expect(v.slots.words).toBe('in more than 9 futures out of 10');
    expect(v.sub).toEqual({ id: 'lasts.sub', slots: { pct: '95.9', futures: '1,000', histories: '657', years: '39', toAge: String(saved.endAge) } });
    // (step F3) what is left at one precision, the nearest £1,000, in both views; the years covered and the worst 12 months beside it (lead4.md D8, R8)
    expect(v.rows.map((r) => r.id)).toEqual(['left', 'coverW', 'worst12W', 'cuts.some', 'ran.cuts']);
    expect(v.rows[0].slots).toEqual({ typical: '£1,807,000', bad: '£136,000', good: '£4,200,000' });
    expect(v.rows[3].slots).toEqual({ n: '190', of: '1,000', ranOut: ' (41 of them later ran out)', perYear: '£4,000', years: '3', s: 's', total: '£12,000', worst: '£31,000' });
    expect(v.figures).toMatchObject({ chancePct: 95.9, typicalLeft: 1806699, badCaseLeft: 135978, goodCaseLeft: 4200000, futures: 1000, histories: 657, years: 39, cutN: 190, cutPerYear: 4000, cutYears: 3 });
    for (const r of v.rows) expect(LASTS.rows[r.id], r.id).toBeTypeOf('string');
    expect(LASTS.verdict[v.id]).toBeTypeOf('string');
    expect(LASTS.verdict[v.sub.id]).toBeTypeOf('string');
    expect(v.history.worst.map((r) => r.id)).toEqual(['hist.ranOut', 'hist.lastedCut']);
    expect(v.history.worst[0]).toMatchObject({ when: 'September 1929', unfair: true, lowest: '£31,000', left: '£0', slots: { age: '84' } });
    expect(v.history.named.map((r) => r.id)).toEqual(['hist.lastedCut', 'hist.tooShort']);
    expect(v.history.named[0]).toMatchObject({ when: '1929', label: 'the Great Depression', slots: { n: '4', s: 's', total: '£16,000' } });
    for (const r of [...v.history.worst, ...v.history.named]) expect(LASTS.history.rows[r.id], r.id).toBeTypeOf('string');
    // a bought strategy: no cuts row of its own, the market it was priced on said (one label, src/reading/marketPlain.js); a contract strategy: its own sub line
    const b = verdictOf(fakeResult('ladder-and-ratchet'), saved);
    expect(b.rows.map((r) => r.id)).toEqual(['left', 'coverW', 'worst12W', 'cuts.bought', 'ran.market']);
    expect(b.rows[4].slots.label).toBe('Ladders priced from one yield, 2.0% a year above inflation: our assumption, set by hand on 10 December 2026. You can change it in Settings.');
    const f = verdictOf(fakeResult('floor-and-flex'), saved);
    expect(f.rows.map((r) => r.id)).toEqual(['left', 'coverW', 'worst12W', 'cuts.flex', 'ran.market']);
    const g = verdictOf(fakeResult('full-il-gilt'), saved);
    expect(g.sub.id).toBe('lasts.subContract');
    expect(g.history.contract).toBe(true);
    // what a failed history IS, by strategy: ran out; cut (a rotation never runs out); a lean year (Floor & flex)
    expect(v.history.failKind).toBe('ran-out');
    const rot = verdictOf({ ...fakeResult('gilt-rotation'), a: oneAnswer({ ...R, strategyId: 'gilt-rotation', ruinLabel: 'cut', cuts: null }, P) }, saved);
    expect(rot.history.failKind).toBe('cut');
    expect(verdictOf({ ...fakeResult('floor-and-flex'), a: oneAnswer({ ...R, strategyId: 'floor-and-flex', ruinLabel: 'lean', cuts: null }, P) }, saved).history.failKind).toBe('lean');
    for (const k of ['lead', 'leadCut', 'leadLean']) expect(LASTS.history[k]).toContain('{ranOut}');
    expect(LASTS.history.leadCut).not.toMatch(/ran out/);
    // the cuts switched off, as set
    const off = verdictOf(fakeResult('pots-and-valves', { ran: { family: true, cutsOn: false, cutPct: 20, months: 3 } }), saved);
    expect(off.rows.map((r) => r.id)).toEqual(['left', 'coverW', 'worst12W', 'cuts.some', 'ran.cutsOff']);
    // not affordable: no figure, one sentence
    const u = verdictOf({ strategyId: 'ladder-and-ratchet', a: null, reason: 'the base ladder costs more than the pot' }, saved);
    expect(u.ok).toBe(false);
    expect(u.id).toBe('lasts.unaffordable');
    expect(verdictOf(null, saved)).toBe(null);
    // every verdict word has words, every history kind has words
    for (const w of ['yes', 'close', 'no']) expect(LASTS.verdict.word[w]).toBeTypeOf('string');
    for (const kind of [{ kind: 'contract' }, { kind: 'none' }, { kind: 'ladder', failed: true, failAge: 80, terminal: 0 }, { kind: 'ladder', secured: 1, terminal: 5 }, { kind: 'flex', worstYearFlex: 100, terminal: 5 }]) expect(LASTS.history.rows[startRow({ year: 1929, ...kind }).id]).toBeTypeOf('string');
    // a contract plan's named stresses carry the planner's inflation figures (lastsRun.js contractCash) as one more line, with words for it and its own lead
    const cashRow = { prices10: 1.4, cashFirst: 52000, cashTenth: 101000, realTenth: 44000, ageFirst: 58, ageTenth: 67 };
    const xc = { prices: 0.025, schedule: null, glidepath: null, own: [], scenarios: [{ year: 1973, label: 'Stagflation', key: 'STAGFLATION_70S', kind: 'contract', available: true, decade: { first: 0.1, decade: 0.2, prices: 1.4 }, cash: cashRow }], synthetic: { name: 'Synthetic Worst', decade: { first: -0.27, decade: -0.49, prices: 0.75 }, hardest: null, cash: { ...cashRow, cashTenth: 75000 } } };
    const ev = extrasView(xc);
    expect(ev.scenarios[0].cash).toEqual({ id: 'cash.line', slots: { pricesDir: 'up', pricesPct: '140', first: '£52,000', firstAge: '58', tenth: '£101,000', tenthAge: '67', worth: '£44,000' } });
    expect(ev.synthetic.cash.slots.tenth).toBe('£75,000');
    expect(LASTS.history.cash['cash.line']).toBeTypeOf('string');
    expect(LASTS.history.scenariosLeadContract).toBeTypeOf('string');
    const evPlain = extrasView({ ...xc, scenarios: [{ ...xc.scenarios[0], cash: undefined }], synthetic: { ...xc.synthetic, cash: undefined } });
    expect('cash' in evPlain.scenarios[0]).toBe(false); expect('cash' in evPlain.synthetic).toBe(false);
  });
  it('the run key moves with the stamp, the Stress settings and the lock, and with nothing else', () => {
    const plan = entryOf(LUMPY).plan;
    const k = runKeyOf(plan);
    expect(k).toMatch(/^Yk7DvB4nQe9SxTg1LmCw\|2026-09-11T13:30:00\.000Z\|[0-9a-z]+\|U$/);
    expect(runKeyOf({ ...plan, lastModified: '2026-10-02T00:00:00.000Z' })).not.toBe(k);
    expect(runKeyOf({ ...plan, stressTool: { ...plan.stressTool, settings: { ...plan.stressTool.settings, protectionMult: 0.7 } } })).not.toBe(k);
    expect(runKeyOf({ ...plan, decisionTool: { ...plan.decisionTool, settings: { ...plan.decisionTool.settings, locked: true } } })).not.toBe(k);
    expect(runKeyOf({ ...plan, planDetails: { ...plan.planDetails, name: 'Another name' } })).toBe(k);
    expect(runKeyOf({ ...plan, budgetTool: { settings: { currentAge: 70 } } })).toBe(k);
    expect(runKeyOf(JSON.parse(JSON.stringify(plan)))).toBe(k);
    expect(runKeyOf(null)).toBe(null);
  });
});

describe('L1 — the sub-step, the address and the plan page\'s links', () => {
  it('"lasts" sits under "plan" beside the other four; the address parses and formats; the screen is plan.lasts', () => {
    expect(SUB_STEPS.plan).toEqual(['about', 'income', 'spend', 'pots', 'lasts', 'way', 'mix']);
    expect(ALL_SUB_STEPS).toEqual(['about', 'income', 'spend', 'pots', 'lasts', 'way', 'mix']);
    expect(PLAN_SUB_STEPS).toEqual(['about', 'income', 'spend', 'pots', 'lasts', 'way', 'mix', 'household', 'hold', 'move', 'budget', 'saving', 'checkin', 'review']);   // 7.10.0: "Your review", one page in every phase
    // (before:) a saver's check-in too (release step R3); the household, hold and move rail steps draw their own screens (road-to-7.md steps 9, 10)
    const r = parse('#/plan/abc/lasts');
    expect(r).toEqual({ screen: 'plan', q: null, step: 'lasts', planId: 'abc', focus: null });
    expect(format(r)).toBe('#/plan/abc/lasts');
    expect(screenName(r)).toBe('plan.lasts');
  });
  it('the fields and their words line up; the draft paths; the declared writes are the planner\'s Stress keys and nothing of the Decision settings', () => {
    for (const f of LASTS_FIELDS) { expect(LASTS.fields[f.path], f.path).toBeTruthy(); expect(isLastsPath(f.path)).toBe(true); expect(isPlanEditPath(f.path)).toBe(true); }
    expect(isLastsPath('pension')).toBe(false);
    expect(isLastsPath('cuts.0.pct')).toBe(false);
    for (const k of LASTS_WRITES) { expect(k.startsWith('stressTool.settings.')).toBe(true); expect(ALL_WRITES).toContain(k); }
    expect(LASTS_WRITES.map((k) => k.split('.')[2]).sort()).toEqual([...KEYS].sort());
    expect(ALL_WRITES).toEqual([...new Set([...ABOUT_WRITES, ...INCOME_WRITES, ...SPEND_WRITES, ...POTS_WRITES, ...LASTS_WRITES, ...LOCK_WRITES, ...UNLOCK_WRITES, ...DOCUMENT_WRITES, ...WAY_WRITES, ...MIX_WRITES, ...HOUSEHOLD_WRITES, 'holdings', 'heldNow', 'transition', 'planAmendments', 'budgetTool.settings', 'accumulationTool.settings', 'accumulationTool.history', 'accumulationTool.checkIns', 'accumulationTool.checkInEvery', 'accumulationTool.path', 'accumulationTool.pathArchive', 'decisionTool.history', 'decisionTool.taxYears', 'journey', ...PLANS_WRITES, ...LATER_DRAFT_WRITES, ...CLOSE_WRITES, 'phases', 'tasks', 'decisionTool.recordMonths', 'lastModified'])]);   // the record and the tick-offs, each one field (road-to-7.md step 10); the plan menu's name and main flag (step 11)
    expect(new Set(ALL_WRITES).size).toBe(ALL_WRITES.length);
  });
  for (const today of DATES) {
    it(`every corpus plan at ${today}: the plan page carries the sub-step; an unlocked plan's step links into "Does it last?" (no hand-over to the run); a locked plan links too and keeps the planner's what-ifs`, () => {
      const entries = entriesAt(today);
      for (const e of entries) {
        const pg = planPage(entries, e.plan.id, 'plan', { today });
        expect(pg.subSteps.map((s) => s.id)).toContain('lasts');
        const step = pg.steps.find((s) => s.id === 'plan');
        const ids = step.buttons.map((b) => b.id);
        if (pg.locked) { expect(ids).toEqual(['openDocument', 'lastsLocked', 'testLocked']); expect(step.buttons[1].href).toBe('#/plan/' + e.plan.id + '/lasts'); }
        else { expect(ids).toEqual(['lasts']); expect(step.buttons[0].href).toBe('#/plan/' + e.plan.id + '/lasts'); expect(step.buttons[0].place).toBeUndefined(); }
        // the next sentence's button never hands over to the planner's run any more
        if (pg.next.button) expect(pg.next.button.place, pg.next.id).not.toBe('test');
      }
      expect(PLAN.buttons.lasts).toBe('Does it last?');
      expect(PLAN.buttons.recheck).toBe('Check it still lasts');
      expect(PLAN.buttons.lastsLocked).toBeTypeOf('string');
      // 7.10.0: the lock, "approaching" and an out-of-date answer are no longer next sentences (spec-7100 §5)
      for (const pid of ['P.draft', 'P.approaching', 'P.recheck']) expect(PLAN.next[pid]).toBeUndefined();
    });
  }
  it('a plan shown as saved gets no link into the step; the partner link both ways', () => {
    const entries = entriesAt(TODAY).map((e) => (e.plan.id === LUMPY.id ? { ...e, newer: true } : e));
    expect(planPage(entries, LUMPY.id, 'plan', { today: TODAY }).steps.find((s) => s.id === 'plan').buttons).toEqual([]);
    const { ladder, saver } = household();
    const es = [entryOf(ladder), entryOf(saver)];
    expect(lastsOf(es, saver.id, { today: TODAY }).partners).toEqual([{ id: 'HouseLadder01', name: 'Ladder plan' }]);
    expect(lastsOf(es, ladder.id, { today: TODAY }).partners).toEqual([{ id: 'HouseSaver02', name: 'Saving plan' }]);
    expect(lastsOf(es, 'NoSuchPlan', { today: TODAY })).toEqual({ found: false, id: 'NoSuchPlan' });
  });
});

describe('one chance per plan (7.12.0): a plan still saving reads the chance What you pay in works out', () => {
  // a weighted run at Balanced (it asks for 18 times in 20): its own chance 0.95, "19 times in 20"
  const weighedRun = () => ({
    strategyId: 'pots-and-valves', ran: {}, history: null,
    a: { level: 'balanced', verdict: 'yes', lasts: true, weighted: 0.95, sumW: null, n: null, share: 0.96, chancePct: 96, years: 30, futures: 1000, histories: 600,
      typicalLeft: 100000, badCaseLeft: 0, goodCaseLeft: 300000, fixedAge: 0.9, planToAge: 95,
      words: { headline: 'Counting how long people your age live, the money lasts as long as you do 19 times in 20.', fixed: 'If you live to 95, it lasts that long in 18 of 20 futures we tried.', left: 'What is left.', assumed: [] } }
  });
  const saved = { endAge: 95 };
  it('the saving run\'s 0.8 (16 times in 20): the headline says it, and at Balanced it is not on course', () => {
    const v = verdictOf(weighedRun(), saved, { chance: 0.8 });
    expect(v.slots.words).toBe('Counting how long people your age live, the money lasts as long as you do 16 times in 20.');
    expect(v.weighted.chance).toBe(0.8);
    // Balanced allows 2 in 20 to fall short: 0.8 < 1 − 2/20 = 0.9, and < 1 − 3/20 = 0.85 → not on course
    expect(v.verdict).toBe('no');
    expect(v.chanceFrom).toBe('saving');
    // the count to one age is the run's own measure, said as it was
    expect(v.sub.slots.words).toBe('If you live to 95, it lasts that long in 18 of 20 futures we tried.');
  });
  it('no chance handed in: the run as it is', () => {
    const v = verdictOf(weighedRun(), saved);
    expect(v.slots.words).toContain('19 times in 20');
    expect(v.verdict).toBe('yes');
    expect(v.chanceFrom).toBeUndefined();
  });
});

describe('a plan with no figures of its own is never tested on stored defaults (7.12.0)', () => {
  it('01, a fresh plan (nothing typed, the default £30,000 and pots): no run, what to add', () => {
    const L = lastsOf(entriesAt(TODAY), C['01-fresh-default'].id, { today: TODAY });
    expect(L.noFigures).toBe(true);
    expect(L.runKey).toBe(null);
    expect(LASTS.noFigures).toBe('This plan has no figures of its own yet, so there is nothing to test. Add your pension pot and what you want to spend first:');
  });
  it('a plan with figures runs as before', () => {
    const L = lastsOf(entriesAt(TODAY), LUMPY.id, { today: TODAY });
    expect(L.noFigures).toBe(false);
    expect(typeof L.runKey).toBe('string');
  });
});

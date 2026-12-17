/**
 * Bug replays — two ways a plan that had NOT been touched showed different figures on a different day.
 *
 *  A. "April slide": a retired plan with no saved start year (any plan last saved before 6.4.0 — and a locked
 *     plan can never be re-saved from its form) had the year re-derived from today's date every time it was
 *     opened. On 6 April it moved a year, and the ages, the State Pension year and every rung moved with it.
 *     The same rule also threw away a SAVED start once it had passed: a plan that started in 2027/28 jumped to
 *     2029/30 on 6 April 2028.
 *  B. "Locked ladder re-priced daily": a locked gilt-ladder plan's order sheet, costs and monthly figure were
 *     rebuilt from the live settings and today's gilt prices on every view, so they drifted from the plan
 *     document — and once a rung had matured the rebuild could not find its gilt at all.
 *
 * The load path is exercised through the real repositories in guest mode (the same code as Firestore minus the
 * network), exactly as tests/fixtures/plans/checks.mjs does.
 */
import { describe, it, expect, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { deriveTiming, pinTiming, timingPinPatch, decisionAnchorYear } from '../../src/services/PlanTiming.js';
import { ladderPosition, documentLadder, ladderForDisplay } from '../../src/services/LadderPosition.js';
import { planFromSettings, stressTestStrategy } from '../../src/strategies/stressTest.js';
import { getStressSettingsAsync, createSimulationConfigFromSettings, timingPinSettled, invalidateStressCache, saveStressSettings } from '../../src/storage/StressRepository.js';
import { invalidateScenarioCache, getActiveScenarioAsync } from '../../src/storage/ScenarioRepository.js';
import { loadDecisionDBAsync, invalidateCache as invalidateDecisionCache, decisionSettingsChecksum } from '../../src/storage/DecisionRepository.js';
import { seedGuestStore, authSettled, GUEST_KEY } from '../fixtures/plans/checks.mjs';
import { at, frozenAt } from './_replay.js';

const ROOT = join(__dirname, '..', '..');
const LOCKED_LADDER = JSON.parse(readFileSync(join(ROOT, 'tests/fixtures/plans/20-locked-start-after-stop.json'), 'utf8'));
const INDEX_HTML = readFileSync(join(ROOT, 'index.html'), 'utf8');

const APR_4 = at(2027, 4, 4), APR_8 = at(2027, 4, 8);   // either side of 6 April 2027
const dropCaches = () => { invalidateScenarioCache(); invalidateDecisionCache(); invalidateStressCache(); };
const storedScenario = () => JSON.parse(globalThis.sessionStorage.getItem(GUEST_KEY))[0];
/** The ladder the app builds from settings on a given day (strategyPlanFor in index.html). */
const ladderOn = (settings, now) => {
  const p = planFromSettings(settings, createSimulationConfigFromSettings({}, settings), { startAge: +settings.shapeAgeNow || 57, now });
  return stressTestStrategy('full-il-gilt', p).plan;
};
const rungs = (plan) => ({ firstTaxYear: plan.firstTaxYear, years: plan.years.map((y) => [y.Y, y.age, Math.round(y.need), y.from]), orders: plan.orders.map((o) => [o.key || o.tidm, o.taxYears.join('+'), Math.round(o.pays)]) });

/** A retired gilt-ladder plan as 6.3 saved it: an age, but no `retired`, no `firstTaxYear`. */
const PRE_6_4 = {
  configured: true, strategyId: 'full-il-gilt', strategyParams: { sippTotal: 1120000, isaTotal: 0, cashYears: 2, bridgeCash: 0 },
  equityMin: 600000, bondMin: 500000, cashTarget: 200000, isaBalance: 0, duration: 30, baseSalary: 40000,
  currentAge: 60, currentAgeAsOf: '2026-09-10', shapeAgeNow: 61, incomeShape: 'phases', incomeSteps: [{ fromAge: 61, amount: 40000 }],
  spStartDate: '10 September 2033', spWeeklyAmount: 230.25, pa: 12570, brl: 50270, hrl: 125140, taxMode: 'inflates'
};
const DECISION = { configured: true, baseSalary: 40000, equityMin: 600000, bondMin: 500000, cashTarget: 200000, duration: 30 };
const scenarioWith = (stress, decision = DECISION) => ({
  id: 'replay-april-slide', planDetails: { name: 'Replay', description: '' }, enabledTools: ['stress', 'decision'], isActive: true,
  createdAt: '2026-03-01T10:00:00.000Z', lastModified: '2026-03-01T10:00:00.000Z',
  stressTool: { settings: stress }, decisionTool: { settings: decision, history: [], taxYears: {} }
});
/** One cold load of the active plan's Stress settings on `day` (since 7.12.0 a load writes nothing). */
async function openOn(day) {
  dropCaches();
  return frozenAt(day, async () => { const s = await getStressSettingsAsync(); await timingPinSettled(); return s; });
}
/** The person's own next save of the Stress settings on `day`, changing nothing they typed: the start read on load goes with it. */
async function saveOn(day) {
  return frozenAt(day, async () => { await getStressSettingsAsync(); await saveStressSettings({}); });
}

afterAll(() => { dropCaches(); vi.useRealTimers(); });

describe('A — the April slide: a plan\'s start year is written into the plan once and never derived again', () => {
  // 7.4.0: with nothing saved a retiree starts THIS tax year (it was next April), so every year below is one earlier; the
  // slide on 6 April, and the pin that stops it, are as they were
  it('A (the bug, still true of the bare derivation) — with nothing saved, 4 April says 2026/27 and 8 April says 2027/28', () => {
    expect(deriveTiming(PRE_6_4, APR_4).firstTaxYear).toBe(2026);
    expect(deriveTiming(PRE_6_4, APR_8).firstTaxYear).toBe(2027);   // which is why it has to be SAVED the first time
  });

  for (const locked of [false, true]) {
    it('A — a retired ' + (locked ? 'LOCKED plan' : 'draft') + ' with no saved start: opened on 4 April, then on 8 April, it has the same start year and the same ladder', async () => {
      await authSettled();
      const decision = locked ? { ...DECISION, locked: true, lockedAt: '2026-04-10T08:05:00.000Z', lockedBy: 'first monthly entry' } : DECISION;
      seedGuestStore(scenarioWith(PRE_6_4, decision));
      const checksumBefore = decisionSettingsChecksum(storedScenario().decisionTool.settings);
      // 7.4.0: a draft starts this tax year; a LOCKED plan keeps the year it would have been locked with (next April, as
      // before 7.4.0: PlanMove.withLockedStart), so its figures do not move without the person's confirm
      const Y = locked ? 2027 : 2026;

      const first = await openOn(APR_4);
      expect(first.firstTaxYear).toBe(Y);
      // 7.12.0: opening writes nothing; the start read on load is stored with the person's own next save (here, on the same day)
      expect(storedScenario().stressTool.settings).toEqual(PRE_6_4);
      await saveOn(APR_4);
      const saved = storedScenario().stressTool.settings;
      expect(saved).toMatchObject({ firstTaxYear: Y, retired: true });
      expect(saved.baseSalary).toBe(40000);                                  // the rest of the plan is as it was
      // A locked plan: only the timing fields were added. A draft's save writes its whole settings form, so it carries what
      // was typed as it was, and the default fund and platform charge (6.19.0, 6.22.0).
      if (locked) expect(Object.keys(saved).sort()).toEqual([...Object.keys(PRE_6_4), 'firstTaxYear', 'retired'].sort());
      else expect(saved).toMatchObject(PRE_6_4);
      if (!locked) { expect(saved.chargesPct).toBe(0.5); expect(saved.isaGrowth).toBe('cash'); }   // 6.19.0, 6.22.0: an unlocked plan's defaults
      const ladderBefore = frozenAt(APR_4, () => ladderOn(first, APR_4));

      const second = await openOn(APR_8);                                    // a new visit, two days after the tax year turned
      expect(second.firstTaxYear).toBe(Y);                                   // before 6.13.5, a year later
      expect(deriveTiming(second, APR_8)).toMatchObject({ mode: 'retired', firstTaxYear: Y, shapeAgeNow: deriveTiming(first, APR_4).shapeAgeNow });
      const ladderAfter = frozenAt(APR_8, () => ladderOn(second, APR_8));
      // same years, ages, gilts, income and units; but year 0 (2026/27), which on 4 April has one month left: 7.12.0, a retired
      // plan's year 0 pays for the months it has, and is behind the plan on 8 April. (F1b) The plan takes a quarter of each
      // payment tax-free, so the ladder pays the smaller withdrawal that leaves the same after tax as
      // £40,000 taxed in full: £37,644 a year before tax, £3,137 a month (it was £40,000 ÷ 12 = £3,333)
      const [b, a] = [rungs(await ladderBefore), rungs(await ladderAfter)];
      if (!locked) { expect(b.years[0]).toEqual([2026, a.years[0][1], 3137, 'cash']); b.years[0] = a.years[0]; }
      expect(a).toEqual(b);
      expect((await ladderAfter).firstTaxYear).toBe(Y);

      // The Decision settings were not written, so a locked plan's checksum — and every record stamped with it — stands.
      expect(decisionSettingsChecksum(storedScenario().decisionTool.settings)).toBe(checksumBefore);
      dropCaches();
      // a locked plan reads its stored copy; a draft reads its Decision settings from its Stress settings (7.12.0), so the
      // Decision tool runs on the plan's own State Pension and strategy, which the stored draft copy never had
      if (locked) expect(decisionSettingsChecksum((await loadDecisionDBAsync()).settings)).toBe(checksumBefore);
      else expect((await loadDecisionDBAsync()).settings).toMatchObject({ spWeeklyAmount: 230.25, strategyId: 'full-il-gilt', locked: false });
      // …and the Decision tool reads its year 0 from the Stress plan, where the anchor now lives.
      expect(decisionAnchorYear(storedScenario().decisionTool.settings, {}, null, second, APR_8)).toBe(Y);

      // Nothing more to write on later loads.
      expect(timingPinPatch(storedScenario().stressTool.settings, second)).toBeNull();
      expect((await getActiveScenarioAsync()).stressTool.settings.firstTaxYear).toBe(Y);
    });
  }

  it('A — a saved start is kept once it has passed: a plan that began in 2027/28 is in its second year in September 2028, not starting again in 2029', () => {
    const saved = { ...PRE_6_4, retired: true, firstTaxYear: 2027 };
    const t = deriveTiming(saved, at(2028, 9, 10));
    expect(t.firstTaxYear).toBe(2027);            // was 2029: honoured only while it was this tax year or later
    expect(t.shapeAgeNow).toBe(61);               // the age the steps started at does not creep either
    expect(t.yearsToStart).toBe(0);
    // "This tax year" chosen in 2026/27 used to jump TWO years on the first 6 April.
    expect(deriveTiming({ ...PRE_6_4, retired: true, firstTaxYear: 2026 }, APR_8).firstTaxYear).toBe(2026);
  });

  it('A — a plan with no age at all ("the calendar year after today") stops moving on 1 January, and the Decision tool\'s recorded years are not re-anchored', async () => {
    await authSettled();
    const { currentAge, currentAgeAsOf, spStartDate, spWeeklyAmount, ...noAge } = PRE_6_4;
    // 7.4.0: this tax year (it was the calendar year after today, which slid on 1 January)
    expect(deriveTiming(noAge, at(2026, 12, 30)).firstTaxYear).toBe(2026);
    expect(deriveTiming(noAge, at(2027, 4, 8)).firstTaxYear).toBe(2027);     // the bare derivation still slides, on 6 April
    seedGuestStore(scenarioWith(noAge));
    const first = await openOn(at(2026, 12, 30));
    expect(deriveTiming(first, at(2026, 12, 30))).toMatchObject({ mode: 'legacy', firstTaxYear: 2026 });
    expect(storedScenario().stressTool.settings.legacyFirstTaxYear ?? null).toBeNull();   // 7.12.0: opening writes nothing…
    await saveOn(at(2026, 12, 30));                                                        // …the person's next save stores it
    expect(storedScenario().stressTool.settings.legacyFirstTaxYear).toBe(2026);
    expect(storedScenario().stressTool.settings.firstTaxYear ?? null).toBeNull();   // pinned under its own name…
    const second = await openOn(at(2027, 4, 8));
    expect(deriveTiming(second, at(2027, 4, 8)).firstTaxYear).toBe(2026);           // pinned: it does not slide
    // …so the Decision tool still counts from the first tax year it was set up for, as its history was recorded.
    expect(decisionAnchorYear({}, { '26/27': {}, '27/28': {} }, null, second, at(2027, 4, 8))).toBe(2026);
  });

  it('A — an age saved without its date is dated on first load, so the person gets older and the start age stops creeping', () => {
    const undated = { ...PRE_6_4, retired: true, firstTaxYear: 2027, currentAgeAsOf: null };
    expect(deriveTiming(undated, at(2026, 9, 10)).shapeAgeNow).toBe(61);
    expect(deriveTiming(undated, at(2029, 9, 10)).shapeAgeNow).toBe(58);           // the bug: "60 today" for ever
    const pinned = pinTiming(undated, null, at(2026, 9, 10));
    expect(pinned.currentAgeAsOf).toBe('2026-09-10');
    expect(timingPinPatch(undated, pinned)).toEqual({ currentAgeAsOf: '2026-09-10' });
    expect(deriveTiming(pinned, at(2029, 9, 10)).shapeAgeNow).toBe(61);
    expect(pinTiming(pinned, null, at(2029, 9, 10))).toBe(pinned);                 // idempotent
    // An age folded in from the Budget is the Budget's to date: nothing is pinned for it on the Stress side.
    expect(timingPinPatch({ ...undated, currentAge: null }, pinned)).toBeNull();
  });

  it('A — the Decision tool takes the anchor from the Stress plan without writing it onto the (hashed) Decision settings', () => {
    const fn = INDEX_HTML.slice(INDEX_HTML.indexOf('async function calcDecisionWithDeps('), INDEX_HTML.indexOf('// ---- Cadence: monthly, quarterly or annual batches.'));   // the function moved to services/DrawCadence.js
    // the settings the engine runs on are built by services/MonthDecision.js engineSetup since 7.2.0: a copy, so the cached
    // settings, and their checksum, are never touched
    // step F5 (lead4.md D17): the page hands the plan to the one gatherer (src/reading/month.js), which runs decideMonth →
    // engineSetup on the plan's own settings; the page builds no engine input itself
    expect(fn).toContain('monthReadingOf(plan, contextFor(plan, { now })');
    expect(fn).not.toContain('engineSetup(');
    expect(readFileSync(join(process.cwd(), 'src/services/MonthDecision.js'), 'utf8')).toContain('const setup = engineSetup({ decisionSettings: I.settings, stressSettings: I.stressSettings, strategy: I.strategy');
    const ms = readFileSync(join(process.cwd(), 'src/services/MonthDecision.js'), 'utf8');
    expect(ms).toContain('const settings = { ...(decisionSettings || {}) };');
    expect(ms).not.toMatch(/decisionSettings\.firstTaxYear\s*=/);   // never written onto the settings handed in
  });
});

describe('B — a locked plan\'s gilt ladder is the one in its plan document, never a rebuild at today\'s prices', () => {
  const doc = LOCKED_LADDER.planDocument;
  const settings = LOCKED_LADDER.stressTool.settings;
  const TWO_YEARS_ON = at(2028, 9, 10);

  it('the fixture is a locked ladder with its ladder in the document', () => {
    expect(LOCKED_LADDER.decisionTool.settings.locked).toBe(true);
    expect(doc.strategy.id).toBe('full-il-gilt');
    expect(documentLadder(doc, settings.strategyId)).toBe(doc.strategy.r.plan);
    expect(doc.strategy.r.plan.orders.length).toBeGreaterThan(10);
  });

  it('B — two years on, the ladder shown is the document\'s: same orders, units, costs, total and spare', async () => {
    const rebuild = vi.fn(() => frozenAtSync(TWO_YEARS_ON, () => ladderOn(settings, TWO_YEARS_ON)));
    const shown = ladderForDisplay(doc, settings.strategyId, rebuild);
    expect(shown.source).toBe('document');
    expect(shown.pricedOn).toBe('2026-07-01');
    expect(rebuild).not.toHaveBeenCalled();                       // never a rebuild
    expect(shown.plan).toEqual(doc.strategy.r.plan);              // every order, its units, its cost; cash, total, spare
    expect(shown.plan.orders.map((o) => [o.tidm, o.nominal, o.cost])).toEqual(doc.strategy.r.plan.orders.map((o) => [o.tidm, o.nominal, o.cost]));
    expect([shown.plan.total, shown.plan.spare, shown.plan.cash]).toEqual([doc.strategy.r.plan.total, doc.strategy.r.plan.spare, doc.strategy.r.plan.cash]);

    // What a rebuild would show: the same plan from its settings, priced from one yield (7.15.0), not the document's figures.
    const rebuilt = rebuild();
    expect(rebuilt.firstTaxYear).toBe(2027);                      // (the anchor holds — part A)
    expect(Math.round(rebuilt.total)).not.toBe(Math.round(doc.strategy.r.plan.total));

    // Where am I / the Decision tool's "your gilt ladder" panel: read from the document's ladder.
    const pos = ladderPosition(shown.plan, { today: TWO_YEARS_ON });
    const row = doc.strategy.r.plan.years.find((y) => y.Y === 2028);
    expect(pos).toMatchObject({ phase: 'running', taxYear: 2028, age: row.age, fromLadder: row.need, source: row.from });
    expect(pos.monthly).toBeCloseTo(row.need / 12, 6);             // (7.36.0) the plan's month: the year over its twelve payments
    expect(pos.leftEach).toBeCloseTo(row.need / pos.monthsLeft, 6); // what the months left would each take, nothing recorded
  });

  // 7.15.0: the comparison at today's gilt prices, and the matured-rung check that went with it, were taken out with the
  // gilt prices themselves: no price is fetched or held, so a locked ladder is shown from its document and nothing else.

  it('B — a draft has no document, so it is built from its settings; a document written for another strategy is not used', () => {
    const live = { years: [{ Y: 2027 }], orders: [] };
    expect(ladderForDisplay(null, 'full-il-gilt', () => live)).toEqual({ plan: live, source: 'live', pricedOn: null });
    expect(ladderForDisplay(doc, 'floor-the-schedule', () => live).source).toBe('live');
    expect(ladderForDisplay({ strategy: { id: 'pots-and-valves', r: {} } }, 'pots-and-valves', () => null)).toEqual({ plan: null, source: 'live', pricedOn: null });
  });

  it('B — the screens are wired to it: where-am-I, the Decision panels, the Stress tab and the strategy page ask for the document\'s ladder first', () => {
    const between = (a, b) => INDEX_HTML.slice(INDEX_HTML.indexOf(a), INDEX_HTML.indexOf(b, INDEX_HTML.indexOf(a)));
    const pos = between('async function ladderPositionForPlan(', 'window.ladderPositionForPlan = ladderPositionForPlan;');
    expect(pos).toContain('await lockedPlanLadder(settings)');
    expect(pos).toContain('ladderForDisplay(locked ? locked.doc : null, sid,');
    const lockedFn = between('async function lockedPlanLadder(', 'function lockedLadderNoteHtml(');
    expect(lockedFn).toContain('getActivePlanDocument()');
    expect(lockedFn).toContain('documentLadder(doc, settings && settings.strategyId)');
    const stressTab = between('async function runStrategyWindowsUI(', '// ---- "Try a strategy"');
    // (7.29.0) a plan not yet drawing: its document's ladder; a plan drawing is tested from today, on today's ladder
    expect(stressTab).toMatch(/const locked = T\.drawing \? null : await lockedPlanLadder\(settings\);\s*if \(locked && locked\.doc\.strategy\.p\) \{\s*p = locked\.doc\.strategy\.p; r = locked\.doc\.strategy\.r;/);
    const page = between('async function fullGiltPageHtml()', 'window._ftaFrame = 4;');
    expect(page).toContain('const r = fromDoc ? locked.doc.strategy.r : stressTestStrategy(\'full-il-gilt\', p);');
    expect(page).toContain('A what-if, not your locked plan.');
    expect(between('function lockedLadderNoteHtml(', 'let _ladderPosCache = null;')).toContain('It is not re-priced.');
  });
});

/** Freeze Date around a synchronous call (createSimulationConfigFromSettings reads the wall clock). */
function frozenAtSync(date, fn) {
  vi.useFakeTimers({ toFake: ['Date'], now: date });
  try { return fn(); } finally { vi.useRealTimers(); }
}

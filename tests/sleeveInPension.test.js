/**
 * The gold and trend a month record keeps are part of the pension (DrawingPot.recordPensionOf), and the four smaller things
 * beside it:
 *
 *   1. the one reader of a record's pension: the record's own gold and trend in it; What you hold's beside a record that keeps
 *      none; every reader (the pots as last recorded, what is held today, the records' figures, the Living-on-it boxes, a close)
 *      says the whole pension; Alex's Review says it everywhere, a change over time between two totals that both hold it; a
 *      lock on what is held leaves no "differs" block that day
 *   2. This period reads the one test today: on what is held, its count is the Review's
 *   3. the record before on a plan tested on what is held: that day's test, whether or not it was on what was held
 *   4. a count of one future is said as one
 *   5. Alex's first tax year is set up as the planner sets it up: the plan's own first step, one figure after tax
 * (Nothing else moves: tests/sleeveInPension.identity.slow.test.js.) Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { JO_OPEN, asRead, at } from './helpers/joOneAnswer.js';
import { alexPlan, buildAlex, ALEX_NOVEMBER, ALEX_FILE, ALEX_BUCKETS_FILE } from './helpers/alexPots.js';
import { reviewPage } from './helpers/joHeld.js';
import { thisPeriodPage } from './helpers/thisPeriodPage.js';
import { readFileSync } from 'node:fs';
import { spDayAgeAsBefore } from './helpers/spDayAgeAsBefore.js';
import { recordPensionOf, recordSleeveOf, monthRecordCandidates, drawingPensionOf } from '../src/services/DrawingPot.js';
import { potsAsRecorded, whereAmI } from '../src/services/PlanDocument.js';
import { whereAmIPotText } from '../src/ui/components/PlanDocumentView.js';
import { heldTodayOf, heldPotsOf } from '../src/services/HeldToday.js';
import { potEntriesOf } from '../src/services/WhatsChanged.js';
import { potsAsRecordedFor, historyAscending } from '../src/services/PlanReading.js';
import { recordedPotsOf } from '../src/services/PlanClose.js';
import { reviewBoxesOf } from '../src/answers/plan/review.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { recordBeforeHeldOf } from '../src/ui/periodRuns.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { countSentenceOf } from '../src/ui/fromHereView.js';
import { runForDocument, trySettingsOf } from '../src/answers/plan/lastsRun.js';
import { lockPatch, unlockPatch, applyPatch } from '../src/answers/plan/lock.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';
import { SCHEMA_VERSION } from '../src/storage/schema.js';

const NOW = JO_OPEN;
const MC = 60, STRIDE = 36;
const build = (s, now = NOW) => { const p = enginePlanOf({ settings: s, now: now.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const runOf = async (settings, extra = {}) => { const p = build(settings, extra.now ? new Date(extra.now) : NOW); return plainRun({ p, r: stressTestStrategy(settings.strategyId || 'pots-and-valves', extra.held ? { ...p, held: extra.held } : p) }); };
const T_of = (plan, now = NOW) => testTodayOf(plan, contextFor(plan, { now }), { planOf: (s) => build(s, now) });
const SHARES = ALEX_NOVEMBER.total - ALEX_NOVEMBER.cash - ALEX_NOVEMBER.bonds - ALEX_NOVEMBER.diversifiers;   // £150,400
const WHOLE = ALEX_NOVEMBER.total;                                                                               // £213,400
const html = readFileSync('index.html', 'utf8');
const pounds = (n) => '£' + Math.round(n).toLocaleString('en-GB');

/** A month record as the Decision tool keeps it (7.15.0 on: by class, the way it was made on). */
const rec = (date, { equity, bond, cash, other = 0, strategyId = 'pots-and-valves', byClass = true } = {}) => ({
  date, taxYear: '26/27', equity, bond, cash, total: equity + bond + cash, strategyId,
  ...(byClass ? { byClass: { shares: equity, bonds: bond, cash, other } } : {})
});
/** Which accounts a plan counts and its first year, as a plan document says them (PlanDocument.potsAsRecorded reads only these). */
const measureDoc = (diversifierStart) => ({ timing: { firstTaxYear: 2026, mode: 'now' }, strategy: { id: 'pots-and-valves' }, pots: { sipp: 1, isa: 0, gia: 0, allocation: { diversifierStart } } });

describe('1. the one reader of a record\'s pension', () => {
  it('a record\'s pension holds its own gold and trend; a contract way\'s other holdings once; an old record its three pots', () => {
    const sleeve = rec('2026-11', { equity: 150400, bond: 30000, cash: 12000, other: 21000 });
    expect(recordSleeveOf(sleeve)).toBe(21000);
    expect(recordPensionOf(sleeve)).toBe(WHOLE);
    const ladder = rec('2026-11', { equity: 18000, bond: 133500, cash: 22000, other: 5000, strategyId: 'full-il-gilt' });
    expect(recordSleeveOf(ladder)).toBe(0);
    expect(recordPensionOf(ladder)).toBe(18000 + 133500 + 22000 + 5000);   // counted once, as 7.27.0 counts it
    const old = rec('2026-11', { equity: 150000, bond: 30000, cash: 12000, byClass: false });
    expect(recordSleeveOf(old)).toBe(0);
    expect(recordPensionOf(old)).toBe(192000);
    expect(drawingPensionOf({ history: [sleeve] }).pension).toBe(WHOLE);
    expect(monthRecordCandidates([sleeve])[0].parts.pension).toEqual({ value: WHOLE, byClass: sleeve.byClass, sleeveIn: 21000 });
  });

  it('the pots as last recorded: the record\'s own gold and trend in the pension; on a record that keeps none, What you hold\'s beside it', () => {
    const today = new Date(2026, 11, 11);
    const own = potsAsRecorded(measureDoc(9000), { today, history: [rec('2026-11', { equity: 150400, bond: 30000, cash: 12000, other: 21000 })], holdings: null });
    expect(own.pension).toBe(WHOLE);
    expect(own.missing).toEqual([]);
    expect(own.parts.map((x) => x.key)).toEqual(['pension']);
    // a record that keeps none (made before 7.15.0): What you hold's figure beside it, with its own day, as before
    const held = { asOf: '2026-10-20', from: 'typed', writtenAt: '2026-10-20T10:00:00.000Z', pension: { shares: 100000, bonds: 50000, cash: 10000, other: 20000 }, isa: null, taxable: null };
    const beside = potsAsRecorded(measureDoc(9000), { today, history: [rec('2026-11', { equity: 150000, bond: 30000, cash: 12000, byClass: false })], holdings: null, held });
    expect(beside.source).toBe('record');
    expect(beside.pension).toBe(192000);
    expect(beside.parts).toEqual([{ key: 'pension', value: 192000, source: 'record', asOf: '2026-11' }, { key: 'diversifiers', value: 20000, source: 'holdings', asOf: '2026-10-20' }]);
    // a record that keeps its own: What you hold's is not added again
    const both = potsAsRecorded(measureDoc(9000), { today, history: [rec('2026-11', { equity: 150400, bond: 30000, cash: 12000, other: 21000 })], holdings: null, held });
    expect(both.parts.map((x) => [x.key, x.value])).toEqual([['pension', WHOLE]]);
    // with neither, the plan's band cannot be set against it, said as before
    const none = potsAsRecorded(measureDoc(9000), { today, history: [rec('2026-11', { equity: 150000, bond: 30000, cash: 12000, byClass: false })], holdings: null });
    expect(none.missing).toEqual(['diversifiers']);
    expect(none.pension).toBe(192000);
  });

  it('what is held today and the pots it lays: the record\'s gold and trend in the sleeve, the whole pension in the pots', () => {
    const plan = alexPlan();
    const h = heldTodayOf(plan, { settings: plan.stressTool.settings });
    expect(h.pension.value).toBe(WHOLE);
    expect(h.pension.sleeveIn).toBe(ALEX_NOVEMBER.diversifiers);
    expect(h.diversifiers).toBeNull();
    const s = heldPotsOf(plan.stressTool.settings, h);
    expect([s.equityMin, s.bondMin, s.cashTarget, s.diversifierStart]).toEqual([SHARES, ALEX_NOVEMBER.bonds, ALEX_NOVEMBER.cash, ALEX_NOVEMBER.diversifiers]);
  });

  it('every reader of Alex\'s records says the whole pension: the records\' figures, the pots as recorded, the test from today, the boxes, a close', () => {
    const plan = alexPlan();
    const E = potEntriesOf(historyAscending(plan));
    expect(E.map((e) => [e.month, e.pension])).toEqual([['2026-10', 212400], ['2026-11', WHOLE]]);
    expect(potsAsRecordedFor(plan, { now: NOW }).pension).toBe(WHOLE);
    const st = tryStartOf(plan, { today: '2026-12-11' });
    expect(st.pot).toBe(WHOLE);
    expect(st.rec.pension).toEqual({ value: WHOLE, source: 'record', month: 'November 2026' });
    expect(reviewBoxesOf(plan, { today: '2026-12-11' }).pots.pension).toBe(WHOLE);
    expect(recordedPotsOf(plan)).toEqual({ month: '2026-11', pension: WHOLE, split: { equity: SHARES, bond: ALEX_NOVEMBER.bonds, cash: ALEX_NOVEMBER.cash, div: ALEX_NOVEMBER.diversifiers } });
    // the plan's own test from today starts on the whole pension, split the plan's way
    const T = T_of(plan);
    const c = build(T.settings).pnvCfg;
    expect(Math.abs(c.equityStart + c.bondStart + c.cashStart + c.diversifierStart - WHOLE)).toBeLessThanOrEqual(2);
  });

  it('Alex\'s Review: the whole pension in every sentence, and every change between two totals that both hold the gold and trend', async () => {
    const R = await reviewPage(alexPlan(), { now: NOW, mcRuns: MC, stride: STRIDE });
    const t = R.text;
    expect(t).toContain('Your pension is £1,000 higher than at your record for October 2026.');
    expect(t).toContain('Your figures are from your record for November 2026: £227,400 in all.');
    expect(t).toContain('Pension£213,400November 2026');
    expect(t).toContain('Since the plan was locked on 14 September 2026, your pension fell by £1,600 (£215,000 to £213,400).');
    expect(t).toContain('Starting figuresPension £213,400 (November 2026), ISA £14,000');
    expect(t).toMatch(/Today your plan holds your pension as its own test reads it, £213,40[0-2], split into its pots the way your plan sets them out\./);
    expect(t).not.toMatch(/£192,400|£206,400/);
  });

  it('unlocked and locked again the same day on what is held: the plan holds what is held, no "differs" block, the document\'s pots are the test\'s', async () => {
    for (const way of ['pots-and-valves', 'buckets-in-order']) {
      const UN = new Date(NOW.getTime() - 3 * 3600 * 1000);
      let plan = asRead(alexPlan(way), UN);
      const U = at(UN, () => unlockPatch(plan, { now: UN }));
      expect(U.ok).toBe(true);
      plan = asRead(applyPatch(plan, U.patch), NOW);
      plan = at(NOW, () => { const P = lockPatch(plan, { now: NOW, run: runForDocument(plan, { today: '2026-12-11' }), entries: [] }); expect(P.ok).toBe(true); return applyPatch(plan, P.patch); });
      const d = plan.planDocument;
      expect(d.pots.sipp).toBe(WHOLE);
      expect(d.pots.allocation).toMatchObject({ equityMin: SHARES, bondMin: ALEX_NOVEMBER.bonds, cashTarget: ALEX_NOVEMBER.cash, diversifierStart: ALEX_NOVEMBER.diversifiers });
      const T = at(NOW, () => T_of(plan));
      expect(T.drawing).toBe(true);
      expect(T.held, way + ': no test on what is held set beside the plan').toBeNull();
      expect([T.settings.equityMin, T.settings.bondMin, T.settings.cashTarget, T.settings.diversifierStart]).toEqual([SHARES, ALEX_NOVEMBER.bonds, ALEX_NOVEMBER.cash, ALEX_NOVEMBER.diversifiers]);
      const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
      expect(R.doc.querySelector('[data-rv="held"]'), way).toBeNull();
      expect(R.text).not.toContain('differs');
    }
  }, 600_000);
});

describe('2. This period reads the one test today: its count is the Review\'s', () => {
  for (const [name, planOf] of [['Alex on Pots & Valves', () => alexPlan('pots-and-valves')], ['Alex on Buckets in order', () => alexPlan('buckets-in-order')],
    ['Jo on the ladder with rotation', () => asRead(JSON.parse(readFileSync('tests/fixtures/one-answer/jo-locked-part-year.json', 'utf8')), NOW)]]) {
    it(name + ': on what is held, the same sentence and count as the Review', async () => {
      const plan = planOf();
      expect(T_of(plan).held).toBeTruthy();
      const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
      const P = await thisPeriodPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
      expect(P.tp.onHeld).toBe(true);
      expect(P.tp.lasts.full).toBe(R.rv.lasts.full);
      expect(P.tp.lasts.futures).toBe(R.rv.lasts.futures);
      const lead = R.doc.querySelector('[data-rv-lasts="1"]').textContent.trim();
      expect(lead).toMatch(/^On what you hold today, to age /);
      expect(P.text).toContain(lead);
      // and the record before is the Review's
      expect(P.tp.compare.record).toEqual(R.rv.compare.record);
    }, 600_000);
  }
});

describe('3. the record before, on a plan tested on what is held', () => {
  it('Alex\'s October matched the plan\'s pots, so that day\'s test was the plan\'s own: the row is that figure, never missing', async () => {
    const plan = alexPlan();
    const then = new Date(2026, 9, 15, 12, 0, 0);
    const dt = plan.decisionTool;
    const sc0 = { ...plan, decisionTool: { ...dt, history: dt.history.filter((h) => String(h.date).slice(0, 7) <= '2026-10') } };
    const T0 = T_of(sc0, then);
    expect(T0.drawing).toBe(true);
    expect(T0.held).toBeNull();
    const own = fromHereOf(...(({ r, p }) => [r, p])(await runOf(T0.settings, { now: then.toISOString() })));
    expect(await recordBeforeHeldOf(plan, [plan], runOf)).toEqual({ chance: own.chance, month: '2026-10' });
    const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(R.text).toContain('At your record for October 2026');
  }, 600_000);
});

describe('4. a count of one future is said as one', () => {
  const d = (full, short) => ({ futures: full + short, full, short, years: 29 });
  it('"1 pays", "1 falls"; every other number as before', () => {
    expect(countSentenceOf(d(119, 1))).toBe('Of 120 futures, 119 pay in full for all 29 years; 1 falls short.');
    expect(countSentenceOf(d(1, 119))).toBe('Of 120 futures, 1 pays in full for all 29 years; 119 fall short.');
    expect(countSentenceOf(d(1, 1))).toBe('Of 2 futures, 1 pays in full for all 29 years; 1 falls short.');
    expect(countSentenceOf(d(983, 17))).toBe('Of 1,000 futures, 983 pay in full for all 29 years; 17 fall short.');
  });
});

describe('5. Alex\'s first tax year, set up as the planner sets it up', () => {
  it('the plan\'s own first step, £27,800 a year: one figure after tax for the year, whether said in this tax year\'s money or at April 2026 prices', async () => {
    const plan = alexPlan();
    const y = plan.decisionTool.taxYears['26/27'];
    expect(y.yearSetupComplete).toBe(true);
    expect(y.confirmedSalary).toBe(27800);
    expect(y.planSaid).toBe(27800);
    const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
    const t = R.text;
    const a = /this year's income step is £[\d,]+ a month before tax and (£[\d,]+) a month after tax/.exec(t);
    const b = /This year's income step is £27,800 a year before tax, (£[\d,]+) a month after tax, at April 2026 prices/.exec(t);
    expect(a && b).toBeTruthy();
    expect(a[1]).toBe(b[1]);
    expect(t).not.toContain('£28,662');
  }, 600_000);

  it('the fixtures are what buildAlex makes today', () => {
    // (7.36.0, not-fixed item 3) a document locked today says the State Pension's age on its saved day ("65 and 8 months") where
    // the fixtures, locked before, say the age reached in its tax year: words only, read here as the code before said them
    const asBefore = (plan) => spDayAgeAsBefore(plan, JO_OPEN)(JSON.parse(JSON.stringify(plan)));
    expect(JSON.parse(readFileSync(ALEX_FILE, 'utf8'))).toEqual(asBefore(buildAlex()));
    expect(JSON.parse(readFileSync(ALEX_BUCKETS_FILE, 'utf8'))).toEqual(asBefore(buildAlex({ way: 'buckets-in-order' })));
  }, 120_000);
});

describe('nothing stored moves', () => {
  it('the engine and the saved-plan versions', () => {
    expect(ENGINE_VERSION).toBe('6.44.0');
    expect(SCHEMA_VERSION).toBe(4);
    expect(pounds(WHOLE)).toBe('£213,400');
  });
});

describe('7.35.0, the plan\'s side to the pound; History\'s surplus; the words for a record that keeps its gold and trend', () => {
  it('the copy a test from today runs: its pots sum to the pension it starts on, the rounding in the largest pot', () => {
    const s = { strategyId: 'pots-and-valves', equityMin: 1, bondMin: 1, cashTarget: 1, diversifierStart: 0, strategyParams: {} };
    const c = trySettingsOf(s, { pot: 1000, isa: 0 });
    expect(c.equityMin + c.bondMin + c.cashTarget).toBe(1000);
    expect(c.strategyParams.sippTotal).toBe(1000);
    const d = trySettingsOf({ ...s, equityMin: 5, bondMin: 3, cashTarget: 1, diversifierStart: 1 }, { pot: 213400, isa: 0 });
    expect(d.equityMin + d.bondMin + d.cashTarget + d.diversifierStart).toBe(213400);
    expect([d.bondMin, d.cashTarget, d.diversifierStart]).toEqual([64020, 21340, 21340]);
  });

  it('Alex\'s Review: the plan\'s side sums to £213,400, the pension its test starts on, in the table and the sentence', async () => {
    for (const way of ['pots-and-valves', 'buckets-in-order']) {
      const plan = alexPlan(way);
      const T = T_of(plan);
      const r = T.run;
      expect(r.equityMin + r.bondMin + r.cashTarget + r.diversifierStart, way).toBe(WHOLE);
      expect(T.held.V.plan.total).toBe(WHOLE);
      const R = await reviewPage(plan, { now: NOW, mcRuns: MC, stride: STRIDE });
      const tot = R.doc.querySelector('[data-rv="held"] tr.rv-total');
      expect([...tot.querySelectorAll('td')].map((td) => td.textContent.trim())).toEqual(['Total', '£213,400', '£213,400']);
      expect(R.text).toContain('Today your plan holds your pension as its own test reads it, £213,400, split into its pots');
    }
  }, 600_000);

  it('History\'s surplus and its downloads read the whole pension through the one reader, never the stored total', () => {
    const at = html.indexOf('<label>Surplus</label>');
    expect(at).toBeGreaterThan(0);
    const block = html.slice(at, at + 400);
    expect(block).toContain('recordPensionOf(h) - (h.adjEquity || 0) - (h.adjBond || 0) - (h.adjCash || 0)');
    expect(block).not.toContain('h.total');
    expect(html).not.toMatch(/r0\(h\.total\)/);
  });

  it('the strip: a record that keeps its classes is never said not to keep the gold and trend; an older record says when it was made', () => {
    const doc = { timing: { firstTaxYear: 2026, mode: 'retired' }, strategy: { id: 'pots-and-valves', r: { cones: { wealth: { p10: [200000, 190000], p50: [200000, 195000], p90: [200000, 205000] } } } },
      pots: { sipp: 200000, isa: 0, gia: 0, allocation: { diversifierStart: 9000 } }, timeline: [{ y: 0, gross: 20000, sp: 0, other: 0, lumpIn: [] }, { y: 1, gross: 20000, sp: 0, other: 0, lumpIn: [] }] };
    const today = new Date(2026, 10, 20, 12);
    const old = whereAmI(doc, { today, history: [rec('2026-11', { equity: 150000, bond: 30000, cash: 12000, byClass: false })] });
    expect(old.pot.missing).toEqual(['diversifiers']);
    expect(whereAmIPotText(old.pot)).toContain('your monthly record was made before records kept their value');
    expect(whereAmIPotText(old.pot)).not.toContain('the monthly record does not keep their value');
    // a record that keeps its classes and held no gold and trend: nothing missing, no such words
    const none = whereAmI(doc, { today, history: [rec('2026-11', { equity: 150000, bond: 30000, cash: 12000, other: 0 })] });
    expect(none.pot.missing).toEqual([]);
    expect(whereAmIPotText(none.pot)).not.toMatch(/record (was made before records kept|does not keep) their value/);
    const own = whereAmI(doc, { today, history: [rec('2026-11', { equity: 150000, bond: 30000, cash: 12000, other: 9000 })] });
    expect(own.pot.missing).toEqual([]);
    expect(own.pot.pension).toBe(201000);
  });
});

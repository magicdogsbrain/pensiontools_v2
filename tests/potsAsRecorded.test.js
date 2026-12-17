/**
 * The pots as last recorded (7.25.1): ONE reader (PlanDocument.potsAsRecorded, read through PlanReading.potsAsRecordedFor)
 * that needs no plan document. The Review's figures, This period's lead and every test "from today's figures" (tryStartOf,
 * which From here and the tries read) start from it.
 *
 *   1. Nothing moves where it already worked: on every made-up locked plan with records whose plan document read its
 *      records, the Review's figures, tryStartOf and tryPotFromRecord are what the document's own reading gave.
 *   2. The identity: the same plans with their plan document taken away, and separately only its wealth cones, give the same
 *      pots, source and month on all three readers.
 *   3. The ways of drawing: the test from today's figures runs on the same copy of the plan with and without a document.
 *   4. The words: a made-up locked plan with no plan document and three recorded months (Kim, 66), read as text on the
 *      Review, This period and From here; no records; records with no pot figure; a plan not locked.
 * Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './helpers/upToDateSeed.js';
import { whereAmIFor, potsAsRecordedFor } from '../src/services/PlanReading.js';
import { measureDocOf, bandMeasure } from '../src/services/PlanDocument.js';
import { monthRecordCandidates, heldCandidate, newestPart } from '../src/services/DrawingPot.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { tryStartOf, tryPotFromRecord } from '../src/answers/plan/lasts.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { reviewRunsOf, lastsFromWords } from '../src/ui/periodRuns.js';
import { figuresLead, sectionsOf, PLAN_FIGURES_WHY } from '../src/ui/reviewView.js';
import { fromHereStartOf } from '../src/services/FromHere.js';
import { fromHereStartWords } from '../src/ui/fromHereUi.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { installReview } from '../src/ui/reviewUi.js';
import { installThisPeriod } from '../src/ui/thisPeriodUi.js';
import { getStressSettings } from '../src/storage/StressRepository.js';

const NOW = new Date(2026, 11, 12, 12, 0, 0);
const TODAY = '2026-12-12';
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
/** A stored plan as the account holds it once brought up to date, then as every read path upgrades it in memory. */
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, NOW), { now: NOW }).scenario;
const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const hasRecords = (p) => Array.isArray(p.decisionTool && p.decisionTool.history) && p.decisionTool.history.length > 0;
const copy = (x) => JSON.parse(JSON.stringify(x));

/** Every made-up locked plan with records under tests/: the plan corpus, the stored shapes, the walks' households. */
function lockedWithRecords() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x))) out.push({ name: 'corpus ' + f, raw: read(join(plans, f)) });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4)) out.push({ name: 'stored ' + f, raw: { id: f.replace(/\.json$/, ''), ...read(join(v4, f)) } });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk)) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.decisionTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, raw: p }); });
  }
  const cases = out.map((x) => ({ ...x, plan: asRead(x.raw) })).filter((x) => isLocked(x.plan) && hasRecords(x.plan));
  // no made-up plan on the ladder + rotation has records: the full ladder's, its way changed in the settings and the document alike
  const ladder = cases.find((x) => x.name === 'corpus 03-gilt-ladder-locked.json');
  if (ladder) {
    const q = copy(ladder.plan);
    q.stressTool.settings.strategyId = 'gilt-rotation';
    q.planDocument.strategy.id = 'gilt-rotation';
    cases.push({ name: 'corpus 03-gilt-ladder-locked.json, as the ladder + rotation', plan: q });
  }
  return cases;
}
const CASES = lockedWithRecords();

const withoutDoc = (p) => { const q = copy(p); delete q.planDocument; return q; };
const withoutCones = (p) => { const q = copy(p); if (q.planDocument && q.planDocument.strategy && q.planDocument.strategy.r && q.planDocument.strategy.r.cones) delete q.planDocument.strategy.r.cones.wealth; return q; };

/** What the three readers give: the Review's (and This period's) figures, the start of every test from today, the try's record. */
function readersOf(plan) {
  const ctx = contextFor(plan, { now: NOW, plans: [plan] });
  const s = lastsInputOf(plan, ctx).settings;
  const base = reviewBaseOf(plan, ctx, { settings: s });
  const P = potsAsRecordedFor(plan, { now: NOW });
  return {
    figures: base.figures, lead: figuresLead(base),
    start: tryStartOf(plan, { today: TODAY }), rec: tryPotFromRecord(plan, { today: TODAY }),
    pots: { source: P.source, asOf: P.asOf, parts: P.parts.map((x) => ({ ...x, value: Math.round(x.value) })), missing: P.missing }
  };
}

describe('the corpus holds what the identity test needs', () => {
  it('locked plans with records, with a plan document and wealth cones, on each way of drawing in it', () => {
    const withCones = CASES.filter((c) => c.plan.planDocument && c.plan.planDocument.strategy && c.plan.planDocument.strategy.r && c.plan.planDocument.strategy.r.cones && c.plan.planDocument.strategy.r.cones.wealth);
    expect(withCones.length).toBeGreaterThanOrEqual(8);
    const ways = new Set(withCones.map((c) => c.plan.planDocument.strategy.id));
    for (const id of ['full-il-gilt', 'gilt-rotation', 'pots-and-valves', 'buckets-in-order']) expect(ways.has(id), id).toBe(true);
    // and the document's own reading reads their records (the "nothing moves" checks below are not empty)
    const read = withCones.filter((c) => { const w = whereAmIFor(c.plan, { now: NOW }); return w && w.pot && (w.pot.parts || []).some((x) => x.key === 'pension' && x.source); });
    expect(read.length).toBeGreaterThanOrEqual(8);
  });
});

/**
 * What the three readers gave on 7.25.0 for each of these plans on the same day (tests/fixtures/potsAsRecorded-before.json,
 * written by that release's code from these same made-up plans): the strip's pot parts, the Review's figures and lead, the
 * start of the tests from today, the try's record and the words for where the test starts.
 */
const BEFORE = read('tests/fixtures/potsAsRecorded-before.json');

describe('nothing moves where it already worked: on every plan whose document read its records, 7.25.0\'s figures and words', () => {
  it('every plan here was read on 7.25.0 too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
  for (const c of CASES) {
    it(c.name, () => {
      const was = BEFORE[c.name];
      const w = whereAmIFor(c.plan, { now: NOW });
      const R = readersOf(c.plan);
      const start = tryStartOf(c.plan, { today: TODAY });
      const now = { whereParts: w && w.pot ? w.pot.parts : null, figures: R.figures, lead: R.lead, start: { pot: start.pot, isa: start.isa }, rec: R.rec, from: lastsFromWords(start) };
      if (!(was.whereParts || []).some((x) => x.key === 'pension' && x.source)) {
        // the document's reading did not read the records (no document): a case this release fixes — read now
        expect(was.lead).toMatch(/^No pot has been recorded since the plan was locked/);
        expect(now.figures.from).toBe('record');
        expect(now.rec).toBeTruthy();
        return;
      }
      expect(JSON.parse(JSON.stringify(now))).toEqual(was);
      // and the strip's parts are the one reader's, figure for figure
      expect(R.pots.parts).toEqual(w.pot.parts.map((x) => ({ ...x })));
    });
  }
});

describe('the identity: with the plan document taken away, and with only its wealth cones taken away, the same pots, source and month', () => {
  for (const c of CASES) {
    it(c.name, () => {
      const R = readersOf(c.plan);
      for (const [what, q] of [['no plan document', withoutDoc(c.plan)], ['no wealth cones', withoutCones(c.plan)]]) {
        const S = readersOf(q);
        expect(S.pots, what).toEqual(R.pots);
        expect(S.rec, what).toEqual(R.rec);
        expect({ pot: S.start.pot, isa: S.start.isa }, what).toEqual({ pot: R.start.pot, isa: R.start.isa });
        expect(S.figures.pots, what).toEqual(R.figures.pots);
        expect([S.figures.from, S.figures.month, S.lead], what).toEqual([R.figures.from, R.figures.month, R.lead]);
      }
      // every one of these plans has records: no page says the old sentence
      expect(R.lead || '').not.toMatch(/No pot has been recorded since the plan was locked/);
    });
  }
  it('the accounts a plan counts, read from its settings, are the ones its document counts', () => {
    for (const c of CASES.filter((x) => x.plan.planDocument && x.plan.planDocument.timing)) {
      const s = lastsInputOf(c.plan, contextFor(c.plan, { now: NOW, plans: [c.plan] })).settings;
      const m = measureDocOf(s, NOW);
      const d = c.plan.planDocument;
      expect(m.timing.firstTaxYear, c.name).toBe(+d.timing.firstTaxYear);
      for (const y of [0, 1, 5, 10]) expect(bandMeasure(m, { planYear: y }), c.name + ' year ' + y).toEqual(bandMeasure(d, { planYear: y }));
    }
  });
});

// ---- Kim, 66: locked by her first monthly record, no plan document, three months recorded -----------------------------

/** A made-up plan as the planner writes it when the first monthly record locks it: no plan document. */
function kim({ way = 'pots-and-valves', months = true, locked = true, pots = true } = {}) {
  const settings = {
    ...getStressSettings(), configured: true, strategyId: way, currentAge: 66, currentAgeAsOf: '2026-12-01', shapeAgeNow: 66, retired: true, firstTaxYear: 2026,
    equityMin: 260000, bondMin: 80000, cashTarget: 20000, isaBalance: 30000, baseSalary: 26000, duration: 30, statePension: 11973, statePensionYear: 0
  };
  if (way === 'full-il-gilt' || way === 'gilt-rotation') settings.strategyParams = { sippTotal: 360000, isaTotal: 30000, cashYears: 2 };
  const rec = (date, equity, bond, cash, isaBalance) => ({ date, taxYear: '26/27', yearNum: 0, equity, bond, cash, total: equity + bond + cash, isaBalance, sipp: 1800, isa: 0, monthlyNet: 1650, monthlyTax: 150 });
  const history = months ? [rec('2026-09', 262000, 79500, 19000, 30400), rec('2026-10', 255000, 79800, 18200, 30500), rec('2026-11', 268000, 80100, 17400, 30800)] : [];
  // records that hold no pot figure (none the planner writes: a record without its month or its pots, as an old import might hold)
  if (!pots) for (const h of history) { delete h.equity; delete h.bond; delete h.cash; delete h.total; delete h.isaBalance; delete h.date; }
  return asRead({
    id: 'kim-plan', name: 'Kim', planDetails: { name: 'Kim' }, enabledTools: { stress: true, decision: true, budget: true }, createdAt: '2026-08-01T10:00:00.000Z', lastModified: '2026-11-30T10:00:00.000Z',
    stressTool: { settings }, decisionTool: { settings: { locked, ...(locked ? { lockedAt: '2026-09-15T10:00:00.000Z' } : {}) }, history }, budgetTool: null
  });
}

const fakeEngine = () => async (type, payload) => {
  if (type === 'stressRow') return { na: true };
  if (type !== 'strategy') throw new Error('not in this test: ' + type);
  const p = enginePlanOf({ settings: payload.settings, now: payload.now || NOW.toISOString() });
  p.mcRuns = 60; p.stride = 24;
  return { p, r: stressTestStrategy(payload.strategyId, p) };
};

/** The Review and This period installed on one made-up page with a fake worker running the real engine (fewer futures). */
async function pagesOf(plan) {
  const dom = new JSDOM('<div id="reviewBody"></div><div id="thisPeriod" hidden></div>');
  const win = dom.window, doc = win.document;
  const deps = {
    flushSettings: async () => {}, getActiveScenarioAsync: async () => plan, listScenariosAsync: async () => [plan], todayOf: () => NOW,
    strategyPlanFor: (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = 60; p.stride = 24; return p; },
    runInWorker: fakeEngine(), stressTestStrategy, names: {}, switchToTab: () => {}, showToast: () => {}
  };
  installReview(win, doc, deps);
  installThisPeriod(win, doc, deps);
  await win.loadThisPeriodUI();
  const tp = win._thisPeriodState();
  const thisPeriod = doc.getElementById('thisPeriod').textContent.replace(/\s+/g, ' ');
  await win.loadReviewUI();
  const review = doc.getElementById('reviewBody').textContent.replace(/\s+/g, ' ');
  return { tp, rv: win._reviewState(), review, thisPeriod };
}

/** From here's note over its boxes, as the page fills it (fromHereUi resetFromHereUI). */
function fromHereNote(plan) {
  const ctx = contextFor(plan, { now: NOW, plans: [plan] });
  const s = lastsInputOf(plan, ctx).settings;
  const start = tryStartOf(plan, { today: TODAY });
  const at = fromHereStartOf(s, start, (x) => enginePlanOf({ settings: x, now: NOW.toISOString() }));
  return { start, at, note: fromHereStartWords({ rec: start.rec, atStop: null, startAge: at.startAge, yearsLeft: at.yearsLeft }) };
}

describe('Kim: a locked plan with no plan document and three recorded months, read as text', () => {
  it('the one reader reads November\'s record: the pension from its pots, the ISA it holds', () => {
    const plan = kim();
    expect(plan.planDocument).toBeUndefined();
    expect(whereAmIFor(plan, { now: NOW })).toBeNull();   // no document: no strip, no range
    const P = potsAsRecordedFor(plan, { now: NOW });
    expect(P.document).toBe(false);
    expect([P.source, P.asOf, P.pension]).toEqual(['record', '2026-11', 268000 + 80100 + 17400]);
    expect(P.parts.map((x) => [x.key, Math.round(x.value), x.source, x.asOf])).toEqual([['pension', 365500, 'record', '2026-11'], ['isa', 30800, 'record', '2026-11']]);
  });

  it('the Review says where its figures are from, and its test runs from them', async () => {
    const { rv, review } = await pagesOf(kim());
    expect(rv.figures.from).toBe('record');
    expect(rv.figures.total).toBe(365500 + 30800);
    expect(review).toContain('Your figures are from your record for November 2026: £396,300 in all.');
    expect(review).not.toMatch(/No pot has been recorded since the plan was locked/);
    expect(review).not.toMatch(/within the range the plan expected|the range the plan expected/);   // no document: that line is absent
    expect(rv.lastsFrom).toBe('your record for November 2026');
    expect(review).toContain('on your record for November 2026');
  }, 120000);

  it('This period\'s lead says the test ran from those figures', async () => {
    const { tp, thisPeriod } = await pagesOf(kim());
    expect(tp.lastsState).toBe('done');
    expect(tp.lastsFrom).toBe('your record for November 2026');
    expect(thisPeriod).toContain('on your record for November 2026');
    expect(thisPeriod).toContain('Your figures are from your record for November 2026: £396,300 in all.');
    expect(thisPeriod).not.toMatch(/No pot has been recorded since the plan was locked/);
  }, 120000);

  it('From here starts from the record, seen from today, and says so', () => {
    const { start, at, note } = fromHereNote(kim());
    expect([start.pot, start.isa]).toEqual([365500, 30800]);
    expect(at.today).toBe(true);
    expect(note).toBe('The pension starts as last recorded (November 2026). From age ' + at.startAge + ', the plan has ' + at.yearsLeft + ' years left, to age ' + (at.startAge + at.yearsLeft) + '.');
  });
});

describe('the cases where records went unread, each read now', () => {
  const read = (plan) => {
    const ctx = contextFor(plan, { now: NOW, plans: [plan] });
    const base = reviewBaseOf(plan, ctx, { settings: lastsInputOf(plan, ctx).settings });
    return { from: base.figures.from, month: base.figures.month, lead: figuresLead(base), rec: tryPotFromRecord(plan, { today: TODAY }) };
  };
  const cones = { p10: [380000, 370000, 360000], p50: [396000, 400000, 404000], p90: [410000, 430000, 450000] };
  const doc = (extra) => ({ version: 3, lockedAt: '2026-09-15T10:00:00.000Z', engineVersion: '6.42.0', strategy: { id: 'pots-and-valves', r: { cones: { wealth: cones } } }, pots: { sipp: 360000, isa: 30000, gia: 0, isaPolicy: null, allocation: { diversifierStart: 0 } }, timeline: [], ...extra });
  it('a plan locked by its first monthly record, with no plan document', () => {
    const r = read(kim());
    expect([r.from, r.month, r.rec && r.rec.pension.month]).toEqual(['record', '2026-11', 'November 2026']);
  });
  it('a plan document with no wealth cones', () => {
    const plan = kim();
    plan.planDocument = doc({ timing: { mode: 'retired', firstTaxYear: 2026 }, strategy: { id: 'pots-and-valves', r: null } });
    const w = whereAmIFor(plan, { now: NOW });
    expect(w && w.pot).toBeNull();   // the document's reading needs the cones
    const r = read(plan);
    expect([r.from, r.month, r.rec && r.rec.pension.month]).toEqual(['record', '2026-11', 'November 2026']);
  });
  it('a plan document with no timing (none is read from it)', () => {
    const plan = kim();
    plan.planDocument = doc({});
    expect(whereAmIFor(plan, { now: NOW })).toBeNull();
    const r = read(plan);
    expect([r.from, r.month]).toEqual(['record', '2026-11']);
  });
  it('a plan locked while still saving, now drawing, whose latest record is from before its first tax year', () => {
    const plan = kim();
    plan.planDocument = doc({ timing: { mode: 'future', firstTaxYear: 2026 } });
    for (const h of plan.decisionTool.history) { h.date = String(+h.date.slice(0, 4)) + '-0' + (+h.date.slice(5, 7) - 8); h.taxYear = '25/26'; }   // January to March 2026
    const w = whereAmIFor(plan, { now: NOW });
    expect(w && w.pot).toBeNull();   // the document's reading took a record before the start for a saver's
    const r = read(plan);
    expect([r.from, r.month, r.rec && r.rec.pension.month]).toEqual(['record', '2026-03', 'March 2026']);
  });
  it('a plan still saving before its start: its pots stay the saver\'s (no test from today is seen from a record)', () => {
    const plan = kim();
    plan.planDocument = doc({ timing: { mode: 'future', firstTaxYear: 2028 } });
    const P = potsAsRecordedFor(plan, { now: NOW });
    expect(P.beforeStart).toBe(true);
    expect(tryPotFromRecord(plan, { today: TODAY })).toBeNull();
  });
});

describe('the words are true in every case', () => {
  it('no records: "There are no records yet…", as before', () => {
    const plan = kim({ months: false });
    const base = reviewBaseOf(plan, contextFor(plan, { now: NOW, plans: [plan] }), { settings: lastsInputOf(plan, contextFor(plan, { now: NOW, plans: [plan] })).settings });
    expect(base.figures.from).toBe('plan');
    expect(figuresLead(base)).toMatch(/^There are no records yet, so these are the plan's own starting figures: £\d/);
  });
  it('records that hold no pot figure: said so, never "since the plan was locked"', () => {
    const plan = kim({ pots: false });
    expect(potsAsRecordedFor(plan, { now: NOW }).source).toBeNull();
    const ctx = contextFor(plan, { now: NOW, plans: [plan] });
    const base = reviewBaseOf(plan, ctx, { settings: lastsInputOf(plan, ctx).settings });
    expect(base.figures.why).toBe('noPots');
    expect(figuresLead(base)).toMatch(/^Your records hold no pot figures, so these are the plan's own starting figures: £\d/);
  });
  // (7.26.0, on purpose) a plan that has stopped and is not locked is read from what is held: its newest record, said where
  // from, never "the plan's own starting figures" (until 7.26.0 it said "Your plan is not locked, so these are the plan's own")
  it('a plan not locked that has stopped: what is held, November\'s record, and the words say where from', () => {
    const plan = kim({ locked: false });
    const ctx = contextFor(plan, { now: NOW, plans: [plan] });
    const base = reviewBaseOf(plan, ctx, { settings: lastsInputOf(plan, ctx).settings });
    expect(base.figures.from).toBe('held');
    expect(base.figures.pots.map((x) => [x.key, x.value])).toEqual([['pension', 365500], ['isa', 30800]]);
    expect(tryPotFromRecord(plan, { today: TODAY })).toBeNull();   // a try on a plan not locked starts from its settings as read: the same figures
    expect(tryStartOf(plan, { today: TODAY })).toMatchObject({ pot: 365500, isa: 30800 });
    expect(figuresLead(base)).toBe('Your figures are what you hold, from your record for November 2026: £396,300 in all.');
    expect(figuresLead(base)).not.toMatch(/not locked/);
  });
  it('no lead in any case says the old sentence', () => {
    for (const w of Object.values(PLAN_FIGURES_WHY)) expect(w).not.toMatch(/since the plan was locked/);
    expect(readFileSync('src/ui/reviewView.js', 'utf8')).not.toMatch(/No pot has been recorded since the plan was locked/);
  });
  it('the Review\'s "Where you are now" table names the record\'s month for each pot', () => {
    const plan = kim();
    const ctx = contextFor(plan, { now: NOW, plans: [plan] });
    const base = reviewBaseOf(plan, ctx, { settings: lastsInputOf(plan, ctx).settings });
    const where = sectionsOf({ ...base, lastsState: 'working', levels: [], hurts: [], choices: [] }).find((x) => x.id === 'where');
    const text = new JSDOM(where.html).window.document.body.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('Pension£365,500November 2026');
    expect(text).toContain('ISA£30,800November 2026');
  });
});

// ---- each way of drawing: the test from today's figures with a recorded pot, with and without a document -------------

describe('each way of drawing: the test from today runs on the same copy of the plan with and without a document', () => {
  const runCopyOf = (plan) => {
    const ctx = contextFor(plan, { now: NOW, plans: [plan] });
    const s = lastsInputOf(plan, ctx).settings;
    const start = tryStartOf(plan, { today: TODAY });
    const { box, settings } = reviewRunsOf(s, start, (x) => enginePlanOf({ settings: x, now: NOW.toISOString() }));
    return { start, box, settings, from: lastsFromWords(start) };
  };
  for (const c of CASES.filter((x) => x.plan.planDocument)) {
    it(c.name + ' (' + c.plan.planDocument.strategy.id + ')', () => {
      const a = runCopyOf(c.plan), b = runCopyOf(withoutDoc(c.plan)), k = runCopyOf(withoutCones(c.plan));
      expect(JSON.stringify(b.box)).toBe(JSON.stringify(a.box));
      expect(JSON.stringify(b.settings)).toBe(JSON.stringify(a.settings));
      expect(JSON.stringify(k.settings)).toBe(JSON.stringify(a.settings));
      expect(b.from).toBe(a.from);
    });
  }
  for (const way of ['gilt-rotation', 'full-il-gilt', 'pots-and-valves', 'buckets-in-order']) {
    it('Kim on ' + way + ', no document: the record\'s pension and ISA, seen from today', () => {
      const r = runCopyOf(kim({ way }));
      expect([r.box.pot, r.box.isa, r.box.today]).toEqual([365500, 30800, true]);
      expect(r.settings.potsAsOf).toBe('today');
      expect(r.settings.strategyId).toBe(way);
      expect(r.settings.strategyParams.sippTotal).toBe(365500);
      expect(r.from).toBe('your record for November 2026');
    });
  }
});

// ---- the rule: dated candidates, the newest dated figure wins -----------------------------------------------------------

describe('the pots as last recorded are read from dated candidates by one rule', () => {
  const rec = (date, equity, extra = {}) => ({ date, taxYear: '26/27', equity, bond: 0, cash: 0, ...extra });
  it('the newest dated figure wins; a figure with no date loses to any dated one; a tie goes where it is told', () => {
    const C = [{ from: 'record', asOf: '2026-10', parts: { pension: { value: 1 } } }, { from: 'holdings', asOf: '2026-11-02', parts: { pension: { value: 2 } } }];
    expect(newestPart(C, 'pension', 'record').value).toBe(2);
    const tie = [{ from: 'record', asOf: '2026-11', parts: { isa: { value: 1 } } }, { from: 'holdings', asOf: '2026-11-30', parts: { isa: { value: 2 } } }];
    expect(newestPart(tie, 'isa', 'holdings').value).toBe(2);
    expect(newestPart(tie, 'isa', 'record').value).toBe(1);
    const undated = [{ from: 'record', asOf: '2020-01', parts: { pension: { value: 1 } } }, { from: 'holdings', asOf: null, parts: { pension: { value: 2 } } }];
    expect(newestPart(undated, 'pension', 'holdings').value).toBe(1);
    expect(newestPart([undated[1]], 'pension', 'record').value).toBe(2);
    expect(newestPart(C, 'gia', 'record')).toBeNull();
  });
  it('the month records: the pot record (a batch dated from its first month) with its pension by class and taxable account, and the newest typed ISA', () => {
    const h = [rec('2026-08', 100, { gia: 5000, isaBalance: 9000 }), rec('2026-09', 200, { byClass: { shares: 200, bonds: 0, cash: 0, other: 30 } }), rec('2026-10', 200, { byClass: { shares: 200, bonds: 0, cash: 0, other: 30 } })];
    const c = monthRecordCandidates(h);
    expect(c.map((x) => [x.from, x.asOf, Object.keys(x.parts)])).toEqual([['record', '2026-09', ['pension']], ['record', '2026-08', ['isa']]]);
    // (7.35.0) the gold and trend a record keeps are part of its pension (DrawingPot.recordPensionOf), said as `sleeveIn`
    expect(c[0].parts.pension).toEqual({ value: 230, byClass: { shares: 200, bonds: 0, cash: 0, other: 30 }, sleeveIn: 30 });
  });
  it('What you hold: the plan\'s statement when it has been brought up to date; the saved list on a plan that has not', () => {
    const held = { asOf: '2026-11-20', from: 'saved-list', pension: { shares: 300000, bonds: 50000, cash: 10000, other: 5000 }, isa: { shares: 20000, bonds: 0, cash: 0, other: 0 }, taxable: null, all: {}, lines: 3, ladderYears: null };
    const h = heldCandidate({ held, holdings: null });
    expect(h.asOf).toBe('2026-11-20');
    expect([h.parts.pension.value, h.parts.diversifiers.value, h.parts.isa.value, h.parts.gia]).toEqual([365000, 5000, 20000, undefined]);
    expect(heldCandidate({ held: null, holdings: { updatedAt: '2026-11-20', lines: [{ wrapper: 'SIPP', value: 1 }] } })).toBeNull();   // brought up to date, nothing stated
    const list = heldCandidate({ holdings: { updatedAt: '2026-11-20', lines: [{ wrapper: 'SIPP', value: 365000 }, { wrapper: 'ISA', value: 20000 }] } });
    expect([list.parts.pension.value, list.parts.pension.asOf, list.parts.isa.value]).toEqual([365000, '2026-11-20', 20000]);
  });
  it('Kim\'s statement of what she holds, newer than her November record, wins: her figures are what she holds', () => {
    const plan = kim();
    plan.heldNow = { asOf: '2026-12-05', writtenAt: '2026-12-05T10:00:00.000Z', from: 'saved-list', pension: { shares: 270000, bonds: 80000, cash: 16000, other: 0 }, isa: { shares: 31000, bonds: 0, cash: 0, other: 0 }, taxable: null, all: {}, lines: 4, ladderYears: null };
    const P = potsAsRecordedFor(plan, { now: NOW });
    expect(P.parts.map((x) => [x.key, Math.round(x.value), x.source, x.asOf])).toEqual([['pension', 366000, 'holdings', '2026-12-05'], ['isa', 31000, 'holdings', '2026-12-05']]);
    expect(tryPotFromRecord(plan, { today: TODAY }).pension).toEqual({ value: 366000, source: 'hold', month: 'December 2026' });
  });
});

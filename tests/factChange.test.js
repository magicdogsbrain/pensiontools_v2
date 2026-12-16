/**
 * A fact put right on a locked plan, without unlocking it (services/FactChange.js): one dated, logged write that the lock guard
 * (services/LockedPlanGuard.js lockedPlanWriteRefusal) lets through, and nothing else with it; the Review's words for a
 * final-salary pension already being paid, and its notice when the plan's own records count income the plan says has not
 * started (services/FactReview.js). Made-up plans only, built for these tests (tests/fixtures/plans/build.mjs): Jo, a locked
 * gilt ladder with rotation whose final-salary pension is stored as starting next tax year though her records count it; Sam,
 * a locked Pots & Valves plan with last year's State Pension forecast; Pat, locked Buckets in order with an inheritance due.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { FACT_KINDS, FACT_KEYS, FACT_LOG, KIND_ORDER, factChangePatch, factLogOf, lockFactLogOf, loggedFactOf, dbInPaymentOf, factChangesSince, factPutRightSinceDocument } from '../src/services/FactChange.js';
import { CHANGE_KEYS, LOG_ROOT, wayChangePatch } from '../src/services/WayChange.js';
import { lockedPlanWriteRefusal, writeNeedsGuard, changedKeys, LOCKED_BOOKKEEPING } from '../src/services/LockedPlanGuard.js';
import { TIMING_PIN_KEYS } from '../src/services/PlanTiming.js';
import { recordsAheadOfPlanOf, noticeWords, inPaymentWords } from '../src/services/FactReview.js';
import { applyPatch } from '../src/answers/plan/about.js';
import { getDefaultStressSettings } from '../src/storage/stressDefaults.js';
import { decisionSettingsChecksum } from '../src/services/PlanCommit.js';
import { reviewBaseOf, LEVELS } from '../src/services/Review.js';
import { reviewHtml } from '../src/ui/reviewView.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { statePensionOf } from '../src/reading/statePension.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { valuesOf, draftOf, factLinesOf, factCardHtml, factChangesListHtml, changeSentence } from '../src/ui/factChangeView.js';
import { unlockPatch } from '../src/answers/plan/lock.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { reviewRunsOf } from '../src/ui/periodRuns.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { dayKeyOf } from '../src/reading/clock.js';
import { overTheYearsOf } from '../src/services/OverTheYears.js';
import { overTheYearsHtml } from '../src/ui/overTheYearsView.js';
import { changesOf } from '../src/services/WayChange.js';
import { STRATEGY_NAMES } from '../src/strategies/stressTest.js';

const NOW = new Date(2026, 11, 14, 12, 0, 0);
const AT = '2026-12-14T10:30:00.000Z';
const D = getDefaultStressSettings();
const load = (name) => upgradeScenario(JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')), { now: NOW }).scenario;
const refuse = (plan, data) => lockedPlanWriteRefusal(plan, data, D);
const stressOf = (p) => p.stressTool.settings;
const bytes = (v) => JSON.stringify(v === undefined ? null : v);
const text = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

/** Jo says her final-salary pension is already being paid, through the card's own form and checks. */
function joPaid(jo, at = AT) {
  const v = valuesOf('finalSalary', { ...draftOf('finalSalary', stressOf(jo), { now: NOW }), when: 'paid' }, stressOf(jo), { now: NOW });
  expect(v.problem).toBeUndefined();
  return factChangePatch(jo, { kind: 'finalSalary', values: v.values, at, defaults: D });
}

/** The Review as the page draws it, with the runs filled in (the parts a run fills are not about the facts). */
function reviewOf(plan) {
  const ctx = contextFor(plan, { now: NOW });
  const s = lastsInputOf(plan, ctx).settings;
  const rv = reviewBaseOf(plan, ctx, { settings: s });
  rv.timeline = lifeTimelineOf(plan, { now: ctx.now, settings: s });
  const filled = { ...rv, lastsState: 'done', lastsFrom: 'the plan\'s own figures', lasts: { futures: 1, full: 1, short: false, chance: 100, endAge: 90, startAge: 63, years: 27, timing: { byYear: [], ages: {} }, left: { low: 0, middle: 0, high: 0 } },
    ladder: [], levels: LEVELS.map((l) => ({ ...l, f: 1 })), hurts: [], choices: [] };
  return { rv, s, ctx, html: reviewHtml(filled) };
}

describe('the facts and their keys (pinned)', () => {
  it('four kinds, each with its Stress settings keys', () => {
    expect(KIND_ORDER).toEqual(['finalSalary', 'statePension', 'lumpSums', 'otherIncome']);
    expect(JSON.parse(JSON.stringify(FACT_KINDS))).toEqual({
      finalSalary: ['dbAmount', 'dbStartYear', 'dbStartAge', 'dbIndexation', 'dbInPayment'],
      statePension: ['statePension', 'spWeeklyAmount', 'spStartDate', 'statePensionYear'],
      lumpSums: ['windfalls'],
      otherIncome: ['other', 'extraIncomes']
    });
    expect(FACT_LOG).toBe('factLog');
  });
  it('nothing a person chose is a fact: no key of the way, the mix, the timing, the income, the pots, tax-free cash, the ISA or the charges', () => {
    const chosen = [...CHANGE_KEYS, ...TIMING_PIN_KEYS, ...LOCKED_BOOKKEEPING.stress, 'incomeSteps', 'incomeShape', 'baseSalary', 'targetSchedule', 'duration', 'firstTaxYear', 'shapeAgeNow',
      'currentAge', 'retired', 'retireAge', 'isaBalance', 'isaDrawdownStrategy', 'chargesPct', 'isaGrowth', 'accessMethod', 'ufplsYears', 'ufplsThenPcls', 'taxableStart', 'extraWithdrawals'];
    expect(FACT_KEYS.filter((k) => chosen.includes(k))).toEqual([]);
  });
});

describe('the guard: a fact put right on Jo\'s locked plan', () => {
  const jo = load('facts-jo-final-salary');

  it('the fixture is what it says: locked, months recorded counting other income, the pension stored as starting next tax year, a lump sum due', () => {
    expect(jo.decisionTool.settings.locked).toBe(true);
    expect(stressOf(jo).strategyId).toBe('gilt-rotation');
    expect(jo.decisionTool.history.length).toBeGreaterThan(3);
    expect(jo.decisionTool.history.every((r) => +r.other > 0)).toBe(true);
    expect(stressOf(jo).dbStartYear).toBe(1);
    expect(stressOf(jo).windfalls.length).toBe(1);
  });

  it('accepts the one write: one kind\'s keys and one entry, in the tab and the store\'s rules alike', () => {
    const w = joPaid(jo);
    expect(w.ok).toBe(true);
    expect(Object.keys(w.patch).sort()).toEqual(['factLog', 'stressTool.settings']);
    expect(refuse(jo, w.patch)).toBeNull();
    expect(writeNeedsGuard(jo, w.patch)).toBe(true);
    const after = applyPatch(jo, w.patch);
    expect(factLogOf(after)).toHaveLength(1);
    expect(changedKeys(stressOf(jo), stressOf(after)).every((k) => FACT_KINDS.finalSalary.includes(k))).toBe(true);
    expect(w.entry).toEqual({ at: AT, kind: 'finalSalary', was: { dbAmount: 4080, dbStartYear: 1, dbStartAge: 64, dbIndexation: 'lpi5' }, now: { dbAmount: 4080, dbStartYear: 0, dbStartAge: 63, dbIndexation: 'lpi5', dbInPayment: true } });
    expect(dbInPaymentOf(stressOf(after))).toBe(true);
  });

  it('refuses the fact keys with no entry', () => {
    const { [FACT_LOG]: _l, ...noLog } = joPaid(jo).patch;
    expect(refuse(jo, noLog)).toEqual(expect.arrayContaining(['stress.dbStartYear', 'stress.dbInPayment']));
  });

  it('refuses an entry whose "was" is not the plan as stored (a tab that read the plan earlier)', () => {
    const first = applyPatch(jo, joPaid(jo).patch);
    // the old tab builds "starts at 64" on its own copy, where the plan was already that: nothing to change; it tries the amount
    const stale = factChangePatch(jo, { kind: 'finalSalary', values: { dbAmount: 5000 }, at: '2026-12-15T09:00:00.000Z', defaults: D });
    expect(stale.ok).toBe(true);
    expect(refuse(first, { ...stale.patch, [FACT_LOG]: [...factLogOf(first), stale.entry] })).toContain(FACT_LOG);
    // and an entry that says something other than the write does
    const w = joPaid(jo);
    const lie = { ...w.patch, [FACT_LOG]: [{ ...w.entry, now: { ...w.entry.now, dbAmount: 9999 } }] };
    expect(refuse(jo, lie)).toContain(FACT_LOG);
  });

  it('refuses two kinds in one write', () => {
    const w = joPaid(jo);
    const two = { ...w.patch, 'stressTool.settings': { ...w.patch['stressTool.settings'], spWeeklyAmount: 230 } };
    expect(refuse(jo, two)).toContain('stress.spWeeklyAmount');
  });

  it('refuses any other key riding along: a setting that is not a fact, the plan document, a record, the strategy, the way\'s log', () => {
    const w = joPaid(jo);
    expect(refuse(jo, { ...w.patch, 'stressTool.settings': { ...w.patch['stressTool.settings'], baseSalary: 40000 } })).toContain('stress.baseSalary');
    expect(refuse(jo, { ...w.patch, planDocument: { ...jo.planDocument, note: 'x' } })).toEqual(expect.arrayContaining([FACT_LOG, 'planDocument']));
    expect(refuse(jo, { ...w.patch, 'decisionTool.history': jo.decisionTool.history })).toEqual(expect.arrayContaining([FACT_LOG, 'decisionTool.history']));
    expect(refuse(jo, { ...w.patch, strategy: { ...jo.strategy, id: 'pots-and-valves' } })).not.toBeNull();
    const way = wayChangePatch(jo, { to: { strategyId: 'pots-and-valves' }, at: AT, defaults: D });
    expect(refuse(jo, { ...way.patch, [FACT_LOG]: w.patch[FACT_LOG] })).toEqual(expect.arrayContaining([FACT_LOG]));
    expect(refuse(jo, { ...w.patch, [LOG_ROOT]: [] })).not.toBeNull();
  });

  it('refuses an entry edited, removed or two added at once', () => {
    const after = applyPatch(jo, joPaid(jo).patch);
    expect(refuse(after, { [FACT_LOG]: [] })).toContain(FACT_LOG);
    expect(refuse(after, { [FACT_LOG]: [{ ...factLogOf(after)[0], kind: 'statePension' }] })).toContain(FACT_LOG);
    const w = joPaid(jo);
    expect(refuse(jo, { ...w.patch, [FACT_LOG]: [w.entry, w.entry] })).toContain(FACT_LOG);
    expect(refuse(jo, { [FACT_LOG + '.0']: w.entry })).toContain(FACT_LOG);
  });

  it('refuses it on a closed plan, and on a plan that is not locked (whose settings form saves the boxes as ever, with no entry)', () => {
    const w = joPaid(jo);
    const closed = { ...jo, closedAt: '2026-11-30', nextPlanId: 'next' };
    expect(refuse(closed, w.patch)).not.toBeNull();
    const open = applyPatch(jo, unlockPatch(jo, { now: NOW }).patch);
    expect(open.decisionTool.settings.locked).toBe(false);
    expect(refuse(open, w.patch)).toContain(FACT_LOG);
    // the form's own save on a plan not locked: the boxes, no entry, let through as always
    expect(refuse(open, { 'stressTool.settings': { ...stressOf(open), dbStartYear: 0, dbStartAge: 63 } })).toBeNull();
  });

  it('"already being paid" needs the year the engines read at the plan\'s start; an absent flag means what it always meant', () => {
    expect(loggedFactOf({ before: stressOf(jo), after: { ...stressOf(jo), dbInPayment: true }, entry: { at: AT, kind: 'finalSalary', was: { dbAmount: 4080, dbStartYear: 1, dbStartAge: 64, dbIndexation: 'lpi5' }, now: { dbAmount: 4080, dbStartYear: 1, dbStartAge: 64, dbIndexation: 'lpi5', dbInPayment: true } } }).ok).toBe(false);
    expect(dbInPaymentOf(stressOf(jo))).toBe(false);
    expect(dbInPaymentOf({ dbAmount: 4080, dbStartYear: 2, dbInPayment: true })).toBe(false);
  });

  it('an entry counts only under the lock it was made under', () => {
    const after = applyPatch(jo, joPaid(jo).patch);
    expect(lockFactLogOf(after)).toHaveLength(1);
    const unlocked = applyPatch(after, unlockPatch(after, { now: new Date(2026, 11, 20, 12) }).patch);
    const relocked = { ...unlocked, decisionTool: { ...unlocked.decisionTool, settings: { ...unlocked.decisionTool.settings, locked: true, lockedAt: '2026-12-21T09:00:00.000Z' } } };
    expect(factLogOf(relocked)).toHaveLength(1);
    expect(lockFactLogOf(relocked)).toHaveLength(0);
    expect(factChangesSince(relocked, null)).toHaveLength(0);
  });
});

describe('Jo: "It is already being paid"', () => {
  const jo = load('facts-jo-final-salary');
  const after = applyPatch(jo, joPaid(jo).patch);

  it('the test counts the pension in this tax year, and the futures paid in full do not fall', () => {
    const a = reviewOf(jo), b = reviewOf(after);
    const pa = enginePlanOf({ settings: a.s, now: NOW.toISOString() }), pb = enginePlanOf({ settings: b.s, now: NOW.toISOString() });
    expect(pa.otherIncomeByYear[0]).toBe(0);
    expect(pb.otherIncomeByYear[0]).toBeCloseTo(4080, 0);
    for (let y = 1; y < pa.otherIncomeByYear.length; y++) expect(pb.otherIncomeByYear[y]).toBeGreaterThanOrEqual(pa.otherIncomeByYear[y] - 1e-6);
    // the Review's own test from today's figures (src/ui/periodRuns.js reviewRunsOf), run on the plan before and after
    const lastsOf = (plan, x) => {
      const start = tryStartOf(plan, { today: dayKeyOf(NOW) });
      const { settings: c } = reviewRunsOf(x.s, start, (st) => enginePlanOf({ settings: st, now: NOW.toISOString() }));
      const p = enginePlanOf({ settings: c, now: NOW.toISOString() });
      return fromHereOf(stressTestStrategy(c.strategyId, p), p);
    };
    const la = lastsOf(jo, a), lb = lastsOf(after, b);
    expect(la && lb).toBeTruthy();
    expect(lb.futures).toBe(la.futures);
    expect(lb.full).toBeGreaterThanOrEqual(la.full);
  }, 120000);

  it('the Review says it is being paid, and nothing says it starts; "Coming up" has no item for it; the notice was there and is gone', () => {
    const a = reviewOf(jo), b = reviewOf(after);
    expect(a.rv.comingUp.some((x) => x.kind === 'finalSalary')).toBe(true);
    expect(text(a.html)).toMatch(/final-salary pension starts/i);
    expect(a.rv.facts.notice).toEqual({ month: '2026-11', monthly: 340, taxYear: 2026, from: 2027 });
    expect(text(a.html)).toContain('Your records count £340 a month of other income, but your plan says none starts until April 2027. If a pension is already being paid, you can put that right.');
    expect(text(a.html)).toContain('Not right? You can put it right.');

    expect(b.rv.comingUp.some((x) => x.kind === 'finalSalary')).toBe(false);
    expect(b.rv.facts.notice).toBeNull();
    expect(text(b.html)).toContain(inPaymentWords(4080));
    expect(text(b.html)).toContain('Your final-salary pension is being paid: £4,080 a year before tax, as entered.');
    expect(text(b.html)).not.toMatch(/final-salary pension (starts|starting|started)/i);
    expect(text(b.html)).not.toContain('Your records count');
    expect(b.rv.timeline.marks.some((m) => m.kind === 'finalSalary')).toBe(false);
    expect(b.rv.timeline.marks.find((m) => m.kind === 'today').words).toBe('Today you are 63. Your final-salary pension is being paid: £4,080 a year before tax, as entered.');
    expect(a.rv.timeline.marks.find((m) => m.kind === 'today').words).toBe('Today you are 63.');
  });

  it('the card says it as stored, then as put right', () => {
    expect(factLinesOf(stressOf(jo), { now: NOW, plan: jo }).finalSalary).toBe('£4,080 a year before tax, starting at 64 (2027/28), rising with prices up to 5%');
    expect(factLinesOf(stressOf(after), { now: NOW, plan: after }).finalSalary).toBe('£4,080 a year before tax, being paid, rising with prices up to 5%');
    expect(factLinesOf(stressOf(jo), { now: NOW, plan: jo }).lumpSums).toBe('£55,000 (Flat sale) in 2028/29, into ISAs and savings');
    expect(factLinesOf(stressOf(jo), { now: NOW, plan: jo }).otherIncome).toBe('none');
    expect(changeSentence(factLogOf(after)[0], stressOf(after), { now: NOW, plan: after })).toBe('Final-salary pension: was £4,080 a year before tax, starting at 64 (2027/28), rising with prices up to 5%; now £4,080 a year before tax, being paid, rising with prices up to 5%.');
  });

  it('leaves untouched, byte for byte: the plan document, the Decision settings and their checksum, the plan of record, every month and tax year', () => {
    for (const k of ['planDocument', 'planDocumentArchive', 'strategy', 'strategyLog', 'journey', 'holdings']) expect(bytes(after[k]), k).toBe(bytes(jo[k]));
    for (const k of ['settings', 'history', 'taxYears', 'planOfRecord', 'planOfRecordArchive']) expect(bytes(after.decisionTool[k]), k).toBe(bytes(jo.decisionTool[k]));
    expect(decisionSettingsChecksum(after.decisionTool.settings)).toBe(decisionSettingsChecksum(jo.decisionTool.settings));
    // every month still carries the checksum of the settings it was recorded under: none reads "under previous settings"
    const sum = decisionSettingsChecksum(after.decisionTool.settings);
    expect(after.decisionTool.history.every((r) => r.settingsChecksum === undefined || r.settingsChecksum === sum)).toBe(true);
    // History (Over the years): the same words, month for month
    const hist = (p) => overTheYearsHtml(overTheYearsOf(p.decisionTool.history, { log: changesOf(p) }), { names: STRATEGY_NAMES });
    expect(hist(after)).toBe(hist(jo));
    // only the final-salary keys of the Stress settings moved
    expect(changedKeys(stressOf(jo), stressOf(after))).toEqual(['dbInPayment', 'dbStartAge', 'dbStartYear']);
  });

  it('the plan document is never rewritten; its view lists what was put right since it was written', () => {
    expect(factPutRightSinceDocument(after, 'finalSalary')).toBe(true);
    expect(factPutRightSinceDocument(after, 'statePension')).toBe(false);
    const list = text(factChangesListHtml(after, { now: NOW }));
    expect(list).toContain('Put right since this was written');
    expect(list).toContain('14 December 2026. Final-salary pension: was £4,080 a year before tax, starting at 64 (2027/28)');
    expect(factChangesListHtml(jo, { now: NOW })).toBe('');
  });
});

describe('the notice (FactReview.recordsAheadOfPlanOf)', () => {
  const jo = load('facts-jo-final-salary');
  it('never on a plan with no records, nor once the plan counts the income', () => {
    expect(recordsAheadOfPlanOf({ ...jo, decisionTool: { ...jo.decisionTool, history: [] } }, { now: NOW })).toBeNull();
    expect(recordsAheadOfPlanOf(jo, { now: NOW, settings: { ...stressOf(jo), other: 1200 } })).toBeNull();
    expect(recordsAheadOfPlanOf(jo, { now: NOW, settings: { ...stressOf(jo), dbStartYear: 0 } })).toBeNull();
    expect(recordsAheadOfPlanOf(jo, { now: NOW, settings: { ...stressOf(jo), extraIncomes: [{ annual: 3000, startYear: 0, endYear: null }] } })).toBeNull();
  });
  it('records with no other income say nothing; a plan that never counts any says so', () => {
    const none = { ...jo, decisionTool: { ...jo.decisionTool, history: jo.decisionTool.history.map((r) => ({ ...r, other: 0 })) } };
    expect(recordsAheadOfPlanOf(none, { now: NOW })).toBeNull();
    const n = recordsAheadOfPlanOf(jo, { now: NOW, settings: { ...stressOf(jo), dbAmount: 0 } });
    expect(noticeWords(n)).toBe('Your records count £340 a month of other income, but your plan counts none. If a pension is already being paid, you can put that right.');
  });
});

describe('Sam\'s State Pension forecast and Pat\'s lump sum, put right the same way', () => {
  it('Sam: the pages read the new forecast; the list shows it', () => {
    const sam = load('facts-sam-state-pension');
    expect(factLinesOf(stressOf(sam), { now: NOW, plan: sam }).statePension).toBe('£10,686 a year from 9 October 2030');
    const d = { ...draftOf('statePension', stressOf(sam), { now: NOW }), weekly: '221.8', date: '9 October 2030' };
    expect(d.kind).toBe('forecast');
    const v = valuesOf('statePension', d, stressOf(sam), { now: NOW });
    const w = factChangePatch(sam, { kind: 'statePension', values: v.values, at: AT, defaults: D });
    expect(w.ok).toBe(true);
    expect(refuse(sam, w.patch)).toBeNull();
    const after = applyPatch(sam, w.patch);
    expect(changedKeys(stressOf(sam), stressOf(after))).toEqual(['spWeeklyAmount', 'statePension']);
    // read where every page reads it: the State Pension reader (a locked plan's document gives way to the fact put right since)
    expect(statePensionOf(sam, { now: NOW }).week).toBe(205.5);
    expect(statePensionOf(after, { now: NOW }).week).toBe(221.8);
    expect(reviewOf(after).rv.sp.year).toBe(Math.round(221.8 * 52 * 100) / 100);
    const pb = enginePlanOf({ settings: reviewOf(after).s, now: NOW.toISOString() });
    expect(pb.spAnnual).toBeCloseTo(221.8 * 52, 1);
    expect(factLinesOf(stressOf(after), { now: NOW, plan: after }).statePension).toBe('£11,534 a year from 9 October 2030');
    expect(text(factChangesListHtml(after, { now: NOW }))).toContain('State Pension: was £10,686 a year from 9 October 2030; now £11,534 a year from 9 October 2030.');
    for (const k of ['settings', 'history', 'taxYears', 'planOfRecord']) expect(bytes(after.decisionTool[k]), k).toBe(bytes(sam.decisionTool[k]));
    expect(bytes(after.planDocument)).toBe(bytes(sam.planDocument));
  });

  it('Pat: the lump sum a year later; the pages read it there; the list shows it', () => {
    const pat = load('facts-pat-lump-sum');
    const before = reviewOf(pat);
    expect(before.rv.comingUp.some((x) => x.kind === 'lump')).toBe(true);
    const d = draftOf('lumpSums', stressOf(pat), { now: NOW });
    expect(d.rows).toHaveLength(1);
    d.rows[0].year = String(+d.rows[0].year + 1);
    const v = valuesOf('lumpSums', d, stressOf(pat), { now: NOW });
    const w = factChangePatch(pat, { kind: 'lumpSums', values: v.values, at: AT, defaults: D });
    expect(w.ok).toBe(true);
    expect(refuse(pat, w.patch)).toBeNull();
    const after = applyPatch(pat, w.patch);
    expect(stressOf(after).windfalls).toEqual([{ ...stressOf(pat).windfalls[0], year: 2 }]);
    const b = reviewOf(after);
    expect(b.rv.comingUp.some((x) => x.kind === 'lump')).toBe(false);   // April 2028 is beyond the next twelve months
    const pa = enginePlanOf({ settings: before.s, now: NOW.toISOString() }), pb = enginePlanOf({ settings: b.s, now: NOW.toISOString() });
    expect(pa.windfallByYear[1]).toBeGreaterThan(0); expect(pb.windfallByYear[1]).toBe(0); expect(pb.windfallByYear[2]).toBeGreaterThan(0);
    expect(b.rv.timeline.marks.find((m) => m.kind === 'lump').age).toBe(before.rv.timeline.marks.find((m) => m.kind === 'lump').age + 1);
    expect(text(factChangesListHtml(after, { now: NOW }))).toContain('Money expected later: was £36,000 (Inheritance) in 2027/28, into ISAs and savings; now £36,000 (Inheritance) in 2028/29, into ISAs and savings.');
  });
});

describe('a plan can add a final-salary pension, or take one off: both are facts', () => {
  it('Sam adds one starting at 66; Jo takes hers off', () => {
    const sam = load('facts-sam-state-pension');
    const v = valuesOf('finalSalary', { amount: '2500', when: 'age', age: '66', rises: 'cpi' }, stressOf(sam), { now: NOW });
    const w = factChangePatch(sam, { kind: 'finalSalary', values: v.values, at: AT, defaults: D });
    expect(w.ok).toBe(true); expect(refuse(sam, w.patch)).toBeNull();
    expect(factLinesOf(w.stressAfter, { now: NOW }).finalSalary).toBe('£2,500 a year before tax, starting at 66 (2029/30), rising with prices');
    const jo = load('facts-jo-final-salary');
    const off = valuesOf('finalSalary', { amount: '0', when: 'age', age: '64', rises: 'lpi5' }, stressOf(jo), { now: NOW });
    const w2 = factChangePatch(jo, { kind: 'finalSalary', values: off.values, at: AT, defaults: D });
    expect(w2.ok).toBe(true); expect(refuse(jo, w2.patch)).toBeNull();
    expect(factLinesOf(w2.stressAfter, { now: NOW }).finalSalary).toBe('none');
  });
  it('the form\'s own checks: a start past the plan\'s end, an age not given, a State Pension date that is a birthday', () => {
    const jo = load('facts-jo-final-salary');
    expect(valuesOf('finalSalary', { amount: '4080', when: 'age', age: '99', rises: 'lpi5' }, stressOf(jo), { now: NOW }).problem).toMatch(/after the plan’s last year/);
    expect(valuesOf('finalSalary', { amount: '4080', when: 'age', age: '', rises: 'lpi5' }, stressOf(jo), { now: NOW }).problem).toBe('Final-salary pension: Enter the age this pension starts.');
    expect(valuesOf('statePension', { kind: 'forecast', weekly: '200', date: '3 March 1963' }, stressOf(jo), { now: NOW }).problem).toMatch(/State Pension:/);
    expect(factChangePatch(jo, { kind: 'lumpSums', values: valuesOf('lumpSums', draftOf('lumpSums', stressOf(jo), { now: NOW }), stressOf(jo), { now: NOW }).values, at: AT }).why).toBe('nothing');
  });
});

describe('the card\'s words never instruct', () => {
  it('every form open, nothing says "should", "must" or "need to"', () => {
    const jo = load('facts-jo-final-salary');
    for (const open of [null, ...KIND_ORDER]) {
      const h = factCardHtml({ stress: stressOf(jo), now: NOW, plan: jo, open, draft: open ? draftOf(open, stressOf(jo), { now: NOW }) : null });
      expect(text(h)).not.toMatch(/\byou should\b|\bmust\b|\bneed to\b|run-up|bridge/i);
      expect(text(h)).toContain('Facts you can put right without unlocking');
    }
  });
});

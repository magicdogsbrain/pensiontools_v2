/**
 * This period on the Decision Tool (7.18.0): every figure is the Review's for the same plan on the same day. The two pages are
 * installed on one made-up page with a fake worker that runs the real engine (fewer futures, so the suite stays quick), and
 * their states are compared figure by figure. Also: a higher level never pays more, 10% less never has a lower chance, reading
 * saves nothing, and the rows' words.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { installReview } from '../src/ui/reviewUi.js';
import { installThisPeriod } from '../src/ui/thisPeriodUi.js';
import { periodRowsOf, cutRuleOf, periodShown } from '../src/services/ThisPeriod.js';
import { noRiseOf, reviewBaseOf, monthsAt, monthAt } from '../src/services/Review.js';
import { tookOf, tookShareOf, tookPlanAmount } from '../src/services/ThisPeriod.js';
import { thisTaxYearOf } from '../src/reading/thisYear.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf } from '../src/reading/gather.js';
import { levelShareWords } from '../src/ui/reviewView.js';
import { thisPeriodHtml, periodRowWords } from '../src/ui/thisPeriodView.js';
import { noRiseWords } from '../src/ui/reviewView.js';

const NOW = new Date(2026, 11, 12, 12, 0, 0);
const planOf = (f) => upgradeScenario(JSON.parse(readFileSync('tests/fixtures/plans/' + f + '.json', 'utf8')), { now: NOW }).scenario;

const fakeEngine = () => {
  const runs = { n: 0 };
  const runInWorker = async (type, payload) => {
    if (type === 'stressRow') return { na: true };
    if (type !== 'strategy') throw new Error('not in this test: ' + type);
    runs.n++;
    const p = enginePlanOf({ settings: payload.settings, now: payload.now || NOW.toISOString() });
    p.mcRuns = 60; p.stride = 24;
    return { p, r: stressTestStrategy(payload.strategyId, p) };
  };
  return { runInWorker, runs };
};

async function bothOf(plan) {
  const dom = new JSDOM('<div id="reviewBody"></div><div id="thisPeriod" hidden></div>');
  const win = dom.window, doc = win.document;
  const stored = JSON.stringify(plan);
  const { runInWorker, runs } = fakeEngine();
  const deps = {
    flushSettings: async () => {}, getActiveScenarioAsync: async () => plan, listScenariosAsync: async () => [plan], todayOf: () => NOW,
    strategyPlanFor: (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = 60; p.stride = 24; return p; },
    runInWorker, stressTestStrategy, names: {}, switchToTab: () => {}, showToast: () => {}
  };
  installReview(win, doc, deps);
  installThisPeriod(win, doc, deps);
  await win.loadThisPeriodUI();
  const tp = win._thisPeriodState();
  const html = doc.getElementById('thisPeriod').innerHTML;
  await win.loadReviewUI();
  const rv = win._reviewState();
  return { tp, rv, html, stored, after: JSON.stringify(plan), runs };
}

describe('This period: the same figures as the Review, for the same plan on the same day', () => {
  it('fixture 04 (Buckets in order, locked, six records): count, other amounts, rise skipped, levels, lock, record before', async () => {
    const { tp, rv, html, stored, after } = await bothOf(planOf('04-buckets-running'));
    expect(tp && rv && rv.lasts).toBeTruthy();
    expect(tp.lasts.chance).toBe(rv.lasts.chance);
    expect(tp.lasts.futures).toBe(rv.lasts.futures);
    expect(tp.lasts.endAge).toBe(rv.lasts.endAge);
    expect(tp.compare.lock).toEqual(rv.compare.lock);
    expect(tp.compare.record).toEqual(rv.compare.record);
    expect(tp.compare.record && tp.compare.record.month).toBeTruthy();
    // the Review's other amounts, as its "Will it last?" ladder runs them
    const rvAt = (pc) => rv.ladder.find((x) => x.pc === pc).chance;
    const rows = periodRowsOf(tp);
    const row = (id) => rows.find((r) => r.id === id);
    expect(row('less').chance).toBe(rvAt(-10));
    expect(row('norise').chance).toBe(rv.choices.find((c) => c.id === 'norise').chance);
    // the levels: the same share of the plan's income, so the same month after tax
    expect(tp.levels.map((l) => [l.key, l.f, !!l.below, !!l.above])).toEqual(rv.levels.map((l) => [l.key, l.f, !!l.below, !!l.above]));
    // the plan's own cut (20% after the plan's months in a row below its line): a row of its own, run after the levels
    expect(tp.cut && tp.cut.pct).toBe(20);
    expect(row('cut') && row('cut').chance).not.toBeNull();
    expect(row('cut').chance).toBe(rvAt(-20));
    // the band said once: the block says it in the Review's words
    if (rv.band && rv.band.verdict === 'band') expect(html).toContain('data-tp-band=');
    // on the real runs too: a higher level never pays more; 10% less never has a lower chance
    const lv = rows.filter((r) => r.id === 'level' && r.f != null);
    for (let i = 1; i < lv.length; i++) expect(lv[i - 1].f).toBeLessThanOrEqual(lv[i].f);
    expect(row('less').chance).toBeGreaterThanOrEqual(row('plan').chance);
    // reading saved nothing
    expect(after).toBe(stored);
  }, 120000);

  it('fixture 13 (a ladder, one future): paid in full or not, never a range; one "most" row; the plan\'s month as the Review gives it', async () => {
    const { tp, rv, html, stored, after } = await bothOf(planOf('13-stopped-drawing-since'));
    expect(tp.lasts.futures).toBe(1);
    expect(tp.lasts.chance).toBe(rv.lasts.chance);
    expect(tp.cut).toBeNull();
    const rows = periodRowsOf(tp);
    expect(rows.filter((r) => r.id === 'level')).toHaveLength(1);
    expect(rows.map((r) => r.id)).toEqual(['plan', 'norise', 'less', 'level']);
    expect(rows.find((r) => r.id === 'level').f).toBe(rv.levels[0].f);
    expect(html).toMatch(/Paid in full|Falls short/);
    expect(html).not.toMatch(/\bfails?\b/i);
    expect(after).toBe(stored);
  }, 120000);
});

describe('This period: invariants on the rows', () => {
  const base = { phase: 'drawing', hasRecords: true, pays: { stored: 30000, started: true, bands: { pa: 12570, brl: 50270, hrl: 125140 } } };
  const points = [{ f: 1, chance: 80 }, { f: 0.9, chance: 88 }, { f: 1.1, chance: 70 }, { f: 0.8, chance: 93 }, { f: 1.2, chance: 61 }, { f: 0.9634, chance: 83 }];
  const levels = [{ key: 'careful', name: 'Careful', need: 19, f: 0.8 }, { key: 'balanced', name: 'Balanced', need: 18, f: 0.88 }, { key: 'bold', name: 'Bold', need: 14, f: 1.14 }];

  it('a higher level never pays more, and 10% less never has a lower chance than the plan\'s amount', () => {
    const rows = periodRowsOf({ base, points: [...points, { f: 0.88, chance: 90 }, { f: 1.14, chance: 66 }], levels, lasts: { chance: 80, futures: 1000 }, noRise: { f: 0.9634, cpi: 0.038, entered: false, label: '2026/27', lowerPct: 3.66 }, cut: null });
    const lv = rows.filter((r) => r.id === 'level');
    for (let i = 1; i < lv.length; i++) { expect(lv[i - 1].after).toBeLessThanOrEqual(lv[i].after); expect(lv[i - 1].before).toBeLessThanOrEqual(lv[i].before); }
    expect(rows.find((r) => r.id === 'less').chance).toBeGreaterThanOrEqual(rows.find((r) => r.id === 'plan').chance);
    expect(rows.find((r) => r.id === 'less').after).toBeLessThan(rows.find((r) => r.id === 'plan').after);
  });

  it('a 10% cut rule is the 10% less row, named; a 20% one is a row of its own; a way that buys its income has none', () => {
    expect(cutRuleOf({ strategyId: 'full-il-gilt' })).toBeNull();
    expect(cutRuleOf({ strategyId: 'pots-and-valves', disableProtection: true })).toBeNull();
    const c = cutRuleOf({ strategyId: 'pots-and-valves' });
    expect(c && c.pct).toBe(20);
    const ten = periodRowsOf({ base, points, levels: [], lasts: { chance: 80, futures: 1000 }, cut: { pct: 10, months: 3, deeperMonths: 0 } });
    expect(ten.map((r) => r.id)).toEqual(['plan', 'less']);
    expect(periodRowWords(ten[1], { base, lasts: { futures: 1000 } }).what).toMatch(/your plan's own cut/);
    const twenty = periodRowsOf({ base, points, levels: [], lasts: { chance: 80, futures: 1000 }, cut: { pct: 20, months: 3, deeperMonths: 12 } });
    expect(twenty.map((r) => r.id)).toEqual(['plan', 'less', 'cut']);
    expect(twenty[2].chance).toBe(93);
    expect(periodRowWords(twenty[2], { base, lasts: { futures: 1000 } }).what).toContain('after 3 months in a row below the plan\'s line it cuts 10% for 12 months, then 20% if the slump lasts');
  });

  it('the block shows only for a plan being drawn on with a record', () => {
    expect(periodShown({ phase: 'drawing', hasRecords: true })).toBe(true);
    expect(periodShown({ phase: 'drawing', hasRecords: false })).toBe(false);
    expect(periodShown({ phase: 'saving', hasRecords: true })).toBe(false);
    expect(periodShown(null)).toBe(false);
  });
});

describe('This year\'s rise skipped, as a share of income (worked by hand)', () => {
  it('a 3.8% rise skipped keeps 1/1.038 = 0.9634 of the income: every later year 3.66% lower, said as 3.7%, not 3.8%', () => {
    const plan = { decisionTool: { taxYears: { '26/27': { cpi: 0.038 } } } };
    const nr = noRiseOf(plan, '2026-12-12');
    expect(nr.f).toBe(0.9634);
    expect(nr.entered).toBe(true);
    expect(nr.label).toBe('2026/27');
    expect(nr.lowerPct).toBeCloseTo(3.661, 3);
    expect(noRiseWords(nr)).toContain('the rise of 3.8% you entered for 2026/27');
    expect(noRiseWords(nr)).toContain('about 3.7% lower in today\'s money, unless you catch it up later');
    // £30,000 a year, after the rise skipped: £28,902 every later year, £1,098 less (3.66% of £30,000)
    expect(Math.round(30000 * nr.f)).toBe(28902);
  });

  it('a tax year with no rise entered uses the plan\'s assumption; January is still the tax year that began in April', () => {
    const nr = noRiseOf({}, '2027-01-10');
    expect(nr.entered).toBe(false);
    expect(nr.label).toBe('2026/27');
    expect(noRiseWords(nr)).toMatch(/the plan's assumed rise of \d\.\d% a year/);
  });
});

describe('This period: one record', () => {
  it('says there is nothing before it to compare with', () => {
    const tp = { base: { phase: 'drawing', hasRecords: true, today: '2026-12-12', changed: { record: null }, comingUp: [], pays: { stored: 24000, started: true } }, entries: 1, latest: '2026-11', lastsState: 'working', points: [], levels: [] };
    const h = thisPeriodHtml(tp);
    expect(h).toContain('This is your first record (November 2026), so there is nothing before it to compare with yet.');
    expect(h).toContain('Running the test from today');
    expect(h).toContain('data-on-click="reviewGo(\'review\',\'\'); return false;"');
  });
});

describe('This tax year\'s money (7.18.0): the same figures as the tax year set-up and the records', () => {
  const baseOf = (plan) => { const ctx = contextFor(plan, { now: NOW, plans: [plan] }); return { ctx, base: reviewBaseOf(plan, ctx, { settings: lastsInputOf(plan, ctx).settings }) }; };

  it('fixture 13 (the locked ladder takes its plan\'s amount): before tax is the set-up\'s month, after tax is what its latest record says reached the person', () => {
    const plan = planOf('13-stopped-drawing-since');
    const { ctx, base } = baseOf(plan);
    const t = thisTaxYearOf(plan, ctx);
    const m = monthsAt(base.pays, 1);
    expect(m.year).toBe('2026/27');
    expect(m.before).toBe(Math.round(t.setUp.perMonth));
    const recs = plan.decisionTool.history.filter((h) => h.taxYear === t.key).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const last = recs[recs.length - 1];
    expect(Math.abs(m.after - last.monthlyNet)).toBeLessThanOrEqual(1);
    // the first year's prices are still what the plan holds; this tax year's are higher (moved up by the rises since)
    expect(m.after).toBeGreaterThan(monthAt(base.pays, 1));
    // the record took the plan's amount: no row of its own, the first row says so
    const took = tookOf(plan.decisionTool.history, plan);
    expect(tookPlanAmount(took)).toBe(true);
  });

  it('fixture 04 (in its first tax year): with its set-up holding the plan\'s own step, the same figures as before; as stored, its set-up\'s', () => {
    const plan = planOf('04-buckets-running');
    const { ctx, base } = baseOf(plan);
    // as stored, its 2026/27 was set up before 7.12.0 and grown by a year's prices (£31,200, not the step's £30,000): the
    // figures follow the set-up, which is what the strip says the plan takes and what the records show reached the person
    expect(monthsAt(base.pays, 1).before).toBe(Math.round(thisTaxYearOf(plan, ctx).setUp.perMonth));
    const recs = plan.decisionTool.history.filter((h) => h.taxYear === '26/27');
    expect(Math.abs(monthsAt(base.pays, 1).after - recs[recs.length - 1].monthlyNet)).toBeLessThanOrEqual(1);
    // a first year set up on the step itself: nothing moves
    const own = JSON.parse(JSON.stringify(plan));
    own.decisionTool.taxYears['26/27'].confirmedSalary = base.pays.stored;
    const b2 = baseOf(own).base;
    expect(monthsAt(b2.pays, 1).after).toBe(monthAt(b2.pays, 1));
    expect(monthsAt(b2.pays, 0.9).after).toBe(monthAt(b2.pays, 0.9));
  });

  it('with no tax year set up: the step moved up by each tax year\'s rise since the first (the plan\'s assumption where none is entered)', () => {
    const pays = { year: null, stored: 24000, bands: { pa: 12570, brl: 50270, hrl: 125140 } };
    expect(monthsAt(pays, 1)).toEqual({ before: 2000, after: monthAt(pays, 1), year: null });
  });
});

describe('What the record took (7.18.0), worked by hand', () => {
  const rec = (date, o) => ({ date, taxYear: '26/27', equity: 100000, bond: 50000, cash: 10000, isa: 0, giaDraw: 0, state: 0, other: 0, ...o });
  it('a cut month: £2,250 of the £2,812.50 the plan set out is 80%, and the 80% run is the row\'s', () => {
    const t = tookOf([rec('2026-10', { sipp: 2812.5, stdSipp: 2812.5, monthlyNet: 2459 }), rec('2026-11', { equity: 99000, sipp: 2250, stdSipp: 2812.5, monthlyNet: 2000, monthlyTax: 250 })]);
    expect(t).toEqual({ months: ['2026-11'], before: 2250, after: 2000, tax: 250, plan: 2813, share: 0.8 });
    expect(tookPlanAmount(t)).toBe(false);
    expect(tookShareOf(t, [{ f: 1 }, { f: 0.8 }, { f: 0.9 }])).toBe(0.8);
    expect(tookShareOf({ ...t, share: 0.795 }, [{ f: 1 }, { f: 0.8 }])).toBe(0.8);    // within 1%: that run
    expect(tookShareOf({ ...t, share: 0.75 }, [{ f: 1 }, { f: 0.8 }])).toBe(0.75);    // not within 1%: a run of its own
  });
  it('a State Pension in payment counts on both sides: £400 + £1,000 of £500 + £1,000 is 93.33%', () => {
    const t = tookOf([rec('2026-11', { sipp: 400, stdSipp: 500, state: 1000, monthlyNet: 1380 })]);
    expect(t.before).toBe(1400);
    expect(t.plan).toBe(1500);
    expect(t.share).toBe(0.9333);
  });
  it('a year recorded at once: twelve months with the same pots and draws are one record, named by its months, worked out a month', () => {
    const H = [];
    for (let i = 0; i < 12; i++) { const m = i < 9 ? '2026-' + String(4 + i).padStart(2, '0') : '2027-0' + (i - 8); H.push(rec(m, { sipp: 2343.5, stdSipp: 2343.5, monthlyNet: 2065 })); }
    const t = tookOf(H);
    expect(t.months).toHaveLength(12);
    expect([t.months[0], t.months[11]]).toEqual(['2026-04', '2027-03']);
    expect(t.before).toBe(2344);
    expect(t.share).toBe(1);
    const w = periodRowWords({ id: 'plan', f: 1, before: 2344, after: 2084, chance: 90, took: t }, { lasts: { futures: 1000 } });
    expect(w.what).toContain('Your record for April 2026 to March 2027 took this amount a month.');
  });
});

describe('the level search, in words both pages use', () => {
  it('says what it shows: the share found is paid in full at the level and the next share tried above it is not', () => {
    expect(levelShareWords({ f: 0.86, fail: 0.875, need: 19 })).toBe('86% of the plan\'s income is paid in full in at least 19 futures in 20; 88% is not.');
    expect(levelShareWords({ f: 1.5, above: true, need: 14 }, 'your plan\'s amount')).toBe('Even 150% of your plan\'s amount, the most tried, is paid in full in at least 14 futures in 20.');
  });
});

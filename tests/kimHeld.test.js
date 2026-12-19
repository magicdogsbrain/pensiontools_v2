/**
 * Kim (tests/helpers/kimHeld.js), made up from scratch: a gilt ladder with rotation, locked, whose list was pasted from a
 * platform's export, in the shapes Pat does not have. Each is something a page said that was not so:
 *   1. an ISA the plan keeps aside is the person's newest figure on every page, said as kept aside, and in the test's start
 *   2. a record made with the month's payment already made: that month is not charged again, nor called unrecorded
 *   3. the years before the first gilt, when they are not all paid: the sentence's sums the right way round
 *   4. a platform's prices for the same gilts are not bonds outside the ladder
 *   5. a fixed-interest gilt that ends this tax year is not said to be cash before it ends
 *   6. the platform's export is read: each gilt by the SEDOL in its name, each share by its exchange's ticker
 * Every person and figure here is made up.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { buildKim, KIM_FILE, kimPlan, kimLines, kimCsv, kimShortGilt, KIM_OPEN, KIM_ISA, KIM_POTS, KIM_CASH, KIM_SHARES, KIM_TRACKER, KIM_PLATFORM } from './helpers/kimHeld.js';
import { reviewPage } from './helpers/joHeld.js';
import { buildAsStamped } from './helpers/fixtureStamp.js';
import { thisPeriodPage } from './helpers/thisPeriodPage.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { potAtStop } from '../src/reading/atStop.js';
import { tryIncomeStartOf, tryIncomeYearOf } from '../src/reading/tryIncome.js';
import { dayKeyOf } from '../src/reading/clock.js';
import { stressTestStrategy, STRATEGY_NAMES } from '../src/strategies/stressTest.js';
import { installFromHere } from '../src/ui/fromHereUi.js';
import { heldYearsOf } from '../src/reading/heldYears.js';
import { heldYearsHtml } from '../src/ui/heldYearsView.js';
import { heldListHtml, heldListFoldedHtml } from '../src/ui/heldListView.js';
import { parsePaste, matchRows, applyPaste, categoryChoicesFor, CATEGORY_CHOICES } from '../src/services/HoldingsPaste.js';
import { holdingsLines } from '../src/services/HoldingsRecord.js';
import { HELD_MARGIN } from '../src/services/HeldAgainstPlan.js';
import bundled from '../src/data/giltsSnapshot.js';

const MC = 60, STRIDE = 36;
const NOW = KIM_OPEN;
const text = (html) => new JSDOM('<div id="b">' + String(html || '') + '</div>').window.document.getElementById('b').textContent.replace(/\s+/g, ' ').trim();
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const build = (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
const run = (s, held = null) => { const p = build(s); return plainRun({ p, r: stressTestStrategy(s.strategyId, held ? { ...p, held } : p) }); };
const gbp = (v) => '£' + Math.round(v).toLocaleString('en-GB');

async function fromHerePage(plan) {
  const dom = new JSDOM('<p id="fhStartNote"></p><select id="fhStrategy"></select><input id="fhPot"><input id="fhIsa"><input id="fhYears"><input id="fhAmount">'
    + '<select id="fhIncomeMode"><option value="flat">flat</option><option value="steps">steps</option></select><div id="fhAmountWrap"></div><div id="fromHereResults"></div><div id="fromHereLadder"></div>');
  const win = dom.window, doc = win.document;
  installFromHere(win, doc, {
    flushSettings: async () => {}, getActiveScenarioAsync: async () => plan, listScenariosAsync: async () => [plan], contextFor, todayOf: () => NOW, dayKeyOf, lastsInputOf,
    strategyPlanFor: build, tryStartOf, potAtStop, tryIncomeStartOf, tryIncomeYearOf, stressTestStrategy, names: STRATEGY_NAMES,
    runInWorker: async (type, payload) => run(payload.settings, payload.held || null),
    refreshNumberOverlays: () => {}, asWhatIf: (h) => h, switchToTab: () => {}
  });
  await win.resetFromHereUI();
  const isa = doc.getElementById('fhIsa').value;
  await win.runFromHereUI();
  return { isa, text: text(doc.getElementById('fromHereResults').innerHTML) };
}

const KIM = kimPlan();
const T = testTodayOf(KIM, contextFor(KIM, { now: NOW }), { planOf: build });
const ONE = run(T.settings, runWithHeld(T).held || null);
const Y = heldYearsOf({ plan: KIM, T, planOf: build, r: ONE.r });
const L = T.held.list;
const short = kimShortGilt();
const shortEnds = '29 January 2027';

describe('0. the fixture', () => {
  it('is what the app’s own lock and month code make of Kim (KIM_WRITE=1 writes it again)', async () => {
    // (7.36.0, one clock) the fixture was locked when the State Pension's first-year share was counted in whole months: it is
    // built again with that count put back (tests/helpers/spShareAsBefore.js), as it keeps the version it was locked under
    vi.resetModules();
    vi.doMock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
    const built = JSON.stringify((await import('./helpers/kimHeld.js')).buildKim(), null, 1) + '\n';
    vi.doUnmock('../src/utils/StatePensionUtils.js');
    vi.resetModules();
    if (process.env.KIM_WRITE === '1') writeFileSync(KIM_FILE, built);
    const fixture = JSON.parse(readFileSync(KIM_FILE, 'utf8'));
    expect(buildAsStamped(JSON.parse(built), fixture)).toEqual(fixture);   // the fixture keeps the version it was locked under
  });
  it('holds the shapes it is built to hold', () => {
    expect(KIM.stressTool.settings.isaDrawdownStrategy).toBe('hold');
    const newest = KIM.decisionTool.history[KIM.decisionTool.history.length - 1];
    expect(newest.paidAhead).toBe(true);
    expect(newest.date.slice(0, 7)).toBe('2027-01');
    expect(short.maturity).toBe('2027-01-29');
    expect(L.gilts.find((g) => g.status === 'cashYears').ends).toBe('2027-01-29');
    // the record's bonds: the list's gilts at the platform's prices, 0.3% above ours
    expect(T.held.fromList.recordBonds / T.held.fromList.valueGilts).toBeCloseTo(KIM_PLATFORM, 3);
  });
});

describe('1. an ISA the plan keeps aside is the newest figure, said as kept aside, on every page', () => {
  it('the test starts from it (what is left at the end counts it), whatever the plan’s rule for spending it', () => {
    expect(T.start.isa).toBe(KIM_ISA);
    expect(T.settings.isaBalance).toBe(KIM_ISA);
    expect(T.settings.isaDrawdownStrategy).toBe('hold');
  });
  it('the Review: the newest figure with its month, kept aside; never “the plan’s figure”', async () => {
    const R = await reviewPage(KIM, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(R.text).toContain('ISA' + gbp(KIM_ISA) + 'January 2027, kept aside: your plan does not draw it');
    expect(R.text).toContain('ISA ' + gbp(KIM_ISA) + ' (January 2027), kept aside: your plan does not draw it');
    expect(R.text).not.toContain('the plan\'s figure');
    expect(R.text).not.toContain(gbp(KIM_POTS.isa));
  }, 300_000);
  it('From here’s box', async () => {
    const F = await fromHerePage(KIM);
    expect(+F.isa).toBe(KIM_ISA);
  }, 300_000);
});

describe('2. a record made with the month’s payment already made', () => {
  it('the year in progress pays from that record’s month: January to March, three months', () => {
    expect(Y.rows[0].Y).toBe(2026);
    expect(Y.rows[0].months).toBe(3);
    expect(text(heldYearsHtml(Y))).toContain('2026/27 (3 months)');
  });
  it('the Review: no month between the two records is said to have no record; the move is said between the records as dated', async () => {
    const R = await reviewPage(KIM, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(R.text).not.toMatch(/in between (has|have) no record/);
    expect(R.text).toMatch(/Your pension at your record for January 2027 is £[\d,]+ lower than at your record for November 2026\./);
  }, 300_000);
  it('This period counts the same test', async () => {
    const TP = await thisPeriodPage(KIM, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(TP.text).not.toMatch(/in between (has|have) no record/);
  }, 300_000);
});

describe('3. the years before the first gilt, not all paid', () => {
  const N = Y.near;
  it('the sums: what the plan takes, what cash and interest pay, the rest to come from selling, against what can be sold', () => {
    const paid = N.cash + N.interest;
    const left = N.need - paid;
    // (the money held for later years) what selling cannot pay is taken early from the ladder years held for later: nothing is
    // left unpaid in these years, and the later years are still paid in full on this table's prices
    expect(N.fromLater).toBeGreaterThan(10000);
    expect(N.short).toBeLessThan(0.5);
    const t = text(heldYearsHtml(Y));
    expect(t).toContain('your plan takes ' + gbp(N.need) + ' from your pension');
    expect(t).toContain('pay ' + gbp(paid) + '.');
    expect(t).toContain(gbp(left) + ' is left to come from selling your other holdings, which are worth ' + gbp(N.worth) + ' today: ' + gbp(left - N.worth) + ' less than that.');
    expect(t).toContain('If prices only keep pace with inflation, ' + gbp(N.fromLater) + ' of it is taken early from money held for later years');
    expect(t).toContain('That leaves less for the later years, and they are still paid in full.');
    expect(t).not.toContain('of it is not paid');
    expect(t).toContain('The chance above is the test of whether they rise enough');
    expect(t).toContain('Your ISA, ' + gbp(KIM_ISA) + ', is kept aside by your plan and is not counted in this.');
    expect(t.indexOf('your plan takes')).toBeLessThan(t.indexOf('is left to come from selling'));
    expect(t).not.toMatch(/\byou should\b|\bsell your\b/i);
  });
});

describe('4. a platform’s prices for the same gilts are not bonds outside the ladder', () => {
  it('every bond on the list is a gilt on the public list, the record’s bonds within the margin: nothing outside, nothing sold', () => {
    const F = T.held.fromList;
    expect(F.recordBonds - F.valueGilts).toBeGreaterThan(0);
    expect(F.recordBonds - F.valueGilts).toBeLessThan(HELD_MARGIN * F.valueGilts);
    expect(T.held.held.outside.bonds || 0).toBe(0);
    expect(Y.totals.bonds).toBe(0);
    expect(text(heldYearsHtml(Y))).not.toContain('Bonds outside the ladder');
  });
  it('beyond the margin, as before: the record’s bonds above the list’s gilts are bonds outside the ladder, and said so', async () => {
    // the newest record's gilts and bonds a tenth above the list's gilts (more than the margin)
    const k = kimPlan();
    const e = k.decisionTool.history[k.decisionTool.history.length - 1];
    const more = Math.round(e.bond * 0.1);
    for (const o of [e, e.entered.split]) o.bond += more;
    e.byClass.bonds += more; e.total += more; e.entered.typed.total += more;
    const T2 = testTodayOf(k, contextFor(k, { now: NOW }), { planOf: build });
    const F = T2.held.fromList;
    expect(F.atOtherPrices || 0).toBe(0);
    expect(T2.held.held.outside.bonds).toBeGreaterThanOrEqual(F.recordBonds - F.valueGilts - 1);
    const R = await reviewPage(k, { now: NOW, mcRuns: MC, stride: STRIDE });
    expect(R.text).toContain('Your record says ' + gbp(F.recordBonds) + ' in gilts and bonds, ' + gbp(F.recordBonds - F.valueGilts) + ' more than your list’s gilts: that is counted as bonds outside the ladder.');
    expect(R.text).not.toContain('a difference in prices');
  }, 300_000);
  it('the list’s total says what prices its gilts are at', () => {
    const t = text(heldListFoldedHtml(L, KIM.holdings));
    expect(t).toMatch(/Pension £[\d,]+ \(its gilts at the gilt prices we hold, \d+ [A-Z][a-z]+ 20\d\d\)/);
  });
});

describe('5. a fixed-interest gilt ending this tax year is not cash before it ends', () => {
  it('the table and the list say payments before the day it ends come from what else is held', () => {
    const t = text(heldYearsHtml(Y));
    expect(t).not.toContain('from the day it ends');
    expect(t).toContain('it ends on ' + shortEnds + ', and payments before that day come from what else you hold');
    const l = text(heldListHtml(KIM.holdings, L, { locked: true }));
    expect(l).not.toContain('from the day it ends');
    expect(l).toContain('it ends on ' + shortEnds + ', and payments before that day come from what else you hold');
  });
});

describe('6. the platform’s export', () => {
  const csv = kimCsv(KIM);
  const P = parsePaste(csv);
  const M = matchRows(P.rows, { orders: [] });
  const lines = kimLines(KIM).filter((l) => l.wrapper === 'SIPP');
  it('every row is read: each gilt by the SEDOL in its name, each share and the tracker by its exchange’s ticker', () => {
    expect(P.rows.length).toBe(lines.length);
    for (const r of P.rows.filter((x) => /SEDOL:/.test(csv.split('\n')[x.line]))) expect(r.sedol).toMatch(/^[0-9B-DF-HJ-NP-TV-Z]{7}$/);
    const shares = P.rows.filter((r) => r.exchange);
    expect(shares.map((r) => r.ticker).sort()).toEqual([...KIM_SHARES, KIM_TRACKER].map((x) => x.ticker).sort());
    expect(shares.every((r) => !/\(/.test(r.name))).toBe(true);
  });
  it('each gilt is matched as that gilt: its nominal from Quantity, its value from Value (£); nothing is asked about a gilt', () => {
    const gilts = M.filter((m) => m.match.kind === 'gilt');
    expect(gilts.length).toBe(lines.filter((l) => l.kind === 'gilt').length);
    for (const g of gilts) {
      const want = lines.find((l) => l.sedol === g.sedol);
      expect(want, g.name).toBeTruthy();
      expect(g.units).toBe(want.units);
      expect(g.value).toBe(want.value);
      expect(g.match.confidence).toBe('sedol');
    }
    expect(M.filter((m) => m.match.kind === 'none').every((m) => m.exchange)).toBe(true);
    expect(M.find((m) => m.match.kind === 'cash').value).toBe(KIM_CASH);
  });
  it('a share is offered as one company’s shares first, and stores how it is counted', () => {
    const none = M.filter((m) => m.match.kind === 'none');
    expect(none.length).toBe(KIM_SHARES.length + 1);
    for (const m of none) expect(categoryChoicesFor(m)[0].key).toBe('singleCompany');
    expect(categoryChoicesFor({ match: { kind: 'none' } })).toEqual(CATEGORY_CHOICES);
    const answers = Object.fromEntries(none.map((m) => [m.line, m.ticker === KIM_TRACKER.ticker ? 'veryVolatile' : 'singleCompany']));
    const out = applyPaste({ lines: [] }, P.rows, answers, 'SIPP', { today: '2026-12-02' });
    const got = holdingsLines(out.record);
    expect(got.length).toBe(lines.length);
    for (const l of lines) {
      const g = got.find((x) => (l.sedol ? x.sedol === l.sedol : l.ticker ? x.ticker === l.ticker : x.kind === 'cash'));
      expect(g, l.name).toBeTruthy();
      expect(g.value).toBe(l.value);
      expect(g.units).toBe(l.units);
      expect(g.kind || null).toBe(l.kind || null);
      expect(g.countAs || null).toBe(l.countAs || null);
    }
  });
  it('in the list, a share’s kind says Share', () => {
    const doc = new JSDOM(heldListHtml(KIM.holdings, L)).window.document;
    const row = [...doc.querySelectorAll('[data-held-line]')].find((r) => r.textContent.includes(KIM_SHARES[0].name));
    expect(row.children[1].textContent).toBe('Share');
  });
});

describe('the gilts held are from the bundled public list', () => {
  it('every gilt line names a gilt there by its SEDOL', () => {
    const sedols = new Set(bundled.gilts.map((g) => g.isin.slice(4, 11)));
    for (const l of kimLines(KIM).filter((x) => x.kind === 'gilt')) expect(sedols.has(l.sedol)).toBe(true);
  });
});

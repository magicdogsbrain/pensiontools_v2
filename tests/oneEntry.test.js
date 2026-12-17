/**
 * One entry a month, and what a read of a plan on the live site found (Kim, made up: tests/helpers/kimHeld.js). In the order
 * the work was done:
 *   2. the months left in a tax year: one count, which knows a record made with "this month's payment has already been made"
 *   3. This period opens on the first month with no record; a month recorded is never met with "delete it first"
 *   4. an earlier record is read as it was: with the list as it stood then, never today's list with that record's totals
 *   1. one entry a month: a paste on This period is the month (the same reader and answers as Moving; the boxes the list's
 *      totals; the list saved with the record; "this paste is everything in this account"; a cash line is cash, no fund code)
 * Every person and figure here is made up.
 */
import { describe, it, expect, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { kimPlan, KIM_OPEN } from './helpers/kimHeld.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { testTodayOf, runWithHeld } from '../src/reading/testToday.js';
import { stressTestStrategy, heldReplay } from '../src/strategies/stressTest.js';
import { heldYearsOf } from '../src/reading/heldYears.js';
import { heldYearsHtml as heldYearsHtmlOf, heldYearsLead, HELD_YEARS_LEAD } from '../src/ui/heldYearsView.js';
import { ladderPosition } from '../src/services/LadderPosition.js';
import { monthsLeftInTaxYear } from '../src/services/TransitionPlanner.js';
import { heldLadder } from '../src/answers/plan/held.js';
import * as entryUi from '../src/ui/monthlyEntry.js';
const { openMonthlyEntry } = entryUi;
import { refusedMonthWords } from '../src/services/MonthFill.js';
import { recordBeforeHeldOf } from '../src/ui/periodRuns.js';
import { fromHereOf } from '../src/services/FromHere.js';
import { takeRowLabel } from '../src/ui/reviewView.js';
import { parsePaste, applyPaste } from '../src/services/HoldingsPaste.js';
import { emptyHoldings, listAtRecord } from '../src/services/HoldingsRecord.js';
import { recordOf, withListsKept, LISTS_KEPT } from '../src/services/MonthDecision.js';
import * as MonthPaste from '../src/services/MonthPaste.js';
import { pastePreviewHtml } from '../src/ui/components/HoldingsPasteView.js';
import { kimCsvOf, KIM_SHARES, KIM_TRACKER } from './helpers/kimCsv.js';
import { KIM_CASH } from './helpers/kimHeld.js';

const MC = 60, STRIDE = 36;
const NOW = KIM_OPEN;
const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));
const build = (s) => { const p = enginePlanOf({ settings: s, now: NOW.toISOString() }); p.mcRuns = MC; p.stride = STRIDE; return p; };
const run = (s, held = null) => { const p = build(s); return plainRun({ p, r: stressTestStrategy(s.strategyId, held ? { ...p, held } : p) }); };

const KIM = kimPlan();
const HIST = KIM.decisionTool.history;
const T = testTodayOf(KIM, contextFor(KIM, { now: NOW }), { planOf: build });
const ONE = run(T.settings, runWithHeld(T).held || null);
const Y = heldYearsOf({ plan: KIM, T, planOf: build, r: ONE.r });

describe('2. the months left in a tax year: one count', () => {
  // Kim's newest record was made in December with "this month's payment has already been made": dated January, December paid
  const theTest = () => Y.rows[0].months;
  it('the test counts January to March: three', () => {
    expect(theTest()).toBe(3);
  });
  it('the gilt ladder card on This period says the same three, and its cash years the same', () => {
    const lp = ladderPosition(KIM.planDocument.strategy.r.plan, { today: NOW, records: HIST });
    expect(lp.monthsLeft).toBe(3);
    expect(lp.instruction).toContain('for the 3 months to 5 April 2027');
    expect(lp.noRecord || '').not.toContain('before December');
  });
  it('Moving and "Your plan’s mix" count the same', () => {
    expect(monthsLeftInTaxYear(NOW, HIST)).toBe(3);
    const H = heldLadder(KIM, { today: '2026-12-17' });
    const row = H && H.cashYears ? H.cashYears.rows.find((r) => r.thisYear) : null;
    expect(row).toBeTruthy();
    expect(row.monthsLeft).toBe(3);
  });
  it('with no record dated ahead, today’s month counts, as before: December to March, four', () => {
    const plain = HIST.map((h) => ({ ...h, paidAhead: false }));
    expect(ladderPosition(KIM.planDocument.strategy.r.plan, { today: NOW, records: plain }).monthsLeft).toBe(4);
    expect(monthsLeftInTaxYear(NOW, plain)).toBe(4);
    expect(monthsLeftInTaxYear(NOW)).toBe(4);
  });
});

describe('3. This period opens on the first month with no record', () => {
  // December is paid (the January record was made with "this month's payment has already been made"), January is recorded
  it('in December it opens on February, the first month with no record', () => {
    const dom = new JSDOM('<input type="month" id="entryMonth" value="2026-12"><input type="checkbox" id="entryPaidThisMonth"><p id="entryPaidNote"></p><p id="entryPrefillNote"></p>');
    const before = globalThis.document;
    globalThis.document = dom.window.document;
    globalThis.Event = dom.window.Event;
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW);
    try {
      openMonthlyEntry(HIST);
      expect(dom.window.document.getElementById('entryMonth').value).toBe('2027-02');
    } finally { vi.useRealTimers(); globalThis.document = before; }
  });
  it('a month picked that is recorded already is said so, with the month after it to record; deleting is not the way offered', () => {
    const w = refusedMonthWords(HIST, '2027-01');
    expect(w).toBe('January 2027 is recorded already: its figures are on History. The first month after it with no record is February 2027.');
    expect(w).not.toMatch(/Delete/);
  });
});

describe('4. an earlier record is read as it was', () => {
  // Kim's November record, made before the list, counted the fixed-interest gilt ending in January in its cash; today's list
  // names that gilt
  const nov = HIST.find((h) => String(h.date).slice(0, 7) === '2026-11');
  it('“At your record for November 2026” counts that gilt once: the record’s cash, never the record’s cash and the gilt again', async () => {
    let held = null;
    const runAt = async (settings, o = {}) => { held = o.held || null; const p = enginePlanOf({ settings, now: o.now }); p.mcRuns = MC; p.stride = STRIDE; return plainRun({ p, r: stressTestStrategy(settings.strategyId, o.held ? { ...p, held: o.held } : p) }); };
    const rec = await recordBeforeHeldOf(KIM, [KIM], runAt);
    expect(rec && rec.month).toBe('2026-11');
    const cashThen = +nov.cash || +(nov.byClass && nov.byClass.cash) || 0;
    expect(cashThen).toBeGreaterThan(20000);   // the gilt is in it
    const counted = held && held.outside ? +held.outside.cash || 0 : 0;
    expect(counted).toBeLessThanOrEqual(cashThen + 1);
  }, 300_000);
});

describe('1. one entry a month: a paste on This period is the month', () => {
  const SIPP = KIM.holdings.lines.filter((l) => String(l.wrapper || 'SIPP').toUpperCase() === 'SIPP');
  const csv = (lines) => kimCsvOf(lines);
  const rows = (text) => parsePaste(text).rows;
  const TODAY = '2026-12-17';

  it('a pasted cash line is cash, with no fund code from a match by its name', () => {
    for (const name of ['Cash GBP', 'Cash']) {
      const out = applyPaste(emptyHoldings(), rows('Investment,Units,Value\n' + name + ',1200,"£1,200.00"'), {}, 'SIPP', { today: TODAY });
      const l = out.record.lines.find((x) => x.kind === 'cash');
      expect(l, name).toBeTruthy();
      expect(l.ticker, name).toBeNull();
      expect(l.value).toBe(1200);
    }
  });

  it('an answer already given for a line on the saved list is taken again: nothing about Kim’s shares is asked twice', () => {
    const out = applyPaste(KIM.holdings, rows(csv(SIPP)), {}, 'SIPP', { today: TODAY });
    for (const s of [...KIM_SHARES, KIM_TRACKER]) {
      const m = out.matched.find((x) => String(x.name).startsWith(s.name));
      expect(m, s.name).toBeTruthy();
      expect(m.category, s.name).toBe(s === KIM_TRACKER ? 'veryVolatile' : 'singleCompany');
    }
    expect(out.matched.filter((m) => m.match && m.match.kind === 'none' && !m.category)).toHaveLength(0);
  });

  it('the month’s boxes are the list’s totals: the pension, of which cash, shares and other (and the ISA)', () => {
    expect(typeof MonthPaste.monthBoxesOf).toBe('function');
    const b = MonthPaste.monthBoxesOf(KIM.holdings);
    const sum = (f) => Math.round(SIPP.filter(f).reduce((t, l) => t + l.value, 0));
    expect(b.cash).toBe(KIM_CASH);
    expect(b.shares).toBe(sum((l) => !!l.countAs));
    expect(b.other).toBe(0);
    expect(b.total).toBe(sum(() => true));
    expect(b.isa).toBe(Math.round(KIM.holdings.lines.filter((l) => l.wrapper === 'ISA').reduce((t, l) => t + l.value, 0)));
  });

  it('a second pension account is summed in, and each is named', () => {
    const two = { ...KIM.holdings, lines: KIM.holdings.lines.map((l) => (l.countAs === 'veryVolatile' ? { ...l, account: 'Second pension' } : l)) };
    const b = MonthPaste.monthBoxesOf(two);
    expect(b.total).toBe(MonthPaste.monthBoxesOf(KIM.holdings).total);
    expect(b.accounts.map((a) => a.name)).toEqual(['Pension', 'Second pension']);
    expect(b.accounts.reduce((t, a) => t + a.value, 0)).toBe(b.total);
  });

  it('"This paste is everything in this account": off by default; on, the lines not pasted are taken off, and named', () => {
    const lessTracker = SIPP.filter((l) => l.countAs !== 'veryVolatile');
    const kept = applyPaste(KIM.holdings, rows(csv(lessTracker)), {}, 'SIPP', { today: TODAY });
    expect(kept.record.lines.some((l) => l.countAs === 'veryVolatile')).toBe(true);
    expect(kept.unseen.map((l) => l.name)).toEqual([KIM_TRACKER.name]);
    const all = applyPaste(KIM.holdings, rows(csv(lessTracker)), {}, 'SIPP', { today: TODAY, everything: true });
    expect(all.record.lines.some((l) => l.countAs === 'veryVolatile')).toBe(false);
    expect(all.dropped.map((l) => l.name)).toEqual([KIM_TRACKER.name]);
    expect(all.record.lines.filter((l) => l.wrapper === 'ISA')).toHaveLength(1);   // another account's lines stay
    expect(MonthPaste.everythingWords(kept.unseen)).toBe('This paste is everything in this account: lines not in it are taken off my list (' + KIM_TRACKER.name + ').');
    const html = pastePreviewHtml({ parsed: parsePaste(csv(lessTracker)), matched: kept.matched, merged: { added: [], updated: [], unseen: kept.unseen }, target: 'month' });
    expect(html).toContain('id="pasteEverything"');
    expect(html).not.toMatch(/id="pasteEverything"[^>]*" checked/);
    expect(pastePreviewHtml({ parsed: parsePaste(csv(lessTracker)), matched: kept.matched, merged: { added: [], updated: [], unseen: kept.unseen }, target: 'month', everything: true })).toMatch(/id="pasteEverything"[^>]*" checked/);
    expect(html).toContain('Fill this month');
  });

  it('saved with the record: the record keeps the list, an earlier record is read with its own, and a year of them is kept', () => {
    const list = KIM.holdings;
    const rec = recordOf({ date: '2027-02', month: '2027-02', equity: 1, bond: 2, cash: 3, list }, null);
    expect(rec.list).toBe(list);
    const sc = { ...KIM, holdings: { ...list, updatedAt: '2027-02-03', lines: [] }, decisionTool: { ...KIM.decisionTool, history: [...HIST, rec] } };
    expect(listAtRecord(sc, '2027-02')).toEqual(list);
    const many = Array.from({ length: LISTS_KEPT + 2 }, (_, i) => ({ date: '2026-' + String(i + 1).padStart(2, '0'), list }));
    const kept = withListsKept(many);
    expect(kept.filter((r) => r.list)).toHaveLength(LISTS_KEPT);
    expect(kept[0].list).toBeUndefined();
    expect(kept[kept.length - 1].list).toBe(list);
  });
});

describe('the form a person living on a plan records on: This period (the coordinator’s addition)', () => {
  it('(a) the sub-tab and the form are "This period"; the block of results is "Where you stand"', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toContain('data-decisiontab="entry">This period</button>');
    expect(html).toContain('<h2>This period</h2>');
    expect(html).not.toMatch(/Monthly Entry/);
    expect(readFileSync('src/ui/thisPeriodView.js', 'utf8')).toContain('<h2>Where you stand</h2>');
  });
  it('(e) Kim keeps the ISA aside: one line with its figure as last given, no box; no taxable account: a link, no box', () => {
    expect(typeof entryUi.potsShownOf).toBe('function');
    const shown = entryUi.potsShownOf({ stress: KIM.stressTool.settings, history: HIST, holdings: KIM.holdings });
    expect(shown).toEqual({ isaAside: true, giaHeld: false });
    const dom = new JSDOM('<p id="entryIsaAside" hidden></p><p id="entryGiaOffer" hidden></p><div id="entryIsaGroup"><input id="entryIsa" value="12400"></div><div id="entryGiaGroup"></div><div id="entryGiaBasisGroup"></div>');
    const before = globalThis.document; globalThis.document = dom.window.document;
    try {
      entryUi.paintPotBoxes(shown);
      const d = dom.window.document;
      expect(d.getElementById('entryIsaGroup').style.display).toBe('none');
      expect(d.getElementById('entryIsaAside').hidden).toBe(false);
      expect(d.getElementById('entryIsaAside').textContent).toBe('Your ISA is kept aside and not drawn: £12,400, as you last gave it. Change it');
      expect(d.getElementById('entryGiaGroup').style.display).toBe('none');
      expect(d.getElementById('entryGiaBasisGroup').style.display).toBe('none');
      expect(d.getElementById('entryGiaOffer').hidden).toBe(false);
      entryUi.paintPotBoxes({ isaAside: false, giaHeld: true });
      expect(d.getElementById('entryIsaGroup').style.display).toBe('');
      expect(d.getElementById('entryGiaGroup').style.display).toBe('');
      expect(d.getElementById('entryGiaOffer').hidden).toBe(true);
    } finally { globalThis.document = before; }
  });
  it('(e) the help words say no "SIPP", "GIA", "CGT" or "band management" unexplained, and the taxable account’s cost sits with it', () => {
    const html = readFileSync('index.html', 'utf8');
    const form = html.slice(html.indexOf('id="entryIsaAside"'), html.indexOf('id="fundBucketModal"'));
    expect(form).not.toMatch(/band management|\bSIPP\b|\(GIA\)|\bCGT\b/);
    expect(form.indexOf('id="entryGiaBasisGroup"')).toBeGreaterThan(form.indexOf('id="entryGiaGroup"'));
  });
});

describe('what you take: a kept take is what every test from today runs on (second part, 1)', () => {
  // Kim says she takes £1,900 a month from her pension, the same in pounds, until the end of 2029/30
  const TAKE = { monthly: 1900, rises: 'none', untilTaxYear: 2029, saidOn: '2026-12-10', writtenAt: '2026-12-10T10:00:00.000Z' };
  const KIMT = { ...KIM, takingNow: TAKE };
  const TT = testTodayOf(KIMT, contextFor(KIMT, { now: NOW }), { planOf: build });
  const chance = (x) => fromHereOf(x.r, x.p).chance;
  it('the test from today carries the take, and says so in the one sentence', () => {
    expect(TT.take && TT.take.kept).toEqual(TAKE);
    expect(TT.words).toContain('Counted on what you hold and what you take: £1,900 a month from your pension, the same in pounds, until 2029/30, then your plan’s amounts.');
  });
  it('the count every page gives is the Review’s count of what is taken, not the plan’s amounts', () => {
    const { pensionDraw, ...heldOnly } = TT.held.held;
    const onTake = run(TT.settings, TT.held.held);
    const reviewRow = plainRun({ p: build(TT.settings), r: stressTestStrategy(TT.settings.strategyId, { ...build(TT.settings), held: heldOnly, pensionDraw }) });
    const planAmounts = run(TT.settings, heldOnly);
    expect(chance(onTake)).toBe(chance(reviewRow));
    expect(chance(onTake)).not.toBe(chance(planAmounts));
  });
  it('the Review’s row is then the comparison: “If you took what your plan sets out”', () => {
    expect(takeRowLabel({ planAmounts: true, said: TAKE })).toBe('If you took what your plan sets out');
  });
  it('“What you hold, year by year” counts the same years: what is taken for the years it covers, the plan’s amounts after, and says so', () => {
    // (7.37.0) on the base the table's walk read no take (it rides with what is held, and the walk looked beside it): the count
    // above it was made on £1,900 a month while its years, and the pounds not paid, were the plan's amounts
    const onTake = run(TT.settings, TT.held.held);
    const YT = heldYearsOf({ plan: KIMT, T: TT, planOf: build, r: onTake.r });
    expect(YT.take).toEqual({ monthly: 1900, rises: 'none', untilTaxYear: 2029 });
    expect(Y.take).toBeNull();
    // a whole year the take covers: £1,900 a month in pounds, in today's money 2.5% less for each year gone by
    const i = YT.rows.findIndex((r) => r.months === 12 && r.Y <= 2029);
    expect(i).toBeGreaterThan(-1);
    expect(Math.abs(YT.rows[i].need - 1900 * 12 * Math.pow(1.025, -i))).toBeLessThan(1);
    expect(Math.abs(YT.rows[i].need - Y.rows[i].need)).toBeGreaterThan(100);   // and not the plan's amount for that year
    // the first year after it: the plan's own amount, as with nothing kept
    const after = YT.rows.find((r) => r.Y === 2030), plain = Y.rows.find((r) => r.Y === 2030);
    expect(after.need).toBeCloseTo(plain.need, 6);
    // the words say whose amounts the years are
    expect(heldYearsLead(YT)).toContain('what you take from your pension until 2029/30 (£1,900 a month, the same in pounds, so a little less each year in today’s money) and what your plan takes after that, and what pays it from what you hold');
    expect(heldYearsLead(Y)).toBe(HELD_YEARS_LEAD);
    const words = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    if (YT.near) expect(words(heldYearsHtmlOf(YT))).toMatch(YT.near.take === 'all' ? /repays, you take £/ : YT.near.take === 'some' ? /repays, you take, and then your plan takes, £/ : /repays, your plan takes £/);
    if (Y.near) expect(words(heldYearsHtmlOf(Y))).toMatch(/repays, your plan takes £/);
  });
  it('a past market replayed takes the same amount: kept with what is held, or handed in beside it, one walk', () => {
    // (7.38.0) the replay of a named start read no amount kept with what is held, so its years were the plan's amounts under
    // a count made on £1,900 a month
    const p = build(TT.settings);
    const { pensionDraw, ...heldOnly } = TT.held.held;
    const kept = heldReplay(TT.settings.strategyId, { ...p, held: TT.held.held }, 1973);
    const beside = heldReplay(TT.settings.strategyId, { ...p, held: heldOnly, pensionDraw }, 1973);
    const none = heldReplay(TT.settings.strategyId, { ...p, held: heldOnly }, 1973);
    expect(kept).toBeTruthy();
    expect(JSON.stringify(kept)).toBe(JSON.stringify(beside));
    expect(JSON.stringify(kept)).not.toBe(JSON.stringify(none));
  });
  it('a plan with no kept take carries none', () => {
    expect(T.take).toBeNull();
    expect(T.held.held.pensionDraw).toBeUndefined();
  });
});

/**
 * 7.30.0: what you take from your pension, and a sale after a fall, through the Review as a person drives it (a made-up page,
 * a fake engine worker running the real engine on fewer futures; tests/helpers/takeNow.js). The rules:
 *   2. a draw equal to the plan's own gives the plan's side, count for count
 *   3. more taken, or for longer, never pays in full in more futures (Jo)
 *   4. reading, testing and trying save nothing; Keep writes only `takingNow`, Stop removes only it; the lock's settings and
 *      the plan document do not move
 *   5. past its last tax year: not in force, no row, the form as if nothing were kept, no job
 *   6. a try with nothing to sell, or a fall no future reaches, gives the row above (the full ladder: on the ladder with
 *      rotation the try's rule replaces the way's own, so the rows can differ there, and the page says so)
 *   the rows are the page's own run with what is said laid on: the same settings, the same day, one job each
 * Every person and figure here is made up.
 */
import { describe, it, expect } from 'vitest';
import { reviewPage, joPlan, withMonth, JO_NOW } from './helpers/joHeld.js';
import { reviewSides } from './helpers/joHeldSides.js';
import { joTaking, samTaking, store, type, press } from './helpers/takeNow.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { prescribedHeldOf } from '../src/services/AsHeldInput.js';
import { at } from './helpers/joHeld.js';
import { fromHereOf } from '../src/services/FromHere.js';

const FAST = { mcRuns: 200, stride: 12 };
const counts = (s) => s && { full: s.full, short: s.short, futures: s.futures };
const fresh = (plan, S) => reviewPage(S ? S.plan : plan, { ...FAST, ...(S ? { saves: S.deps } : {}) });

describe('2. a draw equal to the plan\'s own gives the plan\'s side', () => {
  for (const [who, make] of [['Sam (the full ladder, what is held matches)', samTaking], ['Jo (the ladder with rotation, nothing recorded by class)', () => joPlan()], ['Jo, the full ladder', () => joPlan('full-il-gilt')]]) {
    it(who + ': the plan\'s amount this tax year, typed as the page shows it', async () => {
      const S = store(make());
      const page = await fresh(null, S);
      const T0 = page.rv.take;
      expect(T0, 'the form is there').toBeTruthy();
      type(page, { monthly: T0.draft.monthly || '', rises: 'prices', until: String(page.rv.take.years[0]) });
      const basis = await press(page, 'reviewTakeTest');
      const H = basis.rv.heldTest;
      expect(H.take.planMonthly).toBeGreaterThan(0);
      // typed exactly as the plan sets it out (to the penny), then compared count for count
      type(page, { monthly: (Math.round(H.take.planMonthly * 100) / 100).toFixed(2) });
      const r = await press(page, 'reviewTakeTest');
      expect(counts(r.rv.heldTest.take.side)).toEqual(counts(r.rv.heldTest.plan));
    }, 300000);
  }
});

describe('3. monotone on Jo', () => {
  it('more a month, or for more tax years above the plan\'s amount, never pays in full in more futures', async () => {
    const S = store(joTaking());
    const page = await fresh(null, S);
    const full = {};
    for (const until of [2027, 2033]) for (const monthly of [2400, 3000, 3600]) {
      type(page, { monthly, rises: 'prices', until });
      const r = await press(page, 'reviewTakeTest');
      full[monthly + '/' + until] = r.rv.heldTest.take.side.full;
    }
    for (const until of [2027, 2033]) { expect(full['3000/' + until]).toBeLessThanOrEqual(full['2400/' + until]); expect(full['3600/' + until]).toBeLessThanOrEqual(full['3000/' + until]); }
    for (const m of [2400, 3000, 3600]) expect(full[m + '/2033']).toBeLessThanOrEqual(full[m + '/2027']);
    expect(full['3600/2033']).toBeLessThan(full['2400/2027']);   // it moves at all
    // level in pounds buys less each year than rising with prices: never more futures in full
    type(page, { monthly: 3000, rises: 'none', until: 2033 });
    expect((await press(page, 'reviewTakeTest')).rv.heldTest.take.side.full).toBeGreaterThanOrEqual(full['3000/2033']);
  }, 600000);
});

describe('4. reading, testing and trying save nothing; Keep and Stop write only what you take', () => {
  it('Jo, locked: open, test, try, then keep, change and stop', async () => {
    const S = store(joTaking());
    const before = S.text;
    const page = await fresh(null, S);
    type(page, { monthly: 3000, rises: 'prices', until: 2029 });
    await press(page, 'reviewTakeTest');
    page.doc.getElementById('rvTryBox').open = true;
    await press(page, 'reviewTryFall');
    expect(S.text).toBe(before);
    expect(S.writes).toEqual([]);
    // each run is the page's own settings, on the page's day, with what is said laid on (one job each, never another way)
    const strat = page.jobs.filter((j) => j.type === 'strategy');
    const own = strat[0].settings;   // the page's "From today's figures" run
    // (7.32.0) the page's own run is the one on what is held; the other amounts and years are on what is held too, each on its
    // own income or years; the row "if you held what your plan holds" is the one run without it
    const said = strat.filter((j) => j.held && j.settings === own);
    expect(strat[0].held).toBeTruthy();
    for (const j of strat.filter((j) => j.pensionDraw)) expect(j.settings).toBe(own);
    expect(strat.filter((j) => !j.held).map((j) => j.settings)).toEqual([own]);
    // one job each: what is held (once), what is taken, the try; nothing run twice
    expect(said.map((j) => [!!j.held, !!j.pensionDraw])).toEqual([[true, false], [true, true], [true, true]]);
    await press(page, 'reviewTakeKeep');
    expect(S.writes).toHaveLength(1);
    expect(Object.keys(S.writes[0])).toEqual(['takingNow']);
    const kept = S.plan, was = JSON.parse(before);
    const { takingNow, ...rest } = kept;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(was));
    expect(takingNow).toEqual({ monthly: 3000, rises: 'prices', untilTaxYear: 2029, saidOn: '2026-09-30', writtenAt: JO_NOW.toISOString() });
    expect(JSON.stringify(kept.decisionTool.settings)).toBe(JSON.stringify(was.decisionTool.settings));
    expect(JSON.stringify(kept.stressTool.settings)).toBe(JSON.stringify(was.stressTool.settings));
    expect(JSON.stringify(kept.planDocument)).toBe(JSON.stringify(was.planDocument));
    await press(page, 'reviewTakeStop');
    expect(S.writes[1]).toEqual({ takingNow: null });
    const { takingNow: gone, ...after } = S.plan;
    expect(gone).toBe(null);
    expect(JSON.stringify(after)).toBe(JSON.stringify(was));
  }, 300000);
  it('a figure refused: said beside the box, nothing runs, nothing saved', async () => {
    const S = store(joTaking());
    const page = await fresh(null, S);
    const jobs = page.jobs.length;
    type(page, { monthly: '0', until: 2029 });
    const r = await press(page, 'reviewTakeTest');
    expect(r.rv.take.problems).toEqual({ monthly: 'zero' });
    expect(r.html).toContain('Type an amount above £0.');
    type(page, { monthly: '0' });
    await press(page, 'reviewTakeKeep');
    expect(page.jobs.length).toBe(jobs);
    expect(S.writes).toEqual([]);
  }, 300000);
});

describe('5. past its last tax year', () => {
  it('not in force: no row, no job with it, the form as if nothing were kept, the page as with nothing said', async () => {
    const plan = joTaking();
    const none = await fresh(plan);
    const past = await fresh({ ...plan, takingNow: { monthly: 3000, rises: 'prices', untilTaxYear: 2025, saidOn: '2025-05-01', writtenAt: '2025-05-01T09:00:00.000Z' } });
    expect(past.rv.take.kept).toBe(null);
    expect(past.rv.take.mode).toBe('form');
    expect(past.jobs.filter((j) => j.pensionDraw)).toEqual([]);
    expect(past.text).toBe(none.text);
    const bad = await fresh({ ...plan, takingNow: { monthly: 'lots', rises: 'prices', untilTaxYear: 2029 } });
    expect(bad.text).toBe(none.text);   // malformed reads as nothing said
  }, 300000);
  it('kept and in force: the row is there each time the page opens', async () => {
    const plan = { ...joTaking(), takingNow: { monthly: 3000, rises: 'prices', untilTaxYear: 2029, saidOn: '2026-09-01', writtenAt: '2026-09-01T09:00:00.000Z' } };
    const page = await fresh(plan);
    expect(page.rv.take.kept).toBeTruthy();
    // (the one-entry round) kept, what Jo takes is what the page's own test runs on: the row is the plan's amounts beside it
    expect(page.text).toContain('If you took what your plan sets out');
    expect(page.text).toContain('You take £3,000 a month before tax from your pension, rising with prices each year, until the end of tax year 2029/30.');
    expect(page.text).toContain('Kept on 1 September 2026. It is tested each time you open this page.');
  }, 300000);
});

describe('6. a try that sells nothing, or after a fall no future reaches, gives the row above (the full ladder)', () => {
  const runOf = (settings, extra) => { const p = enginePlanOf({ settings, now: JO_NOW.toISOString() }); p.mcRuns = 200; p.stride = 12; return { p, r: stressTestStrategy(settings.strategyId, { ...p, ...extra }) }; };
  // what the row shows: the share paid in full, how many fall short, what is left, when any first falls short. (A try moves
  // with markets, so on the full ladder its row has many futures where the row above has one: each of its futures is that one.)
  const sideOf = (x) => { const f = fromHereOf(x.r, x.p); return JSON.stringify({ chance: f.full / f.futures, short: f.short, left: f.left, failYears: f.failYears, endAge: f.endAge }); };
  it('Jo on the full ladder: a fall of 99% from the high (the engine holds a fall at 95% at most; no future reaches it), a sale with no ladder held', () => {
    const plan = joPlan('full-il-gilt');
    const R = at(JO_NOW, () => reviewSides(plan, { now: JO_NOW, withHeld: false }));
    const P = prescribedHeldOf(R.one.r.plan, R.one.p);
    const pd = { monthly: 2000, rises: 'prices', untilTaxYear: 2028 };
    const above = at(JO_NOW, () => runOf(R.c, { held: P, pensionDraw: pd }));
    const fall = at(JO_NOW, () => runOf(R.c, { held: { ...P, sale: { from: 'high', fall: 99, lastYears: 5 } }, pensionDraw: pd }));
    expect(fall.r.held && fall.r.held.soldTaxYears).toEqual(expect.any(Array));
    expect(JSON.parse(sideOf(above))).toEqual(expect.objectContaining({ chance: 1, short: 0, left: expect.anything() }));
    expect(sideOf(fall)).toBe(sideOf(above));
    const empty = { ...P, ladder: [] };
    const noLadder = at(JO_NOW, () => runOf(R.c, { held: empty }));
    const noLadderSale = at(JO_NOW, () => runOf(R.c, { held: { ...empty, sale: { from: 'start', fall: 20, lastYears: 10 } } }));
    expect(sideOf(noLadderSale)).toBe(sideOf(noLadder));
  }, 300000);
  it('on the page: the try on the full ladder says nothing of the rotation rule; on the ladder with rotation it does', async () => {
    const full = await fresh(withMonth(joPlan('full-il-gilt'), { total: 430000, cash: 20000, shares: 150000 }));
    full.doc.getElementById('rvTryBox').open = true;
    const a = await press(full, 'reviewTryFall');
    expect(a.text).toContain('…and after a fall (');
    expect(a.text).not.toContain('The other rows use your plan’s own rotation rule.');
    const rot = await fresh(joTaking());
    rot.doc.getElementById('rvTryBox').open = true;
    const b = await press(rot, 'reviewTryFall');
    expect(b.text).toContain('The other rows use your plan’s own rotation rule.');
  }, 300000);
});

describe('a keep that does not go through', () => {
  it('says so in plain words, never the error\'s text; a closed plan says it is closed; nothing changes on the page', async () => {
    const { TAKE_SAVE_FAILED } = await import('../src/ui/reviewView.js');
    const { PlanLockedError, PLAN_CLOSED_MESSAGE } = await import('../src/services/LockedPlanGuard.js');
    for (const [err, words] of [[new Error('network-request-failed (code 7)'), TAKE_SAVE_FAILED], [new PlanLockedError(['takingNow'], { closed: true }), PLAN_CLOSED_MESSAGE]]) {
      const S = store(joTaking());
      S.deps.saveTakingNow = async () => { throw err; };
      const page = await fresh(null, S);
      type(page, { monthly: 3000, until: 2029 });
      const r = await press(page, 'reviewTakeKeep');
      expect(r.rv.take.note).toBe(words);
      expect(r.text).not.toContain('code 7');
      expect(r.rv.take.kept).toBe(null);
    }
  }, 300000);
});

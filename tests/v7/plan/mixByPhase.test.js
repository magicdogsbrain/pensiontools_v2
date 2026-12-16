/**
 * 7.11.1 — "Your plan's mix" by phase. The phase is the one the home reads (answers/plan/read.js planPage `life`,
 * LifeStage.stageOf: agreements first, then facts). Living on it, or Moving once what is held was accepted, the page is not a
 * move: no Buy or Sell to place, no "When", no "Next", no "What skipping it costs", no totals, no lead about buying and
 * selling. On a ladder (7.12.0) it is the one reading of answers/plan/held.js: the plan's gilts beside what is held of each,
 * the cash years and the money the pension holds for them, and what else it holds (a gilt with the day it matures, a fact
 * only: it is set against no year). No order sheet; the rotation watch stays. Moving (inside the window, nothing accepted) the
 * move is as 7.10.0 built it: a gilt outside the rungs funds the ladder, whatever year it matures in (7.11.1 first made one
 * maturing in a cash year that year's cash, then took that back — gilts are often bought to mature before the year their money
 * is for). Both views read the one module (move.js).
 *
 * Alex (fictional, tests/v7/plan/_alex.js): locked ladder, living on it, months recorded, three cash years ahead, three
 * conventional gilts maturing one in each of them, two rungs part bought, shares and a fund outside the mix, £50 of cash, one sum
 * expected. Sam (fictional): a locked ladder, Moving — work stops in April 2027 — with linkers and a conventional gilt
 * maturing in its two cash years, another gilt maturing later, and a world share fund.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { moveOf } from '../../../src/answers/plan/move.js';
import { homeOf } from '../../../src/answers/plan/home.js';
import { planPage } from '../../../src/answers/plan/read.js';
import { MOVE } from '../../../src/v7/copy/move.js';
import { transitionHtml } from '../../../src/ui/components/TransitionView.js';
import { unmarked } from '../../../src/reading/mark.js';
import { transitionHeld } from '../../../src/ui/keepHoldingsUi.js';
import { moveInputs } from '../../../src/services/PlanReading.js';
import { diffHoldings, targetHoldings, yearNeedsOf } from '../../../src/services/TransitionPlanner.js';
import { entryOf, noon, corpus } from './_plans.js';
import { ALEX_TODAY as TODAY, alex, alexRaw, CONV, samRaw, SAM_CONV, asMoving } from './_alex.js';
import { heldLadder } from '../../../src/answers/plan/held.js';
import { HELD } from '../../../src/v7/copy/held.js';

const sam = (today = TODAY) => entryOf(samRaw(), today).plan;
/** Sam once what is held was accepted (7.10.0's agreement), before the month work stops: Moving by agreement. */
const samAgreed = () => {
  const raw = samRaw();
  raw.phases = { moving: { agreed: { at: '2026-11-01T10:00:00.000Z', strategyId: raw.stressTool.settings.strategyId, how: 'asHeld', heldPct: 80, entryAt: '2026-11-01T10:00:00.000Z' } } };
  return entryOf(raw, TODAY).plan;
};

describe('Living on it: "Your plan\'s mix" is what is held, never a move', () => {
  const p = alex();
  const V = moveOf([{ plan: p }], p.id, { today: TODAY });

  // Moved on purpose (7.12.0): the page is "Your plan's mix", the one reading (held.js) — the plan's gilts beside what is held,
  // the cash years against the money the pension holds, and what else it holds — and no order sheet
  it('reads the phase the home reads, and says what is held as information', () => {
    expect(planPage([{ plan: p }], p.id, 'move', { today: TODAY }).life.key).toBe('drawing');
    expect(homeOf([{ plan: p }], p.id, { today: TODAY }).stage.key).toBe('drawing');
    expect(V.phase).toBe('drawing');
    expect(V.mode).toBe('held');
    const I = V.heldInfo;
    expect(I).toEqual(heldLadder(p, { today: TODAY }));
    expect(I.kind).toBe('ladder');
    // the plan's gilts: two held below the plan's units
    expect(I.gilts.rows.filter((r) => r.state !== 'same').map((r) => [r.code, r.state, r.heldUnits, r.planUnits])).toEqual([['TR31', 'under', 2000, 15500], ['T41', 'under', 500, 7800]]);
    // restated by ruling Z3 (25 Nov 2026): a gilt held in part is held (was 12 of 14, the gilts held in full only)
    expect(I.gilts.held).toBe(I.gilts.total);
    // every line beside the plan's gilts, with the day a gilt matures and no tax year
    expect(I.lines.map((x) => [x.label, x.kind, x.matures])).toEqual([
      ['4 1/8% Treasury Gilt 2027', 'gilt', '2027-01-29'], ['4¼% Treasury Gilt 2027', 'gilt', '2027-12-07'], ['1 5/8% Treasury Gilt 2028', 'gilt', '2028-10-22'],
      ['Example Shares plc', 'fund', null], ['Vanguard FTSE All-World (Acc)', 'fund', null]]);
    for (const x of I.lines) expect(x).not.toHaveProperty('year');
    expect(I.money.cash).toBe(50);
  });

  it('the full view reads the same module and draws the same, with no Buy, Sell, totals or schedule', () => {
    const held = transitionHeld(p, p.holdings, noon(TODAY));
    // retaken in 7.12.0: transitionHeld also carries the move's readings both views word the same way
    expect(held).toMatchObject({ mode: 'held', heldInfo: V.heldInfo, heldView: V.heldView, phase: 'drawing' });
    const mi = moveInputs(p, { now: noon(TODAY) });
    // the count is marked (gilts.held, step F6): the words are read without their marks
    const html = unmarked(transitionHtml({ doc: p.planDocument, target: mi.target, diff: mi.diff, seq: null, prog: mi.prog, holdings: p.holdings, gaps: ((transitionHeld(p, p.holdings, noon(TODAY)) || {}).gaps || null), held }));
    expect(html).not.toMatch(/>Sell<|>Buy<|Totals: buy|When — a schedule|toggleTransitionDone|Next: <strong>|Things the schedule assumes/);
    expect(html).toContain(HELD.lead);
    expect(html).toContain('14 of 14 of your plan’s gilts are held: 12 in full, 2 below the plan’s units.');   // ruling Z3
    expect(html).toContain('<td data-label="When">29 January 2027</td>');
    expect(html).not.toMatch(/counted toward \d{4}|mature in those years/);
  });

  it('the home names it "Your plan\'s mix" with what is held, never moves to make', () => {
    const home = homeOf([{ plan: p }], p.id, { today: TODAY });
    const tool = home.tools.find((t) => t.id === 'move');
    expect(tool).toBeTruthy();
    expect(JSON.stringify(tool.result)).not.toMatch(/moves done|ticked/);
    // the gilts held as the page counts them; no "Optional…" (that is the move's) on the step
    expect(tool.figures).toMatchObject({ bought: V.heldInfo.gilts.held, rungs: V.heldInfo.gilts.total });
    expect(tool.result.text).toBe('14 of 14 gilts held');   // ruling Z3: a gilt held in part is held (was 12 of 14)
    expect(planPage([{ plan: p }], p.id, 'move', { today: TODAY }).steps.find((x) => x.id === 'move').notes).toEqual([]);
  });
  it('a pot plan living on it: the home says how much of the plan\'s mix is held, never moves done', () => {
    const raw = JSON.parse(JSON.stringify(corpus()['04-buckets-running']));
    const shares = raw.holdings.lines[0].value;
    raw.holdings.lines[0].value = Math.round(shares * 2 / 3);
    raw.holdings.lines[2].value = Math.round(raw.holdings.lines[2].value + shares / 3);
    const q = entryOf(raw, TODAY).plan;
    const tool = homeOf([{ plan: q }], q.id, { today: TODAY }).tools.find((t) => t.id === 'move');
    expect(tool.result.id).toBe('move.heldShare');
    expect(tool.result.text).toMatch(/^\d+% of the plan’s mix held$/);
    // read as Moving, it is the move's count, as before
    const m = entryOf(asMoving(JSON.parse(JSON.stringify(raw))), TODAY).plan;
    expect(homeOf([{ plan: m }], m.id, { today: TODAY }).tools.find((t) => t.id === 'move').result.id).toBe('move.moves');
  });
});

describe('Moving once what is held was accepted: not a move either', () => {
  it('Sam, agreed before the month work stops: the phase is Moving by agreement, the page is what is held', () => {
    const p = samAgreed();
    const pg = planPage([{ plan: p }], p.id, 'move', { today: TODAY });
    expect(pg.life).toMatchObject({ key: 'moving', by: 'agreement' });
    const V = moveOf([{ plan: p }], p.id, { today: TODAY });
    expect(V.mode).toBe('held');
    // 7.12.0: the one reading (held.js), its agreement first
    expect(V.heldInfo.agreed).toBe('2026-11-01T10:00:00.000Z');
  });
});

// Moved on purpose (7.11.1, the gilt-year guess removed): Moving, a gilt outside the rungs is sold whatever year it matures in,
// as 7.10.0 built it — never set against a cash year by its maturity
describe('Moving, nothing accepted: the move as 7.10.0 built it', () => {
  const p = sam();
  const V = moveOf([{ plan: p }], p.id, { today: TODAY });
  // retaken in 7.12.0: a line outside the ladder is money the plan does not use — no Sell list, no "Next:"; "Paying for it" instead
  it('every gilt outside the rungs, and the share fund, are money the plan does not use — whatever year the gilt matures in', () => {
    const sold = V.outside.map((s) => s.label);
    for (const l of ['1 5/8% Treasury Gilt 2028', '1¼% Index-linked Treasury Gilt 2027', '0 1/8% Index-linked Treasury Gilt 2028', '4 3/8% Treasury Gilt 2030', 'Vanguard FTSE All-World (Acc)']) expect(sold).toContain(l);
  });
  it('the cash to hold is the pension\'s cash against the cash years\' money: no row for gilts, nothing "freed"', () => {
    const diff = moveInputs(p, { now: noon(TODAY) }).diff;
    expect(diff).not.toHaveProperty('cashGilts');
    expect(diff.totals).not.toHaveProperty('cashFreed');
    expect(V.cash).not.toHaveProperty('gilts');
    const mi = moveInputs(p, { now: noon(TODAY) });
    const held = transitionHeld(p, p.holdings, noon(TODAY));
    expect(held.mode).toBe('move');
    const html = transitionHtml({ doc: p.planDocument, target: mi.target, diff: mi.diff, seq: null, prog: mi.prog, holdings: p.holdings, held });
    const title = MOVE.outside.title;
    const outsideTable = html.slice(html.indexOf(title), html.indexOf('</table>', html.indexOf(title)));
    expect(outsideTable).toContain('4 3/8% Treasury Gilt 2030');
    expect(outsideTable).toContain('1 5/8% Treasury Gilt 2028');
  });
  it('the rule is the diff\'s, for both views: each gilt outside the rungs is one more line the plan does not use', () => {
    const doc = p.planDocument;
    const target = targetHoldings(doc, { today: noon(TODAY) });
    const without = diffHoldings(p.holdings.lines.filter((l) => !SAM_CONV.some((c) => c.name === l.name)), target, { today: noon(TODAY), needs: yearNeedsOf(doc) });
    const withThem = diffHoldings(p.holdings.lines, target, { today: noon(TODAY), needs: yearNeedsOf(doc) });
    expect(withThem.outside.length).toBe(without.outside.length + SAM_CONV.length);
    expect(withThem.totals.cashHeld).toBe(without.totals.cashHeld);
  });
});

describe('Living on it: what the cash years\' lines say with the gilts and without', () => {
  // Moved on purpose (7.12.0): the cash years' need is set once against all the money the pension holds
  it('Alex without the three gilts: the cash, the shares and the fund are what the pension holds beside the plan\'s gilts', () => {
    const lines = alexRaw().holdings.lines.filter((l) => !CONV.some((c) => c.sedol === l.sedol));
    const p = alex({ lines });
    const V = moveOf([{ plan: p }], p.id, { today: TODAY });
    expect(V.heldInfo.money).toEqual({ cash: 50, gilts: 0, funds: 52000, available: 52050 });
    // 50 + 52,000 = 52,050 against 47,166.67: 4,883 more, part of it in shares and funds; no gilt pays in the cash years
  });
});

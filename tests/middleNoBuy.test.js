/**
 * 7.26.1: the one line a plan still saving on a bought way gets when its middle pot at the stop cannot buy it, in the three
 * places that give its count ("Does it last?", the Stress tester's result, "Are you paying in enough?"), said in one wording,
 * and nothing anywhere else. Made-up results only; the engine's side is tests/v7/cross/saverIsPlan.test.js.
 */
import { describe, it, expect } from 'vitest';
import { saverBlockOf, middleNoBuyLineOf } from '../src/v7/state/saverBlock.js';
import { middleNoBuyHtml } from '../src/ui/stressResultView.js';
import { HOME } from '../src/v7/copy/home.js';
import { LASTS } from '../src/v7/copy/lasts.js';
import { rankedWays } from '../src/strategies/compareRunner.js';

const WORDS = 'In the middle case your pots when work stops are not enough to buy this way of drawing; in {buys} of {n} futures they are.';
const fill = (t, s) => String(t).replace(/\{(\w+)\}/g, (_, k) => s[k]);

describe('the wording', () => {
  it('"Does it last?" and "Are you paying in enough?" say it in the same words, telling, never instructing', () => {
    expect(LASTS.rows.middleNoBuy).toBe(WORDS);
    expect(HOME.saver.lines.middleNoBuy).toBe(WORDS);
    expect(WORDS).not.toMatch(/should|run-up|bridge|tab\b/i);
    expect(LASTS.verdict['lasts.subContractBought']).toMatch(/^Once bought, every year is paid by contract/);
  });
});

describe('"Are you paying in enough?" (saverBlock.js)', () => {
  const verdict = { ok: true, notes: { aimMonthly: '£1,800', stopAge: 62 } };
  const run = (extra) => ({ status: 'done', result: { status: 'ok', sentences: { verdictLine: 'x' }, verdict: { band: 'no' }, ...extra } });
  it('says the line once, with the count, when the middle pot cannot buy the way', () => {
    const b = saverBlockOf(verdict, run({ boughtAtStop: { middleBuys: false, buys: 390, n: 1000 } }));
    const lines = b.lines.filter((l) => l.id === 'middleNoBuy');
    expect(lines).toEqual([{ id: 'middleNoBuy', slots: { buys: '390', n: '1,000' } }]);
    expect(fill(HOME.saver.lines.middleNoBuy, lines[0].slots)).toBe('In the middle case your pots when work stops are not enough to buy this way of drawing; in 390 of 1,000 futures they are.');
  });
  it('the Saving page reads the same line from the same result (middleNoBuyLineOf)', () => {
    expect(middleNoBuyLineOf({ boughtAtStop: { middleBuys: false, buys: 390, n: 1000 } })).toEqual({ id: 'middleNoBuy', slots: { buys: '390', n: '1,000' } });
    expect(middleNoBuyLineOf({})).toBe(null);
    expect(middleNoBuyLineOf(null)).toBe(null);
  });
  it('says nothing of it otherwise', () => {
    expect(saverBlockOf(verdict, run({})).lines.some((l) => l.id === 'middleNoBuy')).toBe(false);
    expect(saverBlockOf(verdict, run({ boughtAtStop: null })).lines.some((l) => l.id === 'middleNoBuy')).toBe(false);
  });
});

describe('the Stress tester\'s result (stressResultView.js middleNoBuyHtml)', () => {
  it('nothing for a result with no mark, or one that cannot be bought', () => {
    expect(middleNoBuyHtml(null, {})).toBe('');
    expect(middleNoBuyHtml({ affordable: false, middleBuys: false }, {})).toBe('');
    expect(middleNoBuyHtml({ affordable: true }, {})).toBe('');
  });
});

describe('the full view\'s ranking (compareRunner.js rankedWays)', () => {
  it('gives a way whose middle pot at the stop cannot buy it no place, as when it could not be bought; every other way as before', () => {
    const score = () => 1;
    const S = { 'full-il-gilt': { affordable: true, middleBuys: false }, 'pots-and-valves': { affordable: true }, 'floor-the-schedule': { affordable: false } };
    expect(rankedWays(S, {}, null, score).map((w) => w.id)).toEqual(['pots-and-valves']);
  });
});

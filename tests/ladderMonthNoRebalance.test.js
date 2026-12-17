/**
 * A month recorded on a gilt ladder keeps no pot move (F1b, item 4). Every person and figure here is made up.
 *
 * Jo (tests/helpers/joHeld.js) draws on the gilt ladder with rotation. The Decision tool's pot rule still worked out a move
 * between shares and bonds for her month ("Move £… Bond→Equity") and the record kept it, though her way of drawing has no
 * pot floors and never gives that move. The record now keeps none; a ladder month kept before with such words, flagged or
 * read from the plan's way, says no move on History.
 */
import { describe, it, expect } from 'vitest';
import { joPlan, withMonth } from './helpers/joHeld.js';
import { recordMovesOf } from '../src/services/PlanRuleWords.js';

describe('no rebalance kept for a way that pays by contract', () => {
  it('Jo’s month: the record is a ladder month and keeps no move', () => {
    const plan = withMonth(joPlan(), { total: 430000, cash: 20000, shares: 150000 });
    const rec = plan.decisionTool.history[plan.decisionTool.history.length - 1];
    expect(rec.contract).toBe(true);
    expect(rec.rebal).toBe('');
    expect(recordMovesOf(rec)).toEqual([]);
  });
  it('a ladder month kept before, with the pot rule’s words: no move said, flagged or read from the plan’s way', () => {
    const old = { date: '2026-09', rebal: 'Move £150,000 Bond→Equity' };
    expect(recordMovesOf({ ...old, contract: true })).toEqual([]);
    expect(recordMovesOf(old, { contract: true })).toEqual([]);
    // a Pots & Valves month keeps its move, as before
    expect(recordMovesOf({ ...old, contract: false }, { contract: true }).length).toBe(1);
    expect(recordMovesOf(old).length).toBe(1);
  });
});

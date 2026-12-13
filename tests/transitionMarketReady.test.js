/**
 * The full view's Transition tab (7.15.0) reads the plan by class and by year (services/MovingByClass.js movingOf): no
 * list of what is held is diffed, no gilt is read and nothing waits for market prices of its own.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

describe('loadTransitionUI reads by class', () => {
  it('works through the one reading, movingOf, and diffs no list of holdings', () => {
    const src = readFileSync('index.html', 'utf8');
    const at = src.indexOf('window.loadTransitionUI = async function');
    const body = src.slice(at, src.indexOf('async function saveTransitionPart', at));
    expect(body).toContain('movingOf(');
    expect(body).toContain('movingPageHtml(');   // 7.17.0: the Moving tab's page (src/ui/movingPageUi.js), movingHtml inside it
    for (const reader of ['transitionHeld(', 'diffHoldings(', 'transitionGaps(', 'targetHoldings(', 'transitionSequence(', 'getActiveHoldings(']) expect(body.indexOf(reader), reader).toBe(-1);
  });
});

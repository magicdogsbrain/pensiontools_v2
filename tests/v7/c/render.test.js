/**
 * Question C's named states hold what answerC gives today for their own inputs.
 * The states are tests/v7/states/c/*.json (frozen; restamp the answers with tests/v7/states/restamp-answers.mjs --question c).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { answerC, SCHEMA_C } from './_c.js';
import { parseDraft } from '../../../src/answers/shared/validate.js';

const DIR = join(process.cwd(), 'tests/v7/states/c');
const NAMES = [
  'front-door', 'numbers-blank', 'numbers-half-typed-with-an-error', 'numbers-couple-open', 'numbers-more-open',
  'answer-nothing-entered', 'answer-working', 'answer-first', 'answer-F1', 'answer-F2', 'answer-F3', 'answer-updating',
  'answer-take', 'answer-small-pot', 'answer-pensions-only', 'answer-pensions-only-later', 'answer-nothing', 'answer-assumed-open', 'answer-failed',
  'soon-e', 'not-found',
  // still paying in (the reported 55-year-old, 1 Oct 2026); the same with the start left alone; the closed years
  'numbers-paying-in', 'answer-paying-in', 'answer-paying-in-default', 'answer-closed-years',
  // a couple who stop work in different years: one stopped, from now; the other stopping next year (6.20.0, B1)
  'numbers-apart', 'answer-apart',
  // "Try the bad years" under the answer (7.9.0): the strip pressed and its rows, and while it works
  'answer-stress-done', 'answer-stress-working'
];
const load = (name) => JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf8'));
const MADE = JSON.parse(readFileSync(join(process.cwd(), 'tests/v7/states/made-with.json'), 'utf8'));


describe('the states hold what the answer function gives today', () => {
  const pinned = NAMES.filter((n) => load(n).answers.c.result && !MADE.patched.includes(n));
  it('there are pinned answers to check', () => expect(pinned.length).toBeGreaterThan(3));
  it.each(pinned)('%s', (name) => {
    const state = load(name);
    const result = state.answers.c.result;
    // The answer on screen belongs to the inputs it was worked out from (answer-updating shows the one before).
    const fresh = answerC(result.inputs, { today: state.env.today, futures: result.basis.futures, seed: result.basis.seed, trace: false });
    expect(fresh, 'run tests/v7/states/restamp-answers.mjs --question c').toEqual(result);
  }, 120000);
});


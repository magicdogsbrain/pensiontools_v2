/**
 * Question B's named states and words: every pinned answer is the real answerB (re-run in tests/v7/states/states.slow.test.js),
 * the boxes the input list requires, and the grid's pay-ins as the input list's rule.
 * The states are tests/v7/states/b/*.json (frozen; restamp the answers with tests/v7/states/restamp-answers.mjs).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCHEMA_B } from './_b.js';
import { money } from '../../../src/answers/shared/format.js';
import { gridToShow } from '../../../src/answers/shared/schemaParts.js';

const DIR = join(process.cwd(), 'tests/v7/states/b');
/** The brief's named states for B (4.13). */
const NAMES = [
  'numbers-blank', 'numbers-split-open', 'numbers-level', 'answer-nothing-entered', 'answer-working', 'answer-first', 'answer-B1',
  'answer-B2-on-course', 'answer-B4-before-57', 'answer-out-of-reach', 'answer-have', 'answer-B5-couple', 'answer-failed', 'answer-retired',
  'choices-B1', 'choices-on-course',
  // a share of pay, said and tried as a share (research/saving-enough-and-check-in.md 3, release step R1): Sam, fictional
  'answer-share', 'choices-share'
];
const load = (name) => JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf8'));
const MADE = JSON.parse(readFileSync(join(DIR, '_made-with.json'), 'utf8'));
const set = (path, value) => ({ type: 'draft/set', q: 'b', path, value });
const withResult = NAMES.filter((n) => load(n).answers.b.result);
const answers = NAMES.filter((n) => n.startsWith('answer-') && load(n).answers.b.result && load(n).answers.b.status !== 'failed');

describe('B: the named states', () => {

  it('every answer in a state is the real answerB — nothing is hand-made (re-run in tests/v7/states/states.slow.test.js)', () => {
    expect(MADE.answer).toBe('src/answers/b/answer.js');
    expect(MADE.patched).toEqual([]);
    for (const name of withResult) expect(load(name).answers.b.result.basis.futures, name).toBeGreaterThan(0);
  });
});

describe('B, step 1: what have you saved, and what are you paying in?', () => {

  it('a single person types five things (age, pot, what goes in, the age in mind, spending); four with a level', () => {
    const required = (values) => SCHEMA_B.fields.filter((f) => f.required && Object.entries(f.when || {}).every(([p, w]) => (values[p] ?? SCHEMA_B.fields.find((x) => x.path === p).default) === w));
    expect(required({}).map((f) => f.path)).toEqual(['you.pot', 'you.age', 'you.payIn.total', 'stop.age', 'spend.amount']);
    expect(required({ 'spend.kind': 'level' }).length).toBe(5);       // the level is required too — but it is a choice, not typed
  });

});

describe('B, step 3: stop later, pay in more, or both', () => {
  it('the grid\'s pay-ins are the input list\'s rule (gridToShow)', () => {
    const state = load('choices-B1');
    const r = state.answers.b.result;
    // the grid is built around the answer: the stop-later age and the pay-in that gets there (one test everywhere)
    const rule = gridToShow(r.inputs, { today: state.env.today }, { stopLater: r.levers.stopLater ? r.levers.stopLater.age : null, needed: r.payIn.needed });
    expect(r.grid.payIns).toEqual(rule.payIns);
  });
});


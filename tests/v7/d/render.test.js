/**
 * Question D's named states: every pinned answer is the real answerD (re-run in tests/v7/states/states.slow.test.js), the three
 * headrooms, a lever not opened, and each draft parsing to the inputs its answer was worked out from.
 * The states are tests/v7/states/d/*.json (frozen; restamp the answers with tests/v7/states/restamp-answers.mjs). Made up: Alex and Sam.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCHEMA_D } from './_d.js';
import { parseDraft } from '../../../src/answers/shared/validate.js';
import { FRONT } from '../../../src/v7/copy/common.js';

const DIR = join(process.cwd(), 'tests/v7/states/d');
/** The named states of D. */
const NAMES = [
  'numbers-blank', 'numbers-couple-open', 'numbers-more-open', 'numbers-still-working', 'numbers-way-in',
  'answer-nothing-entered', 'answer-working', 'answer-first', 'answer-D1', 'answer-yes', 'answer-no', 'answer-D2-couple', 'answer-D3-invested',
  'answer-D5-closed', 'answer-D7-work', 'answer-fall', 'answer-pensions-only', 'answer-assumed-open', 'answer-updating', 'answer-failed',
  'keep-no-answer', 'keep-D1',
  // "Try the bad years" under the answer (7.9.0): the strip pressed and its rows, and while it works
  'answer-stress-done', 'answer-stress-working'
];
const load = (name) => JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf8'));
const MADE = JSON.parse(readFileSync(join(DIR, '_made-with.json'), 'utf8'));
const withResult = NAMES.filter((n) => load(n).answers.d.result);

describe('D: the named states', () => {
  it('every answer in a state is the real answerD — nothing is hand-made (re-run in tests/v7/states/states.slow.test.js)', () => {
    expect(MADE.answer).toBe('src/answers/d/answer.js');
    expect(MADE.patched).toEqual([]);
    expect(MADE.futures).toBe(1000);
    for (const name of withResult) expect(load(name).answers.d.result.basis.futures, name).toBe(name === 'answer-first' ? 100 : 1000);
  });
});

describe('D: the answer step', () => {
  it('the three headrooms are all drawn somewhere: more (a yes), less (a no), and the band', () => {
    expect(load('answer-yes').answers.d.result.headroom.kind).toBe('more');
    expect(load('answer-no').answers.d.result.headroom.kind).toBe('less');
    expect(load('answer-D1').answers.d.result.verdict).toBe('close');
  });
});

describe('D: the levers, tried on the answer\'s own lives (answer-D.md 3.6, 3.7)', () => {
  it('a lever not opened costs nothing: the answer without a lever holds no work and no fall', () => {
    const r = load('answer-D1').answers.d.result;
    expect(r.work).toBe(null);
    expect(r.fall).toBe(null);
  });
});

describe('D: the drafts', () => {
  it('the draft of each named answer parses to the inputs the answer was worked out from', () => {
    for (const name of withResult) {
      const s = load(name);
      if (s.answers.d.status === 'working' && name === 'answer-updating') continue;
      const parsed = parseDraft(SCHEMA_D, s.draft.d.values, s.env);
      expect(parsed.ok, name).toBe(true);
      expect(parsed.inputs, name).toEqual(s.answers.d.result.inputs);
    }
  });
});

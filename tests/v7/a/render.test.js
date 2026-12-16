/**
 * Question A's named states and words: every pinned answer is the real answerA (re-run in tests/v7/states/states.slow.test.js),
 * the boxes the input list requires, the levels' monthly figures, and every field with its label and its sentences.
 * The states are tests/v7/states/a/*.json (frozen; restamp the answers with tests/v7/states/restamp-answers.mjs).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCHEMA_A } from './_a.js';
import { money } from '../../../src/answers/shared/format.js';
import { spendLevelAMonth } from '../../../src/answers/shared/schemaParts.js';
import { A } from '../../../src/v7/copy/a.js';

const DIR = join(process.cwd(), 'tests/v7/states/a');
/** The brief's named states for A (4.13). */
const NAMES = [
  'numbers-blank', 'numbers-carried-from-c', 'numbers-part-time-open', 'numbers-couple-open', 'numbers-more-open',
  'answer-nothing-entered', 'answer-working', 'answer-first', 'answer-A1', 'answer-yes', 'answer-no', 'answer-ages', 'answer-ages-none',
  'answer-A4', 'answer-A3-part-time', 'answer-A2-couple', 'answer-stop-now', 'answer-updating', 'answer-partial', 'answer-failed',
  'answer-retired', 'ages-A1', 'keep-no-answer'
];
const load = (name) => JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf8'));
const MADE = JSON.parse(readFileSync(join(DIR, '_made-with.json'), 'utf8'));
const withResult = NAMES.filter((n) => load(n).answers.a.result);

describe('A: the named states', () => {

  it('every answer in a state is the real answerA — nothing is hand-made (re-run in tests/v7/states/states.slow.test.js)', () => {
    expect(MADE.answer).toBe('src/answers/a/answer.js');
    expect(MADE.patched).toEqual([]);
    for (const name of withResult) expect(load(name).answers.a.result.basis.futures, name).toBeGreaterThan(0);
  });
});

describe('A, step 1: what have you got, and when would you stop?', () => {

  it('a single person types four things (A: age, pot, the age in mind, spending); a couple adds the partner\'s age', () => {
    const required = (values) => SCHEMA_A.fields.filter((f) => f.required && Object.entries(f.when || {}).every(([p, w]) => (values[p] ?? SCHEMA_A.fields.find((x) => x.path === p).default) === w));
    expect(required({}).map((f) => f.path)).toEqual(['you.pot', 'you.age', 'stop.age', 'spend.amount']);
    expect(required({ 'spend.kind': 'level' }).length).toBe(4);           // the level is a choice, not something typed
  });

  it('a level picked: the monthly figure in A\'s words is the rule\'s figure', () => {
    for (const household of ['single', 'couple']) {
      for (const level of ['minimum', 'moderate', 'comfortable']) {
        expect(A.levels[household][level], `${household} ${level}`).toBe(money(spendLevelAMonth(household, level)));
      }
    }
  });

});

describe('A: the words and the input list agree', () => {
  it('every field path has a label; every choice has words for each option', () => {
    for (const f of SCHEMA_A.fields) {
      expect(A.fields[f.path]?.label, f.path).toBeTruthy();
      for (const o of f.options || []) expect(A.fields[f.path].options[o], `${f.path}: ${o}`).toBeTruthy();
      if (f.type === 'yesNo') expect(A.fields[f.path].options.yes && A.fields[f.path].options.no, f.path).toBeTruthy();
    }
    expect(Object.keys(A.fields).sort()).toEqual(SCHEMA_A.fields.map((f) => f.path).sort());
  });
  it('every message a field can get has a sentence — its own, or the one for its kind; every rule its own', () => {
    for (const f of SCHEMA_A.fields.filter((x) => ['money', 'age', 'percent', 'count'].includes(x.type))) {
      for (const id of ['required', 'notANumber', 'tooLow', 'tooHigh']) expect(A.fields[f.path].errors?.[id] || A.errors[f.type][id], `${f.path} ${id}`).toBeTruthy();
    }
    for (const rule of SCHEMA_A.rules) expect(A.fields[rule.fields[0]].errors[rule.id], rule.id).toBeTruthy();
  });
});

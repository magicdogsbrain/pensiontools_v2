/**
 * The named states under tests/v7/states/<q>/ are frozen data now: the pages that drew them were retired after 7.32.0, and
 * the builder that made them went with those pages. The tests that remain read only the answers pinned inside them
 * (`answers[q].result`, made by src/answers/<q>/answer.js) and the inputs each was worked out from.
 *
 * When an answer function changes on purpose and tests/v7/states/states.slow.test.js (or tests/v7/c/render.test.js) says a
 * pinned answer no longer matches, this works each pinned answer out again from its own inputs and its own basis (the day,
 * the futures, the seed and the detail it was made with), exactly as those tests do, and writes back only that answer.
 * Every other byte of each state is left as it is. Read the difference before it is committed.
 *
 *   node tests/v7/states/restamp-answers.mjs                 every question (a, b, c, d)
 *   node tests/v7/states/restamp-answers.mjs --question c    one question
 *   node tests/v7/states/restamp-answers.mjs --check         writes nothing; lists the states whose answer moved
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { answerA } from '../a/_a.js';
import { answerB } from '../b/_b.js';
import { answerC } from '../c/_c.js';
import { answerD } from '../d/_d.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ANSWER = { a: answerA, b: answerB, c: answerC, d: answerD };
const arg = (name) => { const i = process.argv.indexOf(name); return i === -1 ? null : process.argv[i + 1]; };
const CHECK = process.argv.includes('--check');
const only = arg('--question');
if (only && !ANSWER[only]) throw new Error(`--question must be one of ${Object.keys(ANSWER).join(', ')}`);

/** The folder of each question's states, and its note of what was hand-made (none, since the answers are real). */
const folderOf = (q) => join(HERE, q);
const patchedOf = (q) => {
  for (const name of ['_made-with.json', '../made-with.json']) {
    try {
      const made = JSON.parse(readFileSync(join(folderOf(q), name), 'utf8'));
      if (q === 'c' || name === '_made-with.json') return made.patched || [];
    } catch { /* no note */ }
  }
  return [];
};

let moved = 0;
let checked = 0;
for (const q of only ? [only] : Object.keys(ANSWER)) {
  const patched = patchedOf(q);
  for (const file of readdirSync(folderOf(q)).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort()) {
    const name = file.slice(0, -5);
    if (patched.includes(name)) continue;
    const path = join(folderOf(q), file);
    const text = readFileSync(path, 'utf8');
    const state = JSON.parse(text);
    const r = state.answers && state.answers[q] && state.answers[q].result;
    if (!r) continue;
    checked++;
    const env = { today: r.basis.today, futures: r.basis.futures, seed: r.basis.seed, trace: false, ...(r.basis.detail ? { detail: r.basis.detail } : {}) };
    const fresh = JSON.parse(JSON.stringify(ANSWER[q](r.inputs, env)));
    if (JSON.stringify(fresh) === JSON.stringify(r)) continue;
    moved++;
    console.log(`${q}/${name}: the pinned answer moved${CHECK ? '' : ' — written'}`);
    if (CHECK) continue;
    state.answers[q].result = fresh;
    writeFileSync(path, JSON.stringify(state, null, 2) + '\n');
  }
}
console.log(`${checked} pinned answers checked, ${moved} ${CHECK ? 'moved' : 'written'}.`);
if (CHECK && moved) process.exitCode = 1;

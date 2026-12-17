/**
 * I-SS1 — a spend that is the same every year is today's answer, byte for byte (research/v7/spending-shape.md 9.1).
 *
 * answers.flat.json was written on 2 Oct 2026 from the answers as committed in 6.20.2 (ce0903a), BEFORE the spending shape
 * reached them: the cases of tests/v7/shared/flatCorpus.mjs (the 6.19.0 same-year corpus, every fixture and its swap,
 * couples who stop in different years, people of 54 to 57 around the 2028 rise), each with a hash of its WHOLE result —
 * every figure, every word of every sentence, what was assumed and the warnings, every key in its order — under Node 24,
 * and under Node 20 (what CI runs) where that Node works a last bit differently (`byNode`).
 *
 * The ONE change allowed: the 2028 drawdown note now shows for everyone it applies to (agreed 2 Oct 2026: "the 2028
 * drawdown warning for everyone it applies to"), where before only a couple who stop in different years had it. A case
 * whose pinned answer had no such note may gain it — the warning `drawdown-2028`, and nothing else: the test takes that one
 * warning out and the rest must hash as pinned. The cases that gain it are listed in the file (`gains2028`, by index), so
 * a case starting or stopping to gain it fails too; tests/v7/shared/drawdown2028.test.js holds who it is said to.
 *
 * The SECOND change allowed (6.22.0, decided 2 Oct 2026): how savings grow. A case with money in savings (or B's
 * savings set aside for the years before a pension opens) moves — its savings grow as "Mostly cash" unless chosen, where
 * the pinned code grew them at a fixed 3% a year, and its words say so; it is listed in answers.savingsGrowth.json with
 * the hash it gives now (savingsGrowthMoves.mjs; V7_PIN_SAVINGS=1). Every other case hashes as pinned.
 *
 * A THIRD move (27 Oct 2026, with the night run's fixes): case 84 — a couple whose partner's pension is closed 23 years, a
 * 3% charge — moved again when B's closed-years floor stopped carrying a life £5,000,000 of pension cannot (stopAt.js
 * savingsNeeded: only a run-out before every pension is open counts; tests/v7/b/exceptions.md, "Fixed on 27 Oct 2026"):
 * its savings pay-in had been null, nothing reaching the closed years, and is now a figure. It holds savings, so its new
 * hash is in answers.savingsGrowth.json as the moved cases' are, the reason noted there.
 *
 * And (16 Nov 2026) C's reading at the amount tried, added beside what the answer said before: taken out before the hash,
 * as the 2028 note is, and required wherever an amount is tried (takeReading.mjs).
 *
 * V7_PIN=1 re-pins (only ever from the code the file names); V7_PIN_NODE=1 adds this Node's hashes where they differ.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { answerA } from '../a/_a.js';
import { answerB } from '../b/_b.js';
import { answerC } from '../c/_c.js';
import { flatCases, hashOf, whoIn2028, whoNamed2028 } from './flatCorpus.mjs';
import { movesOf, holdsSavings, PIN_SAVINGS } from './savingsGrowthMoves.mjs';
import { r1MovesOf, PIN_R1 } from './r1Moves.mjs';
import { levelMovesOf, PIN_LEVELS } from './levelMoves.mjs';
import { oneClockMovesOf, spMonthsCase, PIN_ONE_CLOCK } from './oneClockMoves.mjs';
import { pensionOpensMovesOf, opensCase, PIN_PENSION_OPENS } from './pensionOpensMoves.mjs';
import { closedCountMovesOf, closedCase, PIN_CLOSED_COUNT } from './closedCountMoves.mjs';
import { readsTake, withoutTakeReading } from './takeReading.mjs';

const FILE = resolve(process.cwd(), 'tests/v7/shared/answers.flat.json');
const ANSWER = { a: answerA, b: answerB, c: answerC };
const NODE = process.versions.node.split('.')[0];
const NOTE = 'drawdown-2028';

/** The result with the 2028 note taken out (the one change a pinned case may show). */
function without2028(r) {
  if (!Array.isArray(r.warnings) || !r.warnings.some((w) => w.id === NOTE)) return r;
  return { ...r, warnings: r.warnings.filter((w) => w.id !== NOTE) };
}
const has2028 = (r) => Array.isArray(r.warnings) && r.warnings.some((w) => w.id === NOTE);

if (process.env.V7_PIN === '1' || process.env.V7_PIN_NODE === '1') {
  const old = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null;
  const cases = flatCases().map((x, k) => {
    const r = withoutTakeReading(ANSWER[x.q](x.inputs, x.env));
    if (process.env.V7_PIN === '1') return { ...x, hash: hashOf(r), had2028: has2028(r) };
    const was = old.cases[k];
    const h = hashOf(old.gains2028 && old.gains2028.includes(k) ? without2028(r) : r);
    return h === was.hash ? was : { ...was, byNode: { ...(was.byNode || {}), [NODE]: h } };
  });
  writeFileSync(FILE, JSON.stringify({
    pinnedFrom: '6.20.2 (ce0903a), before the spending shape', node: process.env.V7_PIN === '1' ? NODE : old.node,
    gains2028: old ? old.gains2028 || [] : [], cases
  }, null, 0).replace(/\{"q":/g, '\n{"q":') + '\n');
}

const CORPUS = JSON.parse(readFileSync(FILE, 'utf8'));
const wanted = (x) => (x.byNode && x.byNode[NODE]) || x.hash;

describe('I-SS1: a flat spend is today\'s answer, byte for byte (the 2028 note the one change allowed)', () => {
  it('the corpus is what it says: every question, singles and couples, apart and together, nothing of the shape answered', () => {
    expect(CORPUS.cases.length).toBe(flatCases().length);
    for (const q of ['a', 'b', 'c']) expect(CORPUS.cases.filter((x) => x.q === q).length, q).toBeGreaterThan(40);
    expect(CORPUS.cases.filter((x) => x.inputs.household === 'couple' && x.inputs.partner && x.inputs.partner.stop).length).toBeGreaterThan(15);
    for (const x of CORPUS.cases) expect(JSON.stringify(x.inputs)).not.toMatch(/"then"|fallsPct|"steps"|"shape"/);
    // the cases are the generator's, in its order (a case moved would hash against another's pin)
    flatCases().forEach((x, k) => expect(JSON.stringify([x.q, x.inputs, x.env]), `case ${k}`).toBe(JSON.stringify([CORPUS.cases[k].q, CORPUS.cases[k].inputs, CORPUS.cases[k].env])));
  });

  const MOVES = movesOf('flat');
  const R1 = r1MovesOf('flat');
  const LV = levelMovesOf('flat');
  const OC = oneClockMovesOf('flat');
  const PO = pensionOpensMovesOf('flat');
  const CC = closedCountMovesOf('flat');
  for (const q of ['a', 'b', 'c']) {
    it(`question ${q.toUpperCase()}: every case hashes as pinned, the 2028 note aside, and only the listed cases gain it; how savings grow on the cases with savings`, () => {
      const moved = [];
      const gained = [];
      const named = [];
      const savings = [];
      CORPUS.cases.forEach((x, k) => {
        if (x.q !== q) return;
        const read = ANSWER[q](x.inputs, x.env);
        // C's reading at the amount tried (takeReading.mjs), added beside what the answer said before: taken out, as the
        // 2028 note is; every C answer with an amount tried carries it
        if (q === 'c' && typeof x.inputs.take === 'number' && read.status === 'ok' && !readsTake(read)) moved.push(`case ${k}: no reading at the amount tried`);
        const r = withoutTakeReading(read);
        const gains = has2028(r) && !x.had2028;
        if (gains) gained.push(k);
        const h = hashOf(gains ? without2028(r) : r);
        // the levels (7.8.0, levelMoves.mjs): every case moved on purpose, by its keys, to its level pin
        if (PIN_LEVELS) LV.record(k, h);
        if (LV.has(k)) {
          if (holdsSavings(q, r) && (q === 'b' || MOVES.has(k))) savings.push(k);
          // (7.36.0, oneClockMoves.mjs) a case with a State Pension age with months moves to its one-clock pin; no other moves
          const oc = spMonthsCase(x.inputs, x.env) && h !== LV.wanted(k);
          if (PIN_ONE_CLOCK && oc) OC.record(k, h);
          if (OC.has(k) && !spMonthsCase(x.inputs, x.env)) moved.push(`case ${k} is pinned for one clock without a State Pension age with months`);
          // (7.36.0, pensionOpensMoves.mjs) when the pension opens, one date; and B's "no amount lasts" says why: a case near the
          // pension age, or B saying a pension cannot be touched, moves to its pin; no other moves
          const before = OC.has(k) ? OC.wanted(k) : LV.wanted(k);
          if (PIN_PENSION_OPENS && opensCase(q, x.inputs, r) && h !== before) PO.record(k, h);
          if (PO.has(k) && !opensCase(q, x.inputs, r)) moved.push(`case ${k} is pinned for when the pension opens without someone near the pension age`);
          // (7.39.0, closedCountMoves.mjs) a year before the pension opens that is not paid counts as short: a case drawing from 57
          // or younger moves to its pin; no other moves
          const opened = PO.has(k) ? PO.wanted(k) : before;
          if (PIN_CLOSED_COUNT && closedCase(q, x.inputs, r) && h !== opened) CC.record(k, h);
          if (CC.has(k) && !closedCase(q, x.inputs, r)) moved.push(`case ${k} is pinned for the closed years' count without drawing from 57 or younger`);
          if (LV.holds(k) && h !== (CC.has(k) ? CC.wanted(k) : opened)) moved.push(`case ${k} (${x.from}, levels, gave ${h}): ${JSON.stringify(x.inputs)}`);
        } else if (q === 'b') {
          // R1 (r1Moves.mjs): every B answer moved on purpose — said straight, with what would be enough — to its R1 pin
          if (holdsSavings(q, r)) savings.push(k);
          if (PIN_R1) R1.record(k, h);
          if (h !== R1.wanted(k)) moved.push(`case ${k} (${x.from}, R1): ${JSON.stringify(x.inputs)}`);
        } else if (holdsSavings(q, r) && h !== wanted(x)) {
          // how savings grow (6.22.0): money in savings, so the answer moved — away from its pin, to its new one
          savings.push(k);
          if (PIN_SAVINGS) MOVES.record(k, h);
          if (!MOVES.has(k) || h !== MOVES.wanted(k)) moved.push(`case ${k} (${x.from}, savings): ${JSON.stringify(x.inputs)}`);
        } else if (h !== wanted(x)) moved.push(`case ${k} (${x.from}): ${JSON.stringify(x.inputs)}`);
        else if (MOVES.has(k)) moved.push(`case ${k} is listed as moved, and hashes as pinned`);
        // the note names exactly the people the dates say it applies to (worked out on its own: flatCorpus.mjs whoIn2028)
        const want = whoIn2028(q, x.inputs, r);
        const got = whoNamed2028(r);
        if (JSON.stringify(want) !== JSON.stringify(got)) named.push(`case ${k} (${x.from}): named ${JSON.stringify(got)}, the dates say ${JSON.stringify(want)}`);
      });
      if (PIN_SAVINGS) MOVES.save();
      if (PIN_R1 && q === 'b') R1.save();
      if (PIN_LEVELS) LV.save();
      if (PIN_ONE_CLOCK) OC.save();
      if (PIN_PENSION_OPENS) PO.save();
      if (PIN_CLOSED_COUNT) CC.save();
      expect(moved).toEqual([]);
      // a case that moved with how savings grow may gain the note with it — its shown stop moved before 6 April 2028 (case
      // 237: "show me ages" at 54, £80,000 of savings, now 55); its new pin holds the rest, and `named` checks the note
      expect(gained.filter((k) => CORPUS.gains2028.includes(k) || !savings.includes(k))).toEqual(CORPUS.gains2028.filter((k) => CORPUS.cases[k].q === q));
      expect(named).toEqual([]);
      for (const k of MOVES.keys().filter((i) => CORPUS.cases[i] && CORPUS.cases[i].q === q)) expect(savings, `case ${k} is listed as moved without savings`).toContain(k);
    }, 240_000);
  }
});

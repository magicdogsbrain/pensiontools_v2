/**
 * Same-year couples and single people get today's answers, byte for byte (research/v7/couples-different-years.md 4.4,
 * 9.1 I1 and 9.3 P4) — the three answers this time, not the engine (that is apart.identity.test.js).
 *
 * answers.sameYear.json was written on 1 Oct 2026 by the 6.19.0 answers (src/answers/a, b and c as committed in 6.19.0),
 * BEFORE couples who stop in different years reached them: the fixtures of A, B and C, and random inputs from each
 * question's own input list with the new questions never answered (the partner's stop, the pay line, the tax-free part,
 * "I've already stopped") — singles and couples stopping in the same year, "show me ages", the every-age table, B's
 * grid, C with a take. Each case holds its inputs, its env (20 futures) and a hash of the WHOLE result: every figure,
 * every word of every sentence, what was assumed and the warnings, every key in its order.
 *
 * `hash` was taken under Node 24. Node 20 (what CI runs) works a handful of these out a last bit differently — the 6.19.0
 * answers themselves, unchanged: a share of the pots such as 0.4183657540143565 against …567 — so a case whose hash
 * differs there carries `byNode["20"]`, taken under Node 20 from the 6.19.0 answers as committed (2 Oct 2026). Each Node
 * is held to 6.19.0 on that Node, byte for byte.
 *
 * The ONE change allowed since (agreed 2 Oct 2026): the 2028 drawdown note now shows for everyone it applies to, where in
 * 6.19.0 nobody here had it. The cases that gain it are listed below (GAINS_2028, by index); for those the test takes that
 * one warning (`drawdown-2028`) out and the rest must hash as 6.19.0 did. answers.flat.test.js holds who it names.
 *
 * The SECOND change allowed (6.22.0, decided 2 Oct 2026): how savings grow. A case with money in savings (or B's
 * savings set aside for the years before a pension opens) moves — its savings grow as "Mostly cash" unless chosen, where
 * 6.19.0 grew them at a fixed 3% a year, and its words say so; it is listed in answers.savingsGrowth.json with the hash it
 * gives now (savingsGrowthMoves.mjs). Every other case hashes as 6.19.0 did.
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
 * Delete one release after 6.20.0, with sameYear.v1/.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { answerA } from '../a/_a.js';
import { answerB } from '../b/_b.js';
import { answerC } from '../c/_c.js';
import { VERSION } from '../../../src/constants.js';
import { movesOf, holdsSavings, PIN_SAVINGS } from './savingsGrowthMoves.mjs';
import { r1MovesOf, PIN_R1 } from './r1Moves.mjs';
import { levelMovesOf, PIN_LEVELS } from './levelMoves.mjs';
import { oneClockMovesOf, spMonthsCase, PIN_ONE_CLOCK } from './oneClockMoves.mjs';
import { pensionOpensMovesOf, opensCase, PIN_PENSION_OPENS } from './pensionOpensMoves.mjs';
import { closedCountMovesOf, closedCase, PIN_CLOSED_COUNT } from './closedCountMoves.mjs';
import { readsTake, withoutTakeReading } from './takeReading.mjs';

const CASES = JSON.parse(readFileSync(resolve(process.cwd(), 'tests/v7/shared/answers.sameYear.json'), 'utf8'));
const ANSWER = { a: answerA, b: answerB, c: answerC };
// The result carries the app's version (basis.engineVersion); the pins were taken at 6.19.0, so that one stamp is read
// as 6.19.0 and everything else is compared byte for byte.
const PINNED_AT = '6.19.0';
const stamped = (text) => text.split(`"engineVersion":"${VERSION}"`).join(`"engineVersion":"${PINNED_AT}"`);
const hash = (r) => createHash('sha256').update(stamped(JSON.stringify(r))).digest('hex').slice(0, 24);
const NODE = process.versions.node.split('.')[0];
/** The hash 6.19.0 gave for a case on this Node (see the head of this file). */
const wanted = (x) => (x.byNode && x.byNode[NODE]) || x.hash;
/**
 * The cases that gain the 2028 note (people of 54 or 55 today who first draw before 6 April 2028), by index — the same
 * indices as answers.flat.json's first 171 cases, which are these. Nothing else of theirs may move.
 */
// (21 and 55, step P4 fix round 2: a couple of 55 or 54, already drawing, with a partner of 18 whose pension is closed. On
// the household model's own run their answer missed the note; on the two kept plans, the route every couple from now
// takes, it is said, to the person answers.flat's own check (flatCorpus whoIn2028) names for the same two cases.)
const GAINS_2028 = [21, 24, 32, 38, 42, 43, 50, 55, 58, 99, 102, 112, 116, 120, 121, 124, 138, 155, 157, 163];
const without2028 = (r) => ({ ...r, warnings: r.warnings.filter((w) => w.id !== 'drawdown-2028') });

describe('same-year couples and single people: today\'s answers, byte for byte', () => {
  it('the corpus is what it says: every question, couples and singles, nothing of the new questions answered', () => {
    for (const q of ['a', 'b', 'c']) expect(CASES.filter((x) => x.q === q).length, q).toBeGreaterThan(20);
    expect(CASES.filter((x) => x.inputs.household === 'couple').length).toBeGreaterThan(40);
    for (const x of CASES) {
      const text = JSON.stringify(x.inputs);
      expect(text).not.toMatch(/taxFreeTaken|untilBothStop|"already"/);
      expect(x.inputs.partner && x.inputs.partner.stop).toBeFalsy();
    }
  });

  const MOVES = movesOf('sameYear');
  const R1 = r1MovesOf('sameYear');
  const LV = levelMovesOf('sameYear');
  const OC = oneClockMovesOf('sameYear');
  const PO = pensionOpensMovesOf('sameYear');
  const CC = closedCountMovesOf('sameYear');
  for (const q of ['a', 'b', 'c']) {
    it(`question ${q.toUpperCase()}: every case hashes as it did in 6.19.0, the 2028 note aside on the listed cases, and how savings grow on the cases with savings`, () => {
      const moved = [];
      const gained = [];
      const savings = [];
      CASES.forEach((x, k) => {
        if (x.q !== q) return;
        const read = ANSWER[q](x.inputs, x.env);
        // C's reading at the amount tried (takeReading.mjs), added beside what the answer said before: taken out, as the
        // 2028 note is; every C answer with an amount tried carries it
        if (q === 'c' && typeof x.inputs.take === 'number' && read.status === 'ok' && !readsTake(read)) moved.push(`case ${k}: no reading at the amount tried`);
        const r = withoutTakeReading(read);
        const gains = (r.warnings || []).some((w) => w.id === 'drawdown-2028');
        if (gains) gained.push(k);
        const got = hash(gains ? without2028(r) : r);
        // the levels (7.8.0, levelMoves.mjs): every case moved on purpose, by its keys, to its level pin
        if (PIN_LEVELS) LV.record(k, got);
        if (LV.has(k)) {
          if (holdsSavings(q, r) && (q === 'b' || MOVES.has(k))) savings.push(k);
          // (7.36.0, oneClockMoves.mjs) a case with a State Pension age with months moves to its one-clock pin; no other moves
          const oc = spMonthsCase(x.inputs, x.env) && got !== LV.wanted(k);
          if (PIN_ONE_CLOCK && oc) OC.record(k, got);
          if (OC.has(k) && !spMonthsCase(x.inputs, x.env)) moved.push(`case ${k} is pinned for one clock without a State Pension age with months`);
          // (7.36.0, pensionOpensMoves.mjs) when the pension opens, one date; and B's "no amount lasts" says why: a case near the
          // pension age, or B saying a pension cannot be touched, moves to its pin; no other moves
          const before = OC.has(k) ? OC.wanted(k) : LV.wanted(k);
          if (PIN_PENSION_OPENS && opensCase(q, x.inputs, r) && got !== before) PO.record(k, got);
          if (PO.has(k) && !opensCase(q, x.inputs, r)) moved.push(`case ${k} is pinned for when the pension opens without someone near the pension age`);
          // (7.39.0, closedCountMoves.mjs) a year before the pension opens that is not paid counts as short: a case drawing from 57
          // or younger moves to its pin; no other moves
          const opened = PO.has(k) ? PO.wanted(k) : before;
          if (PIN_CLOSED_COUNT && closedCase(q, x.inputs, r) && got !== opened) CC.record(k, got);
          if (CC.has(k) && !closedCase(q, x.inputs, r)) moved.push(`case ${k} is pinned for the closed years' count without drawing from 57 or younger`);
          if (LV.holds(k) && got !== (CC.has(k) ? CC.wanted(k) : opened)) moved.push(`case ${k} (levels, gave ${got}): ${JSON.stringify(x.inputs)}`);
          return;
        }
        if (q === 'b') {
          // R1 (r1Moves.mjs): every B answer moved on purpose — said straight, with what would be enough — to its R1 pin
          if (holdsSavings(q, r)) savings.push(k);
          if (PIN_R1) R1.record(k, got);
          if (got !== R1.wanted(k)) moved.push(`case ${k} (R1): ${JSON.stringify(x.inputs)}`);
        } else if (holdsSavings(q, r) && got !== wanted(x)) {
          // how savings grow (6.22.0): money in savings, so the answer moved — away from 6.19.0, to its new pin
          savings.push(k);
          if (PIN_SAVINGS) MOVES.record(k, got);
          if (!MOVES.has(k) || got !== MOVES.wanted(k)) moved.push(`case ${k} (savings): ${JSON.stringify(x.inputs)}`);
        } else if (got !== wanted(x)) moved.push(`case ${k}: ${JSON.stringify(x.inputs)}`);
        else if (MOVES.has(k)) moved.push(`case ${k} is listed as moved, and hashes as 6.19.0 did`);
      });
      if (PIN_SAVINGS) MOVES.save();
      if (PIN_R1 && q === 'b') R1.save();
      if (PIN_LEVELS) LV.save();
      if (PIN_ONE_CLOCK) OC.save();
      if (PIN_PENSION_OPENS) PO.save();
      if (PIN_CLOSED_COUNT) CC.save();
      expect(moved).toEqual([]);
      expect(gained).toEqual(GAINS_2028.filter((k) => CASES[k].q === q));
      // every case listed as moved for this question holds savings
      for (const k of MOVES.keys().filter((i) => CASES[i] && CASES[i].q === q)) expect(savings, `case ${k} is listed as moved without savings`).toContain(k);
      expect(savings.length, q).toBeGreaterThan(0);
    }, 120_000);
  }
});

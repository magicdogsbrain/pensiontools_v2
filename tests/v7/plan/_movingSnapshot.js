/**
 * The readings 7.12.0 must leave exactly as they were (heldOneReader.test.js): a locked ladder read as Moving, nothing
 * accepted, with and without lines marked "Keep this"; and a pot plan living on it with a line kept. Not a test file. The JSON beside it was written from main (v7.11.1)
 * before the held-phase readers were changed.
 * The readings were taken on the gilt market of the day they were written (until 7.15.0, the built-in copy of
 * 13 November 2026, without the ISINs, which no reading uses), never on the copy the nightly refresh brings: a fixed gilt's worth at today's prices reads the
 * inflation curve, so the day's file would move the pin by itself (7.13.0).
 * Retaken in 7.15.0, when no gilt price or curve is read any more: a fixed gilt kept as a stand-in is worth its pounds less
 * the one inflation figure the yields imply (cash less real), so its worth in today's money moved (Alex's £34,416 -> £34,649;
 * Sam's £10,233 -> £10,315, and the cash and spare beside it by the same). Nothing else in these readings moved.
 */
import { gapsOf, gapsView } from '../../../src/answers/plan/gaps.js';
import { moveOf } from '../../../src/answers/plan/move.js';
import { asMoving, samRaw, alexRaw } from './_alex.js';
import { entryOf, corpus } from './_plans.js';
import { TODAY, alexLines } from './_alexLiving.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';


const marked = (lines) => lines.map((l) => (l.ticker === 'TG29' ? { ...l, keep: { as: 'rung', taxYears: [2028] } } : l.ticker === 'VWRP' ? { ...l, keep: { as: 'mine', fundsGaps: true } } : l));
export const MOVING = {
  alexMovingPlain: () => asMoving(alexRaw({ lines: alexLines() })),
  alexMovingMarked: () => asMoving(alexRaw({ lines: marked(alexLines()) })),
  samMoving: () => samRaw(),
  samMovingMarked: () => { const p = samRaw(); p.holdings.lines = p.holdings.lines.map((l, i) => (i === p.holdings.lines.length - 1 ? { ...l, keep: { as: 'rung', taxYears: [2028] } } : l)); return p; },
  // a pot plan living on it, a line kept by choice: pot plans read as before in every phase
  potLivingMarked: () => { const p = JSON.parse(JSON.stringify(corpus()['04-buckets-running'])); p.holdings.lines = p.holdings.lines.map((l, i) => (i === 0 ? { ...l, keep: { as: 'mine', fundsGaps: true } } : l)); return p; }
};
const pick = (v) => (v && v.found ? { mode: v.mode, heldInfo: v.heldInfo, status: v.status, buy: v.buy, sell: v.sell, hold: v.hold, keep: v.keep, cash: v.cash, cashInfo: v.cashInfo, standIn: v.standIn, kept: v.kept, covered: v.covered, gaps: v.gaps } : v);
export function movingReadings() {
  const out = {};
  try {
    for (const [name, make] of Object.entries(MOVING)) {
      const plan = entryOf(make(), TODAY).plan;
      out[name] = JSON.parse(JSON.stringify({ gaps: gapsView(gapsOf(plan, { today: TODAY })), move: pick(moveOf([{ plan }], plan.id, { today: TODAY })) }));
    }
  } finally { }
  return out;
}

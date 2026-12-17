/**
 * Review, Where you are now: one block, one source, the later of the two (F1b, item 4). Every person and figure is made up.
 *
 * Kim (tests/helpers/kimLock.js), locked, records December 2026 on 14 December and, later the same day, says what she holds
 * on the plan's card. The Review's figures said "from your record for December 2026" while the line under them gave her
 * pension by class "from what you said you hold on 14 December 2026": two readers of what is held, one taking the record on
 * the tie of months, the other the statement said after it (HeldToday's rule for a statement said on a locked plan). The
 * rule now lives in the one list of what is held (DrawingPot.heldCandidatesOf), so every reader takes the statement.
 */
import { describe, it, expect } from 'vitest';
import { at } from './helpers/joOneAnswer.js';
import { kimBeforeLock, lockKim, kimMonth } from './helpers/kimLock.js';
import { statedHeldPatch, heldTodayOf } from '../src/services/HeldToday.js';
import { effectiveStressSettings, potsAsRecordedFor } from '../src/services/PlanReading.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { figuresLead } from '../src/ui/reviewView.js';
import { contextFor } from '../src/reading/context.js';

const REC = new Date(2026, 11, 14, 13, 0, 0);
const SAID = new Date(2026, 11, 14, 15, 0, 0);
const TYPED = { shares: '120000', bonds: '380000', cash: '30000', other: '', isa: '15000', taxable: '' };

function kim() {
  const rec = kimMonth(lockKim(kimBeforeLock()).plan, { total: 538000, cash: 20000, isa: 15000 }, { now: REC, month: '2026-12' }).plan;
  const P = at(SAID, () => statedHeldPatch(rec, TYPED, { now: SAID, settings: effectiveStressSettings(rec, { now: SAID }) }));
  if (!P.ok) throw new Error(JSON.stringify(P));
  return { ...rec, ...P.patch };
}

describe('Where you are now reads one source: the statement said after the record', () => {
  it('the figures, the pension by class and what is held today all read what Kim said on 14 December', () => {
    const plan = kim();
    at(SAID, () => {
      const H = heldTodayOf(plan, { settings: effectiveStressSettings(plan, { now: SAID }) });
      expect(H).toMatchObject({ from: 'typed' });
      const R = potsAsRecordedFor(plan, { now: SAID });
      expect(R.source).toBe('typed');
      expect(R.pension).toBe(530000);
      const rv = reviewBaseOf(plan, contextFor(plan, { now: SAID }), { settings: effectiveStressSettings(plan, { now: SAID }) });
      expect(rv.figures.from).toBe('held');
      expect(rv.figures.pots.find((x) => x.key === 'pension').value).toBe(530000);
      expect(rv.figures.byClass).toMatchObject({ from: 'typed', shares: 120000, bonds: 380000, cash: 30000 });
      const lead = figuresLead(rv);
      expect(lead).toMatch(/^Your figures are what you hold, .*14 December 2026/);
      expect(lead).not.toMatch(/record for December 2026/);
    });
  });
});

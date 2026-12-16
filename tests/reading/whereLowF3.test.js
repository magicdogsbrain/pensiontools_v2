/**
 * The plan's 1-in-10 bad line under "Where you are" (lead4.md D24, R8; step F3): the planner's strip says it when the pot
 * is below it or between it and the middle (PlanDocumentView whereAmIPotText), one figure, marked `pot.planLow`: the
 * reading's own 1-in-10 figure (PlanReading.whereAmIFor), to the pound.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { corpus, entryOf, TODAY } from '../v7/plan/_plans.js';
import { whereAmIFor } from '../../src/services/PlanReading.js';
import { whereAmIPotText } from '../../src/ui/components/PlanDocumentView.js';
import { money } from '../../src/reading/format.js';

const lowIn = (html) => { const m = /data-fact="pot\.planLow">([^<]*)</.exec(String(html || '')); return m ? m[1] : null; };

describe('the 1-in-10 bad line: said in the cases that need it, the reading\'s figure', () => {
  const C = corpus();
  const rows = Object.keys(C).map((k) => {
    const e = entryOf(C[k], TODAY);
    let w = null; try { w = whereAmIFor(e.plan, { now: new Date(TODAY + 'T12:00:00Z') }); } catch { w = null; }
    const pot = w && w.pot ? w.pot : null;
    return { k, pot, shown: pot ? lowIn(whereAmIPotText(pot)) : null };
  });
  it('below the line or between it and the middle: the line\'s figure, once; otherwise not said', () => {
    for (const r of rows) {
      // a verdict on the band (the reading's own: PlanReading potReading), the pot below the line or between it and the middle
      const onBand = r.pot && (r.pot.verdict || (r.pot.band ? 'band' : null)) === 'band';
      const low = onBand && (r.pot.band === 'below p10' || r.pot.band === 'p10–p50');
      expect(r.shown, r.k).toBe(low ? money(r.pot.p10) : null);
    }
    expect(rows.filter((r) => r.shown).length).toBeGreaterThan(0);   // the corpus has pots near the line (a running Buckets plan, a moved plan)
  });
});

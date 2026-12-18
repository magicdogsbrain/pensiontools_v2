/**
 * (7.44.0) The Stress tester's cards in the one count's words (src/ui/strategyCountWords.js): on a plan whose only years not paid
 * in full are before a pension opens, the row of the chance says "Chance of falling short" and why (never the engine's own
 * label, "Chance the plan is cut"), the row of when says when the futures fall short in the one count's words, and the way that
 * buys every year to an age and draws the rest from what is invested leads with the one count (never "ran out before the
 * horizon"). On a plan whose pension is open nothing changes but that way's lead.
 *
 * Alex (tests/helpers/alexFromStop.js, made up): stopped at 52, his pension closed until September 2031, his £42,000 ISA short of
 * the tax years 2028/29 to 2031/32. Every figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { alexStopPlan, ALEX_STOP_OPEN } from './helpers/alexFromStop.js';
import { alexPlan } from './helpers/alexPots.js';
import { contextFor } from '../src/reading/context.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { chanceRowOf, whenShortRowOf, strategyCountLeadHtml } from '../src/ui/strategyCountWords.js';

const now = ALEX_STOP_OPEN;
function runOf(plan, way) {
  const T = testTodayOf(plan, contextFor(plan, { now }), { planOf: (s) => enginePlanOf({ settings: s, now: now.toISOString() }) });
  const p = enginePlanOf({ settings: { ...T.settings, strategyId: way }, now: now.toISOString() });
  p.mcRuns = 60; p.stride = 36;
  return { p, r: stressTestStrategy(way, p) };
}

describe('years before the pension opens that the ISA cannot pay', () => {
  for (const way of ['pots-and-valves', 'bridge-and-engine']) {
    const { p, r } = runOf(alexStopPlan({ way }), way);
    it(way + ': the row of the chance in the one count’s words, never the engine’s label', () => {
      expect(r.ruinLabel).toBe('chance a year is not paid in full, the years before the pension opens included');
      expect(chanceRowOf(r, p)).toEqual({ label: 'Chance of falling short', hint: 'as none pays the years before your pension opens in full' });
    });
    it(way + ': the row of when says every future first falls short in 2028/29, at 54', () => {
      expect(whenShortRowOf(r, p)).toEqual({ label: 'When it fell short', text: 'Every one first falls short at age 54, the first year before your pension opens that your other savings cannot pay in full.' });
    });
  }
  it('bridge-and-engine: the card’s lead is the one count (none of the futures pays in full, and why)', () => {
    const { p, r } = runOf(alexStopPlan({ way: 'bridge-and-engine' }), 'bridge-and-engine');
    const lead = strategyCountLeadHtml(r, p, { hist: '100%', failAge: r.signature.failAgeP10, why: false });
    expect(lead).toMatch(/^<strong>Of 60 futures, none pays in full for all 44 years, as none pays the years before your pension opens in full\./);
    expect(lead).toContain('In the real histories, 100% fall short.');
    expect(lead).not.toMatch(/ran out|cut/);
  });
});

describe('a plan whose pension is open', () => {
  it('the rows read as before: a way that cuts keeps its label, no row of when is given', () => {
    const { p, r } = runOf(alexPlan('pots-and-valves'), 'pots-and-valves');
    expect(chanceRowOf(r, p)).toEqual(r.ruinLabel ? { label: 'Chance the plan is cut', hint: r.ruinLabel } : { label: 'Chance of falling short', hint: null });
    expect(whenShortRowOf(r, p)).toBeNull();
  });
});

/**
 * Before you stop (7.17.0, services/BeforeStop.js): facts with their dates and figures, gov.uk pages, ticks and put-aways
 * saved on the plan. Made-up people: Alex, 30, stopping at 50 (the life timeline's own fixture, typed again here).
 */
import { describe, it, expect } from 'vitest';
import { beforeStopOf, beforeStopPatch, BEFORE_STOP_IDS, BEFORE_STOP_RULES_YEAR, RULE_FIGURES } from '../src/services/BeforeStop.js';
import { beforeStopHtml } from '../src/ui/beforeStopView.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { getStressSettings } from '../src/storage/StressRepository.js';
import { deriveTiming } from '../src/services/PlanTiming.js';

const NOW = new Date(2026, 11, 13, 12);
const raw = { ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, currentAge: 30, currentAgeAsOf: '2026-12-13', spStartDate: '1 March 2064', spWeeklyAmount: 230, statePension: 11960,
  retired: false, retireAge: 50, duration: 40, baseSalary: 24000, equityMin: 32000, bondMin: 6000, cashTarget: 2000, isaBalance: 30000 };
const s = { ...raw, shapeAgeNow: deriveTiming(raw, NOW).shapeAgeNow };
const plan = (extra = {}) => ({ id: 'P', stressTool: { settings: s }, ...extra });

describe('the facts', () => {
  const T = lifeTimelineOf(plan(), { now: NOW, settings: s });
  const F = beforeStopOf(plan(), T, { now: NOW });
  it('six facts in order, each with a gov.uk page, each rule with its tax year, none instructing', () => {
    expect(F.map((f) => f.id)).toEqual(BEFORE_STOP_IDS);
    for (const f of F) {
      expect(f.link.href).toMatch(/^https:\/\/www\.gov\.uk\//);
      expect(f.text).not.toMatch(/\bshould\b|\bmust\b|run-up/i);
      expect(f.ticked).toBeNull();
    }
    for (const id of ['opens', 'taxFree', 'payInLimit', 'emergencyTax']) expect(F.find((f) => f.id === id).text).toContain(BEFORE_STOP_RULES_YEAR);
  });
  it('the dates and figures are the plan\'s own: the pension opening as the timeline says it, the State Pension age, the way the tax-free part is taken', () => {
    expect(F.find((f) => f.id === 'opens').text).toContain(T.marks.find((m) => m.kind === 'pensionOpens').words);
    expect(F.find((f) => f.id === 'statePension').text).toMatch(/^Your plan has your State Pension from 68/);
    expect(F.find((f) => f.id === 'taxFree').text).toContain('£268,275');
    expect(F.find((f) => f.id === 'taxFree').text).toContain('a quarter of each payment tax-free (assumed, as nothing was chosen)');
    expect(F.find((f) => f.id === 'payInLimit').text).toContain('£10,000');
    expect(RULE_FIGURES).toEqual({ lumpSumAllowance: 268275, moneyPurchaseAllowance: 10000, taxFreeShare: 0.25 });
  });
  it('a tick is kept with its day; put away for good, a fact is gone; untick takes the tick back', () => {
    let t = beforeStopPatch({ mixToday: { shares: 1 } }, 'emergencyTax', 'tick', { at: '2026-12-13' });
    expect(t.mixToday).toEqual({ shares: 1 });
    t = beforeStopPatch(t, 'passesTo', 'gone', { at: '2026-12-13' });
    const G = beforeStopOf(plan({ transition: t }), T, { now: NOW });
    expect(G.map((f) => f.id)).not.toContain('passesTo');
    expect(G.find((f) => f.id === 'emergencyTax').ticked).toBe('2026-12-13');
    t = beforeStopPatch(t, 'emergencyTax', 'untick');
    expect(beforeStopOf(plan({ transition: t }), T, { now: NOW }).find((f) => f.id === 'emergencyTax').ticked).toBeNull();
    expect(() => beforeStopPatch(t, 'nothing', 'tick')).toThrow();
  });
  it('drawn: a tick box and a put-away button each, the handlers named', () => {
    const h = beforeStopHtml(F);
    for (const id of BEFORE_STOP_IDS) { expect(h).toContain('data-testid="bsTick-' + id + '"'); expect(h).toContain('data-testid="bsGone-' + id + '"'); }
    expect(h).toContain('tickBeforeStop(');
    expect(beforeStopHtml([])).toContain('You have put every fact here away.');
  });
});

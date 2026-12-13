/**
 * Every inline handler the Moving tab draws (7.17.0) is one the page's handler grammar (src/ui/inlineHandlers.js) can read.
 * A handler it cannot read throws when the event fires and does nothing: until 7.17.0's fix round, the "Start moving" box
 * said `setMoveWindow(+this.value)`, which has no place in the grammar, so choosing a length saved nothing. Made-up people
 * only: Alex saving (his saving mix and his plan's differ, then the same), Alex locked, and Pat drawing.
 */
import { describe, it, expect } from 'vitest';
import { parse } from '../src/ui/inlineHandlers.js';
import { movingPageHtml } from '../src/ui/movingPageUi.js';
import { movingOf } from '../src/services/MovingByClass.js';
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { bridgeOfTimeline } from '../src/services/Bridge.js';
import { bridgeHtml, bridgeWaysHtml } from '../src/ui/bridgeView.js';
import { beforeStopOf } from '../src/services/BeforeStop.js';
import { beforeStopHtml } from '../src/ui/beforeStopView.js';
import { timelineHtml } from '../src/ui/lifeTimelineView.js';
import { getStressSettings } from '../src/storage/StressRepository.js';
import { deriveTiming } from '../src/services/PlanTiming.js';

const NOW = new Date(2026, 11, 13, 12, 0, 0);
const base = () => ({ ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, chargesPct: 0.5 });
const saved = (s) => ({ ...s, shapeAgeNow: deriveTiming(s, NOW).shapeAgeNow });
const ALEX = () => saved({ ...base(), currentAge: 30, currentAgeAsOf: '2026-12-13', spStartDate: '1 March 2064', spWeeklyAmount: 230, statePension: 11960,
  retired: false, retireAge: 50, duration: 40, baseSalary: 24000, equityMin: 32000, bondMin: 6000, cashTarget: 2000, isaBalance: 30000 });
const PAT = () => saved({ ...base(), currentAge: 61, currentAgeAsOf: '2024-11-06', firstTaxYear: 2024, retired: true, retireAge: null, duration: 29, baseSalary: 26500,
  equityMin: 200000, bondMin: 100000, cashTarget: 20000, isaBalance: 15000, spStartDate: '11 May 2030', spWeeklyAmount: 216.85, statePension: 12000 });

/** Every data-on-* attribute's text in a piece of HTML (the quotes as drawn: `&quot;` and `&#39;` read back). */
function handlersOf(html) {
  const out = [];
  for (const m of html.matchAll(/data-on-[a-z]+="([^"]*)"/g)) out.push(m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
  return out;
}
const readable = (html) => handlersOf(html).filter((h) => { try { parse(h); return false; } catch (e) { return true; } });

function page(plan, settings) {
  const M = movingOf(plan, { now: NOW, settings });
  return { M, html: movingPageHtml(plan, M, { now: NOW, settings, plans: [], movingOpts: { locked: !!(plan.decisionTool && plan.decisionTool.settings.locked) }, win: null }) };
}

describe('the Moving page: every handler it draws is one the grammar reads', () => {
  const alex = ALEX();
  // the saving mix is the level chosen for the saving years; Alex's plan draws on 80% shares, so cautious differs
  const level = (l) => ({ saving: { strategy: { level: l, endTarget: 'drawdown', at: '2026-12-01T12:00:00.000Z' } } });
  const differ = { id: 'A', stressTool: { settings: alex }, phases: level('cautious') };
  const same = { id: 'B', stressTool: { settings: alex } };
  const locked = { ...differ, id: 'C', decisionTool: { settings: { locked: true } } };
  const pat = PAT();
  const drawing = { id: 'D', stressTool: { settings: pat } };
  const cases = [['a saver whose mixes differ', differ, alex], ['a saver whose mixes are the same', same, alex], ['a locked plan', locked, alex], ['someone drawing', drawing, pat]];
  for (const [name, plan, s] of cases) {
    it(name, () => {
      const { html } = page(plan, s);
      expect(handlersOf(html).length).toBeGreaterThan(0);
      expect(readable(html)).toEqual([]);
    });
  }
  it('the cases are what they say', () => {
    expect(page(differ, alex).M.sameMix).toBe(false);
    expect(page(same, alex).M.sameMix).toBe(true);
    expect(page(drawing, pat).M.stopped).toBe(true);
    expect(page(differ, alex).html).toContain('data-on-change="setMoveWindow(this.value)"');
    expect(page(locked, alex).html).toMatch(/id="mvWindow"[^>]* disabled/);
  });
  it('the other pieces drawn this release: the timeline, the years before the State Pension and their ways, the facts', () => {
    const plan = { id: 'A', stressTool: { settings: alex } };
    const T = lifeTimelineOf(plan, { now: NOW, settings: alex });
    const B = bridgeOfTimeline(T, alex, { count: 50 });
    const rows = [{ id: 'asPlanned', status: 'done', chance: 0.4 }, { id: 'stopLater', status: 'done', chance: 0.5 }];
    for (const html of [timelineHtml(T, { id: 't' }), bridgeHtml(B, T), bridgeWaysHtml(rows, B, { partTime: 15000 }), beforeStopHtml(beforeStopOf(plan, T, { now: NOW }))]) expect(readable(html)).toEqual([]);
    expect(handlersOf(bridgeHtml(B, T)).length + handlersOf(beforeStopHtml(beforeStopOf(plan, T, { now: NOW }))).length).toBeGreaterThan(0);
  });
  it('a handler the grammar cannot read is caught (the old box)', () => {
    expect(readable('<select data-on-change="setMoveWindow(+this.value)">')).toHaveLength(1);
  });
});

/**
 * Every inline handler the 7.18.0 pages draw is one the page's handler grammar (src/ui/inlineHandlers.js) can read: the month
 * card's "Hide for now", "Don't show again" and "Show again", This period's link to the Review, and Over the years (which
 * draws none). A handler the grammar cannot read throws when the event fires and does nothing.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { parse } from '../src/ui/inlineHandlers.js';
import { buildDecisionHTML, setAlertAwayCheck, alertKeyOf } from '../src/ui/components/DecisionPanel.js';
import { thisPeriodHtml } from '../src/ui/thisPeriodView.js';
import { overTheYearsHtml } from '../src/ui/overTheYearsView.js';
import { overTheYearsOf } from '../src/services/OverTheYears.js';
import { isTaskKey } from '../src/answers/plan/tasks.js';

function handlersOf(html) {
  const out = [];
  for (const m of html.matchAll(/data-on-[a-z]+="([^"]*)"/g)) out.push(m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
  return out;
}
const unreadable = (html) => handlersOf(html).filter((h) => { try { parse(h); return false; } catch (e) { return true; } });

const month = { sippDraw: 1500, isaDraw: 0, totalMonthlyNet: 1300, monthlyTax: 200, source: 'Cash', drawFromCash: 1500, equity: 100000, bond: 50000, cash: 20000, adjEquityMin: 0, adjBondMin: 0, adjCashTarget: 0, pa: 12570, brl: 50270, hrl: 125140, taxPaidMonthly: 200, taxPaidYTD: 200, taxProjectedAnnual: 2400,
  alerts: [{ message: 'Your ISA covers the years before the State Pension.', severity: 'info', type: 'isa-bridge' }, { message: 'Tax Boost: +£10', severity: 'success', type: 'tax-boost' }, { message: 'Cash low', severity: 'danger', type: 'low-cash' }] };

afterEach(() => setAlertAwayCheck(null));

describe('7.18.0 handlers parse', () => {
  it('the month card: each alert can be put away, and its keys are task keys the plan stores', () => {
    setAlertAwayCheck(() => false);
    const html = buildDecisionHTML(month);
    const hs = handlersOf(html).filter((h) => h.startsWith('putAlert'));
    expect(hs).toEqual(["putAlertAway('alert.isaBridge','notNow')", "putAlertAway('alert.isaBridge','done')", "putAlertAway('alert.taxBoost','notNow')", "putAlertAway('alert.taxBoost','done')"]);
    expect(unreadable(html)).toEqual([]);
    for (const t of ['isa-bridge', 'tax-boost', 'pension-closed', 'cash-replenish', 'bed-and-isa', 'windfall']) expect(isTaskKey(alertKeyOf(t))).toBe(true);
  });

  it('an alert put away is not drawn; the count and "Show it again" are, and parse', () => {
    setAlertAwayCheck((k) => k === 'alert.isaBridge');
    const html = buildDecisionHTML(month);
    expect(html).not.toContain('Your ISA covers');
    expect(html).toContain('Tax Boost');
    expect(html).toContain('One note for this month is put away.');
    expect(handlersOf(html)).toContain('putAlertsBack(); return false;');
    expect(unreadable(html)).toEqual([]);
  });

  it('with no way to store it (no check handed in), alerts show without buttons', () => {
    const html = buildDecisionHTML(month);
    expect(html).toContain('Your ISA covers');
    expect(html).not.toContain('putAlertAway');
  });

  it('This period\'s link and Over the years parse', () => {
    const tp = { base: { phase: 'drawing', hasRecords: true, today: '2026-12-12', changed: { record: null }, comingUp: [], pays: { stored: 24000, started: true, bands: { pa: 12570, brl: 50270, hrl: 125140 } } }, entries: 1, latest: '2026-11', lastsState: 'working', points: [], levels: [] };
    const h = thisPeriodHtml(tp);
    expect(handlersOf(h).length).toBeGreaterThan(0);
    expect(unreadable(h)).toEqual([]);
    const o = overTheYearsOf([{ date: '2026-01-15', equity: 1000, sipp: 10 }, { date: '2026-02-15', equity: 990, sipp: 10 }]);
    expect(unreadable(overTheYearsHtml(o, {}))).toEqual([]);
  });
});

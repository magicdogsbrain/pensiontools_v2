/**
 * The Pots & Valves year table in the years before a pension opens (7.44.0): it reads the one count's own reader of those
 * years (p.pensionLock: what each closed year spends of the money outside the pension, held at its value in today's money) and
 * carries into the year the pension opens what the count carries, so the table and the count agree on which years are paid.
 * Before, the table grew that money its own way (prices less 1%, less charges) and could leave short a year the count pays.
 *
 * Alex (tests/helpers/alexFromStop.js, made up): stopped at 52, £22,400 a year before tax (£20,434 after tax on the 2026/27
 * bands), the pension closed until September 2031 (65 months from April 2026; year 0 pays its last 4 months). Every figure is
 * made up.
 */
import { describe, it, expect } from 'vitest';
import { alexStopDraft, alexStopPlan, ALEX_STOP_OPEN } from './helpers/alexFromStop.js';
import { alexPlan } from './helpers/alexPots.js';
import { asRead } from './helpers/joOneAnswer.js';
import { contextFor } from '../src/reading/context.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { yearTablesOf, yearTablesText, closedPaidOf, partYearOf } from '../src/reading/yearTable.js';
import { generateDrawdownSchedule } from '../src/services/DrawdownService.js';

const now = ALEX_STOP_OPEN;
function tableOf(plan, at = now) {
  const T = testTodayOf(plan, contextFor(plan, { now: at }), { planOf: (s) => enginePlanOf({ settings: s, now: at.toISOString() }) });
  const p = enginePlanOf({ settings: T.settings, now: at.toISOString() });
  return { T, p, t: yearTablesOf({ settings: T.settings, strategyId: T.settings.strategyId || 'pots-and-valves', p, now: at }) };
}
const alexWith = ({ isa, taxable = 0 }) => { const d = alexStopDraft({ isa }); d.stressTool.settings.taxableStart = taxable; return asRead(d, now); };
const P = 1.025;   // the table's prices a year

describe('an ISA the count says pays every year before the pension opens', () => {
  const { p, t } = tableOf(alexWith({ isa: 98000 }));
  it('the count pays every closed year', () => {
    expect(p.pensionLock.unpaid.every((v) => v === 0)).toBe(true);
    // spent: £6,811.33 (4 months), £20,434 four times, £8,514.17 (the 5 closed months of 2031/32): £97,061.50; £938.50 left
    expect(Math.round(p.isa)).toBe(939);
  });
  it('the year the pension opens is paid in full in the table too (before: £20,165 to spend, the ISA run dry)', () => {
    const y5 = t.schedule[5];
    // the ISA at the start of 2031/32 is what the count carries: (£938.50 + £8,514.17) in today's money, at five years' prices
    expect(y5.isaLeft).toBe(Math.round(9452.67 * P ** 5));   // £10,695
    expect(y5.isa).toBe(Math.round(8514.17 * P ** 5));       // £9,633: the closed months as the count pays them
    expect(y5.spendable).toBe(23119);
  });
  it('each closed year spends what the count spends, at that year’s prices; the ISA is held at its value', () => {
    expect(t.schedule.slice(0, 5).map((r) => r.isa)).toEqual([6811, Math.round(20434 * P), Math.round(20434 * P ** 2), Math.round(20434 * P ** 3), Math.round(20434 * P ** 4)]);
    expect(t.schedule[1].isaLeft).toBe(Math.round((98000 - 6811.33) * P));   // £93,468 (before: £92,094)
  });
  it('the caption says how those years are counted, in one sentence', () => {
    expect(yearTablesText(t).closed).toBe('Until your pension opens in September 2031, each year here is paid as the test counts it: from your money outside the pension (your ISA, and any other savings), kept at its value in today’s money, with no growth beyond prices and no charges taken, so a year it cannot pay in full shows less to spend.');
  });
});

describe('an ISA that runs short before the pension opens', () => {
  const { p, t } = tableOf(alexStopPlan());
  it('the year it runs short shows what the count pays (before: £14,738), and the years after it nothing', () => {
    // 2028/29: £42,000 − £6,811.33 − £20,434 = £14,754.67 in today's money, at two years' prices
    expect(Math.round(p.pensionLock.spent[2])).toBe(14755);
    expect(t.schedule[2].isa).toBe(Math.round(14754.67 * P ** 2));   // £15,502
    expect(t.schedule[2].spendable).toBe(15502);
    expect([t.schedule[3].spendable, t.schedule[4].spendable]).toEqual([0, 0]);
  });
});

describe('a taxable account and an ISA', () => {
  const { p, t } = tableOf(alexWith({ isa: 60000, taxable: 40000 }));
  it('the taxable account pays first, said in the hand; the ISA pays what the count spends of it', () => {
    expect(t.schedule[0]).toMatchObject({ gia: 6811, isa: 0, spendable: 6811 });
    expect(t.schedule[1]).toMatchObject({ gia: Math.round(20434 * P), isa: 0, isaLeft: Math.round(60000 * P) });
    // 2028/29: the account's last £10,133 and the ISA's £20,434 − £10,133.33 = £10,300.67 (count: p.pensionLock.spent[2]), at two years' prices
    expect(Math.round(p.pensionLock.spent[2])).toBe(10301);
    expect(t.schedule[2]).toMatchObject({ isa: Math.round(10300.67 * P ** 2), spendable: Math.round(20434 * P ** 2) });
    expect(t.schedule[3].isaLeft).toBe(Math.round((60000 - 10300.67) * P ** 3));   // £53,521
  });
});

describe('a plan whose pension is open', () => {
  it('the table is as it was without the count’s reading, and says nothing more', () => {
    const plan = alexPlan('pots-and-valves');
    const { T, p, t } = tableOf(plan);
    expect(p.pensionLock).toBeUndefined();
    expect(closedPaidOf(p)).toMatchObject({ spent: [] });
    const plain = generateDrawdownSchedule({ ...T.settings, duration: t.duration }, t.duration, 0.025, now, partYearOf(p));
    expect(t.schedule.map((r) => [r.isa, r.spendable, r.isaLeft])).toEqual(plain.map((x) => [Math.round(x.isaDraw), Math.round(x.spendable), Math.round(x.isaBalance)]));
    expect(t.closed).toBeUndefined();
    expect(yearTablesText(t).closed).toBeUndefined();
  });
});

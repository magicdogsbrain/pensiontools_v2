/**
 * The life timeline (7.17.0, services/LifeTimeline.js): one line of ages read from the plan where its test reads it. Made-up
 * people only, each typed from scratch:
 *   - Alex, 30, stops at 50: a long bridge before the pension opens at 57.
 *   - Kim, born so she is 55 on 6 April 2028 (her access age stays 55), and Jo, 54 then (57 for him).
 *   - Pat, 61, drawing since 2024: years gone shown as gone, the pension already open.
 * No arithmetic is the timeline's own: each mark is checked against the dates the test itself uses (planFromSettings).
 */
import { describe, it, expect } from 'vitest';
import { lifeTimelineOf, stretchesOf, rule2028Of, splitYear } from '../src/services/LifeTimeline.js';
import { getStressSettings, createSimulationConfigFromSettings } from '../src/storage/StressRepository.js';
import { planFromSettings } from '../src/strategies/stressTest.js';
import { planEndAgeOf, accessAgeOf, deriveTiming } from '../src/services/PlanTiming.js';

const NOW = new Date(2026, 11, 13, 12, 0, 0);
const base = () => ({ ...getStressSettings(), strategyId: 'pots-and-valves', configured: true, chargesPct: 0.5 });
/** The settings as the planner saves them: the age the plan starts at kept in step with its timing. */
const saved = (s) => ({ ...s, shapeAgeNow: deriveTiming(s, NOW).shapeAgeNow });

/** Alex: 30 on 13 December 2026 (birthday 1 March), stops at 50, £40,000 pension, £30,000 ISA, £24,000 a year to 90. */
const ALEX = () => saved({ ...base(), currentAge: 30, currentAgeAsOf: '2026-12-13', spStartDate: '1 March 2064', spWeeklyAmount: 230, statePension: 11960,
  retired: false, retireAge: 50, duration: 40, baseSalary: 24000, equityMin: 32000, bondMin: 6000, cashTarget: 2000, isaBalance: 30000 });
/** Pat: 61, stopped in 2024 and drawing; State Pension from 67. */
const PAT = () => saved({ ...base(), currentAge: 61, currentAgeAsOf: '2024-11-06', firstTaxYear: 2024, retired: true, retireAge: null, duration: 29, baseSalary: 26500,
  equityMin: 200000, bondMin: 100000, cashTarget: 20000, isaBalance: 15000, spStartDate: '11 May 2030', spWeeklyAmount: 216.85, statePension: 12000 });

const plan = (s) => ({ id: 'P', stressTool: { settings: s } });
const engine = (s) => planFromSettings(s, createSimulationConfigFromSettings({}, s, NOW), { now: NOW, startAge: +s.shapeAgeNow || 57 });

describe('Alex, 30, stops at 50: the long bridge', () => {
  const s = ALEX();
  const T = lifeTimelineOf(plan(s), { now: NOW, settings: s });
  it('reads today, the stop, the pension opening at 57, the State Pension and the end, in order', () => {
    expect(T.ok).toBe(true);
    expect(T.saving).toBe(true);
    const kinds = T.marks.map((m) => m.kind);
    expect(kinds).toEqual(['today', 'stop', 'pensionOpens', 'statePension', 'end']);
    expect(T.marks.find((m) => m.kind === 'today').age).toBe(30);
    expect(T.marks.find((m) => m.kind === 'stop').age).toBe(50);
    expect(accessAgeOf(s, NOW)).toBe(57);
    expect(T.marks.find((m) => m.kind === 'pensionOpens').accessAge).toBe(57);
  });
  it('the marks are the dates the test itself uses', () => {
    const p = engine(s);
    expect(T.marks.find((m) => m.kind === 'pensionOpens').Y).toBe(p.pensionLock.opensTaxYear);
    expect(T.lock.years).toBe(p.pensionLock.years);
    expect(T.startAge).toBe(p.startAge);
    expect(T.endAge).toBe(p.startAge + p.durationYears);
    expect(T.endAge).toBe(planEndAgeOf(s, NOW));
    expect(T.marks.find((m) => m.kind === 'statePension').age).toBe(p.startAge + p.spStartYear);
  });
  it('the working years carry no figures; each plan year is paid by what comes anyway and the pots, closed years from outside', () => {
    expect(T.years.filter((y) => y.phase === 'working').length).toBe(T.runY - T.thisY);
    const p = engine(s);
    const plan = T.years.filter((y) => y.phase === 'plan');
    expect(plan.length).toBe(p.durationYears);
    // (7.39.0) Alex is 57 on 1 March 2053: 2052/53 is closed until March, and March is paid from the pension
    expect(T.opening).toEqual({ Y: 2052, before: 11, opening: true });
    for (const y of plan.slice(0, T.lock.years - 1)) { expect(y.closed).toBe(true); expect(y.pension).toBe(0); expect(y.outside + y.short).toBeCloseTo(y.fromPots, 6); }
    const yo = plan[T.lock.years - 1];
    expect(yo.Y).toBe(2052);
    expect(yo.pension).toBeCloseTo(yo.fromPots / 12, 6);
    expect(yo.outside + yo.short).toBeCloseTo(yo.fromPots * 11 / 12, 6);
    for (const y of plan.slice(T.lock.years)) expect(y.closed).toBe(false);
  });
  it('the stretches cut at the pension opening and the State Pension, and add up to the plan\'s own need from the pots', () => {
    expect(T.stretches.length).toBe(3);
    expect(T.stretches[0].closed).toBe(true);
    expect(T.stretches[0].fromAge).toBe(50);
    const all = T.years.filter((y) => y.phase === 'plan').reduce((t, y) => t + y.fromPots, 0);
    expect(T.stretches.reduce((t, x) => t + x.needAll, 0)).toBeCloseTo(all, -1);
  });
});

describe('the 2028 change, either side', () => {
  it('Kim is 55 on 6 April 2028: her access age stays 55 and the rule is said', () => {
    // born 1 March 1973: 55 on 1 March 2028
    const s = saved({ ...ALEX(), currentAge: 53, currentAgeAsOf: '2026-12-13', spStartDate: '1 March 2040', retireAge: 56, duration: 34 });
    expect(accessAgeOf(s, NOW)).toBe(55);
    const T = lifeTimelineOf(plan(s), { now: NOW, settings: s });
    expect(T.note2028).not.toBeNull();
    expect(T.note2028.words).toMatch(/already being drawn before then can carry on/);
    expect(T.note2028.words).not.toMatch(/should|must/i);
    expect(rule2028Of(s, NOW).ageThen).toBe(55);
  });
  it('Jo is 54 on 6 April 2028: 57 for him, and no 2028 words', () => {
    // born 1 June 1973: 54 on 5 April 2028
    const s = saved({ ...ALEX(), currentAge: 53, currentAgeAsOf: '2026-12-13', spStartDate: '1 June 2040', retireAge: 55, duration: 35 });
    expect(accessAgeOf({ ...s, currentAgeAsOf: '2026-12-13' }, NOW)).toBe(57);
    const T = lifeTimelineOf(plan(s), { now: NOW, settings: s });
    expect(T.note2028).toBeNull();
    expect(T.marks.find((m) => m.kind === 'pensionOpens').accessAge).toBe(57);
  });
});

describe('Pat, drawing since 2024', () => {
  const s = PAT();
  const T = lifeTimelineOf(plan(s), { now: NOW, settings: s });
  it('shows the years gone as gone, the plan from today, no pension mark (open already), the State Pension ahead', () => {
    expect(T.ok).toBe(true);
    expect(T.saving).toBe(false);
    expect(T.years.filter((y) => y.phase === 'gone').map((y) => y.Y)).toEqual([2024, 2025]);
    expect(T.years.find((y) => y.phase === 'plan').Y).toBe(2026);
    expect(T.marks.some((m) => m.kind === 'pensionOpens')).toBe(false);
    const p = engine(s);
    expect(T.marks.find((m) => m.kind === 'statePension').age).toBe(p.startAge + p.spStartYear);
    expect(T.endAge).toBe(planEndAgeOf(s, NOW));
  });
});

describe('a linked partner on the same line', () => {
  it('Sam, five years younger, stops at 60: marked at the age you will be then', () => {
    const me = PAT();
    const sam = saved({ ...ALEX(), currentAge: 56, currentAgeAsOf: '2026-12-13', retireAge: 60, spStartDate: '1 March 2037', duration: 35 });
    const T = lifeTimelineOf(plan(me), { now: NOW, settings: me, partner: { plan: plan(sam), settings: sam, name: 'Sam' } });
    const st = T.marks.find((m) => m.kind === 'partnerStop');
    expect(st.partnerAge).toBe(60);
    expect(st.age).toBe(60 + (63 - 56));
    expect(st.words).toMatch(/^Sam stops work at 60/);
    expect(T.marks.find((m) => m.kind === 'partnerSp').partnerAge).toBe(67);
  });
});

describe('stretches, by hand', () => {
  it('cuts the plan years at each cut and adds each stretch\'s need', () => {
    const years = [0, 1, 2, 3].map((i) => ({ Y: 2030 + i, age: 50 + i, phase: 'plan', months: 12, fromPots: 1000 * (i + 1), outside: i < 2 ? 1000 * (i + 1) : 0, short: 0, closed: i < 2, statePension: 0, finalSalary: 0, other: 0 }));
    const st = stretchesOf(years, [2032]);
    expect(st.map((x) => [x.fromAge, x.toAge, x.needAll, x.needYear, x.closed])).toEqual([[50, 52, 3000, 1500, true], [52, 54, 7000, 3500, false]]);
  });
});

// ---- the picture and the words ----------------------------------------------------------------------------------------------
import { timelineHtml, timelineSvg, timelineWordsHtml, stretchWords, lengthWords, numberedMarks } from '../src/ui/lifeTimelineView.js';
import { bridgeOfTimeline } from '../src/services/Bridge.js';
import { bridgeHtml, bridgeNeedWords } from '../src/ui/bridgeView.js';

describe('the timeline drawn and said', () => {
  const s = ALEX();
  const T = lifeTimelineOf(plan(s), { now: NOW, settings: s });
  it('every mark is numbered in the picture and listed in words, in the same order', () => {
    const svg = timelineSvg(T, { id: 't' });
    const list = numberedMarks(T);
    expect(list.length).toBe(T.marks.length);
    for (const { n } of list) expect(svg).toContain('>' + n + '</text>');
    const words = timelineWordsHtml(T);
    const order = list.map(({ m }) => words.indexOf(m.words.replace(/'/g, '&#39;')));
    expect(order.every((x) => x >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it('fits a narrow screen: the drawing scales (a viewBox, width 100%), nothing scrolls sideways', () => {
    const html = timelineHtml(T, { id: 't' });
    expect(html).toMatch(/<svg viewBox="0 0 420 \d+" width="100%"/);
    expect(html).not.toContain('machine-scroll');
  });
  it('no source differs by colour alone: each fill shown has a word in the key', () => {
    const html = timelineHtml(T, { id: 't' });
    expect(html).toContain('ISAs and savings');
    expect(html).toContain('State Pension');
    expect(html).toContain('Working (no figure: your earnings pay)');
  });
  it('each stretch says its ends, its length, what it needs a year and in all, never instructing', () => {
    const w = stretchWords(T.stretches[0], 0, T);
    expect(w).toMatch(/^A\. From stopping work \(50\) to your pension opening \(57\), /);
    expect(w).toContain('a year (£');
    for (const st of T.stretches) expect(stretchWords(st, 0, T)).not.toMatch(/\bshould\b|\bmust\b/i);
    expect(lengthWords(88)).toBe('7 years and 4 months');
    expect(lengthWords(12)).toBe('one year');
    expect(lengthWords(4)).toBe('4 months');
  });
  it('the Review\'s compact one: the picture and the marks, no stretches', () => {
    const c = timelineHtml(T, { id: 'r', compact: true });
    expect(c).toContain('Today you are 30.');
    expect(c).not.toContain('Each stretch');
  });
});

describe('the bridge on the timeline', () => {
  it('Alex, stopped at 50 with his ISA only (no saving lives): need, what is there, the gap; no pay-in', () => {
    const s = ALEX();
    const T = lifeTimelineOf(plan(s), { now: NOW, settings: s });
    const B = bridgeOfTimeline(T, s);
    expect(B.none).toBe(false);
    expect(B.stretches.map((x) => x.closed)).toEqual([true, false]);
    expect(B.need.need).toBe(Math.round(T.closedCost.reduce((a, b) => a + b, 0)));
    expect(B.need.monthly).toBeNull();
    const html = bridgeHtml(B, T);
    expect(html).toContain('Money needed within about eight years is commonly held in cash or index-linked gilts rather than shares');
    expect(html.match(/eight years/g).length).toBe(1);
    for (const t of bridgeNeedWords(B)) expect(t).not.toMatch(/\bshould\b|\bmust\b/);
  });
  it('a plan that stops after its State Pension starts has no bridge, and says so in one sentence', () => {
    const s = saved({ ...PAT(), currentAge: 70, currentAgeAsOf: '2026-12-13', spStartDate: '11 May 2023', firstTaxYear: 2024, duration: 20 });
    const T = lifeTimelineOf(plan(s), { now: NOW, settings: s });
    const B = bridgeOfTimeline(T, s);
    expect(B.none).toBe(true);
    expect(bridgeHtml(B, T)).toMatch(/Your plan has no years to pay before your State Pension/);
  });
});

describe('the stretch that ends at the State Pension runs to the month it starts (worked by hand)', () => {
  // a plan year: twelve months, £24,000 spent, nothing else coming in but the State Pension (£12,000 a year)
  const yr = (Y, extra = {}) => ({ Y, age: 60 + (Y - 2030), phase: 'plan', months: 12, spending: 24000, statePension: 0, finalSalary: 0, other: 0, outside: 0, short: 0, fromPots: 24000, pension: 24000, closed: false, ...extra });
  // its first tax year: paid from December, four months (December to March) of £12,000 = £4,000; the pots pay £20,000
  const spYear = yr(2032, { statePension: 4000, fromPots: 20000, pension: 20000 });
  const after = yr(2033, { statePension: 12000, fromPots: 12000, pension: 12000 });
  it('a year cut at December: eight months before (the pots pay (£20,000 + £4,000) × 8/12 = £16,000), four from it (£4,000)', () => {
    const [b, f] = splitYear(spYear, 8);
    expect([b.months, b.fromPots, b.statePension, b.spending]).toEqual([8, 16000, 0, 16000]);
    expect([f.months, f.fromPots, f.statePension, f.spending]).toEqual([4, 4000, 4000, 8000]);
    expect(b.fromPots + f.fromPots).toBe(spYear.fromPots);
    expect(splitYear(spYear, 0)).toBeNull();
    expect(splitYear(spYear, 12)).toBeNull();
  });
  it('mid-year: 12 + 12 + 8 = 32 months at £24,000 a year (£64,000), then 4 + 12 = 16 months at £12,000 a year (£16,000), £16,000 coming in anyway', () => {
    const [A, B] = stretchesOf([yr(2030), yr(2031), spYear, after], [2032], { Y: 2032, before: 8 });
    expect([A.months, A.needAll, A.needYear, A.even, A.comesAnyway]).toEqual([32, 64000, 24000, true, 0]);
    expect([B.months, B.needAll, B.needYear, B.even, B.comesAnyway]).toEqual([16, 16000, 12000, true, 16000]);
    expect(A.toAt).toBeCloseTo(2032 + 8 / 12, 12);
    expect(B.fromAt).toBeCloseTo(2032 + 8 / 12, 12);
  });
  it('a State Pension from a tax year\'s start (its share 1): nothing moves; the cut stays at the year', () => {
    const whole = yr(2032, { statePension: 12000, fromPots: 12000, pension: 12000 });
    const [A, B] = stretchesOf([yr(2030), yr(2031), whole, after], [2032], null);
    expect([A.months, A.needAll, B.months, B.needAll]).toEqual([24, 48000, 24, 24000]);
  });
  it('stopping and the State Pension in one tax year: four months from December, the State Pension from February (two months, £2,000)', () => {
    // the first year: December to March, £8,000 spent, £2,000 of State Pension, so the pots pay £6,000; before it: two months, (£6,000 + £2,000) × 2/4 = £4,000
    const y0 = yr(2032, { months: 4, spending: 8000, statePension: 2000, fromPots: 6000, pension: 6000 });
    const st = stretchesOf([y0, after], [2032], { Y: 2032, before: 2 });
    expect(st.map((x) => [x.months, x.needAll])).toEqual([[2, 4000], [14, 14000]]);
    expect(st[0].fromY).toBe(2031);   // a stretch of its own before the plan's first year's cut
  });
  it('Alex: stops in March 2046, the State Pension from 1 March 2064: the stretch before it ends at the month, the next starts there', () => {
    const s = ALEX();
    const T = lifeTimelineOf(plan(s), { now: NOW, settings: s });
    expect(T.split).toEqual({ Y: 2063, before: 11 });   // April 2063 to February 2064
    const [A, B, C] = T.stretches;
    // (7.39.0) the pension opens in March 2053, the month Alex is 57 (until then: April 2053, a month later)
    expect(A.months).toBe(84);                           // March 2046 to March 2053: 7 years
    expect(B.months).toBe(132);                          // March 2053 to March 2064: 11 years
    expect(A.months + B.months + C.months).toBe(T.years.filter((y) => y.phase === 'plan').reduce((t, y) => t + y.months, 0));
    const all = T.years.filter((y) => y.phase === 'plan').reduce((t, y) => t + y.fromPots, 0);
    expect(A.needAll + B.needAll + C.needAll).toBeCloseTo(all, -1);
  });
  it('Pat, already drawing (the year counted whole, as the plan counts it): from the start of this tax year to May 2030 is 4 years and a month', () => {
    const s = PAT();
    const T = lifeTimelineOf(plan(s), { now: NOW, settings: s });
    expect(T.split).toEqual({ Y: 2030, before: 1 });     // April 2030, then the State Pension from May
    expect(T.stretches[0].months).toBe(49);
    expect(T.stretches[0].from.kind).toBe('yearStart');
  });
});

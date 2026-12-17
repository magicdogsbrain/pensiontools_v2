/**
 * (7.36.0, one clock) A saved State Pension date is said with the age on its day on the strategy card's "Guaranteed" line and
 * in the one answer's "nothing would come in until your State Pension starts at …", as Settings, the life line, the quick
 * saving answer and the Review say it: one reader (StatePensionStart.spAgeSaidOf), the words made where they are said. The
 * engine's plan and the plan document hold no words for it (the run's own line still counts the plan year's age).
 *
 * Made-up Jo (tests/helpers/joOneAnswer.js): 63 on 10 September 2026, a State Pension date of 9 June 2029 saved, 65 and 8
 * months on that day by the plan's count of her age. On the base the card said "State Pension (from age 66)" and the one
 * answer "… until your State Pension starts at 66", while the other pages said 65 and 8 months.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { joPlan, at, JO_OPEN } from '../helpers/joOneAnswer.js';
import * as SPS from '../../src/services/StatePensionStart.js';
import * as IA from '../../src/strategies/incomeAnyway.js';
import { enginePlanOf } from '../../src/reading/gather.js';
import { effectiveStressSettings } from '../../src/services/PlanReading.js';
import { weightedOptsOf } from '../../src/answers/plan/lastsRun.js';
import { oneAnswer } from '../../src/services/OneAnswer.js';
import { spLineHtml } from '../../src/reading/statePension.js';

const text = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('Jo\'s saved date: the card\'s line and the one answer say the age on the day', () => {
  it('the one reader says 65 and 8 months, as Settings does; nothing once it is being paid', () => at(JO_OPEN, () => {
    const L = joPlan();
    const s = effectiveStressSettings(L, { now: JO_OPEN });
    expect(typeof SPS.spAgeSaidOf).toBe('function');
    expect(SPS.spAgeSaidOf(s, JO_OPEN)).toBe('65 and 8 months');
    expect(text(spLineHtml(L, { now: JO_OPEN }))).toContain('from age 65 and 8 months');
    expect(SPS.spAgeSaidOf(s, new Date(2029, 5, 10, 12))).toBe(null);
    // no date saved, a law age with no months: no other words are due
    expect(SPS.spAgeSaidOf({ currentAge: 60, currentAgeAsOf: '2026-09-30', statePension: 12000 }, new Date(2026, 8, 30, 12))).toBe(null);
  }));

  it('the strategy card\'s guaranteed line: the run keeps the plan year\'s age; said, the age on the day', () => at(JO_OPEN, () => {
    const s = effectiveStressSettings(joPlan(), { now: JO_OPEN });
    const p = enginePlanOf({ settings: s, now: JO_OPEN.toISOString() });
    expect(p.spAgeWords).toBeUndefined();
    const run = IA.incomeAnywayWords(p);
    expect(run).toContain('State Pension (from age 66)');
    expect(typeof IA.withSpAgeSaid).toBe('function');
    const said = IA.withSpAgeSaid(run, SPS.spAgeSaidOf(s, JO_OPEN));
    expect(said).toContain('State Pension (from age 65 and 8 months)');
    expect(said.replace('65 and 8 months', '66')).toBe(run);   // nothing else on the line moves
    expect(IA.withSpAgeSaid(run, null)).toBe(run);
  }));

  it('the one answer: "until your State Pension starts at 65 and 8 months"', () => at(JO_OPEN, () => {
    const plan = joPlan();
    const s = effectiveStressSettings(plan, { now: JO_OPEN });
    const p = enginePlanOf({ settings: s, now: JO_OPEN.toISOString() });
    const w = weightedOptsOf(plan, { settings: s, strategyId: s.strategyId || 'pots-and-valves', p, r: null, now: JO_OPEN, stored: { chance: 0.9 } });
    expect(w.opts.spAgeWords).toBe('65 and 8 months');
    // a made-up result (as tests/v7/plan/life.test.js makes them) whose money runs out in its first year, before the State
    // Pension's plan year: the floor line says the age the plan says, handed in; with none handed in, the plan year's age
    const n = 20;
    const headYear = Array.from({ length: n }, (_, i) => (i < 4 ? 0 : null));
    const fake = { strategyId: 'pots-and-valves', affordable: true, ruin: { mc: 20, hist: 0 }, n: { mc: n, hist: 10 }, terminal: { p10: 0, p50: 150000, p90: 600000 },
      survivedMc: headYear.map((y) => y === null), futuresMc: { headYear, failYear: headYear.slice() } };
    const P = { startAge: 63, durationYears: 31, spAnnual: 12000, spStartYear: 3 };
    const life = { ...w.opts.life, reason: null };
    const said = oneAnswer(fake, P, { life, floorAt: () => 0, spAgeWords: w.opts.spAgeWords });
    expect(said.words.floor).toBe('If the money ran out at 63, nothing would come in until your State Pension starts at 65 and 8 months.');
    const plain = oneAnswer(fake, P, { life, floorAt: () => 0 });
    expect(plain.words.floor).toBe('If the money ran out at 63, nothing would come in until your State Pension starts at 66.');
  }));
});

describe('the pages that draw the card hand it the plan\'s settings (index.html)', () => {
  const html = readFileSync('index.html', 'utf8');
  it('the card\'s guaranteed lines and the ways table say it through the one reader', () => {
    expect((html.match(/withSpAgeSaid\(r\.guaranteedToAge, spSaid\)/g) || []).length).toBe(2);
    expect(html).toMatch(/withSpAgeSaid\(r\.guaranteedToAge, spAgeSaidOf\(c\.settings, todayOf\(\)\)\)/);
    expect(html).toMatch(/const spSaid = opts\.settings \? spAgeSaidOf\(opts\.settings, todayOf\(\)\) : null;/);
  });
  it('every page that draws a fresh run\'s card hands it settings (the plan document\'s card draws what was locked)', () => {
    const calls = html.match(/strategyResultCard\(r, p(?:, \{[^}]*\})?\)/g) || [];
    expect(calls.length).toBe(5);
    for (const c of calls) expect(c, c).toMatch(/settings/);
  });
});

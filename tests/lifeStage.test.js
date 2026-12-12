import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { deriveStage, decisionEntryAllowed, arrivalCheck, journeyAppend, APPROACHING_YEARS, STAGES, openingTab, accumulationAgesOf } from '../src/services/LifeStage.js';

const NOW = new Date(2026, 8, 10);
const sc = (stress, decision = {}, extra = {}) => ({ stressTool: { settings: stress }, decisionTool: { settings: decision, history: [], taxYears: {} }, ...extra });

describe('deriveStage — the persona matrix', () => {
  it('mid-career saver: retire at 62 at 45 → Saving', () => {
    const st = deriveStage(sc({ currentAge: 45, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 62 }), NOW);
    expect(st.key).toBe('saving');
    expect(st.leads).toContain('accumulation');
    expect(st.hidden).toEqual([]);   // Transition stays visible: it is where holdings are recorded (6.13.0); it does not lead yet
    expect(st.leads).not.toContain('transition');
    expect(st.yearsToStart).toBeGreaterThan(APPROACHING_YEARS);
  });
  it('the Transition tab is never hidden — it holds the What-you-hold record; it only LEADS from Approaching to the start', () => {
    for (const [stress, decision, at] of [
      [{ currentAge: 45, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 62 }, {}, NOW],          // saving
      [{ shapeAgeNow: 64 }, {}, NOW],                                                                       // unknown (legacy draft)
      [{}, {}, NOW],                                                                                        // empty
      [{ currentAge: 62, currentAgeAsOf: '2026-03-01', retired: true, firstTaxYear: 2027 }, { locked: true }, new Date(2027, 4, 1)]   // running
    ]) expect(deriveStage(sc(stress, decision), at).hidden).not.toContain('transition');
    for (const key of ['approaching', 'committed-saving', 'draft-retired']) {
      const st = { approaching: deriveStage(sc({ currentAge: 57, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }), NOW),
        'committed-saving': deriveStage(sc({ currentAge: 58, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }, { locked: true }), NOW),
        'draft-retired': deriveStage(sc({ currentAge: 68, currentAgeAsOf: '2026-09-10', retired: true, firstTaxYear: 2026 }), NOW) }[key];
      expect(st.key).toBe(key);
      expect(st.leads).toContain('transition');
    }
  });
  it('approaching: retire at 60 at 57 → Approaching (inside the three-year window)', () => {
    const st = deriveStage(sc({ currentAge: 57, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }), NOW);
    expect(st.key).toBe('approaching');
    // 7.10.0: the words say the plan's move window, not a fixed five years
    expect(st.banner.text).toMatch(/^Within 3 years of the month you stop work\. /);
    // on course first, the lock and the move when ready — never the next step (release step R2, saving-enough-and-check-in.md 4.3)
    expect(st.banner.text).toMatch(/Check you are on course \(Accumulation\)/);
    expect(st.banner.text).toMatch(/locking it and moving your mix come when you are ready/);
    expect(st.banner.text).not.toMatch(/start moving your holdings/);
  });
  it('Sam: locked while saving, two years to go → Committed, still saving; Decision gated', () => {
    const st = deriveStage(sc({ currentAge: 58, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }, { locked: true }, { planDocument: { pots: {} } }), NOW);
    expect(st.key).toBe('committed-saving');
    expect(st.readOnly).toEqual(['stress', 'strategies']);
    expect(st.hidden).toEqual([]);
    expect(st.chip).toMatch(/to go/);
    // the month work stops, and within five years the move offered as a choice; never "buying the target portfolio" (R2)
    expect(st.banner.text).toContain('you stop work in September 2028');
    expect(st.banner.text).toContain('Moving your mix to the plan\'s can start now, if you want to (Transition).');
    expect(st.banner.text).not.toMatch(/target portfolio/);
    expect(st.banner.tab).toBe('accumulation');
    expect(decisionEntryAllowed(st, '2026-10').ok).toBe(false);
    // No SP date → the birthday is taken as the date the age was recorded (10 Sept): she retires September 2028
    expect(st.startMonth).toBe('2028-09');
    expect(decisionEntryAllowed(st, '2028-09').ok).toBe(true);
    expect(decisionEntryAllowed(st, '2028-08').ok).toBe(false);   // plan year 0 has begun, but she is still working
  });
  it('a locked future retiree stays "committed, saving" until the retirement MONTH, not the tax year (6.10.3)', () => {
    const s = { currentAge: 59, currentAgeAsOf: '2026-09-11', spStartDate: '20 October 2034', retired: false, retireAge: 61 };
    const inSept27 = deriveStage(sc(s, { locked: true }), new Date(2027, 8, 15));   // plan year 0 (2027/28) has begun, retirement is October
    expect(inSept27.key).toBe('committed-saving');
    expect(inSept27.startMonth).toBe('2027-10');
    expect(inSept27.monthsToStart).toBe(1);
    expect(decisionEntryAllowed(inSept27, '2027-09').ok).toBe(false);
    expect(decisionEntryAllowed(inSept27, '2027-09').reason).toMatch(/retire in October 2027/);
    expect(decisionEntryAllowed(inSept27, '2027-10').ok).toBe(true);
    expect(deriveStage(sc(s, { locked: true }), new Date(2027, 9, 21)).key).toBe('running');
  });
  // Re-written in 6.51.0 (research/plan-start.md §2 D, §7): the bridge is now only a start CHOSEN for later — Alex stopped
  // work in July 2026 and chose to start the plan's income next April. (The same plan with no stop month derives the same
  // stage, as every plan saved before 6.51.0 does.) Someone who stopped in an earlier tax year is running: the case after.
  // 7.3.3: the placing keeps its key, but has no words for months before the plan (its chip has no countdown); a plan stored
  // this way shows the move of its start as its to-do (PlanMove.startLaterOf, the next-step banner)
  // 7.4.2: that placing is gone. A locked retired plan is running, whatever year 0 it was stored with; its to-do is the move.
  it('Alex in September: stopped in July, saved for next April, locked → running (7.4.2), never before the start; accumulation hidden', () => {
    const alexD = { currentAge: 62, currentAgeAsOf: '2026-03-01', retired: true, firstTaxYear: 2027, spStartDate: '12 June 2030', stoppedWork: '2026-07' };
    const st = deriveStage(sc(alexD, { locked: true }), NOW);
    expect(st.key).toBe('running');
    expect(st.beforeStart).toBe(false);
    expect(st.hidden).toEqual(['accumulation']);
    expect(st.chip).toBe('running');
    expect(st.banner).toBe(null);   // the where strip and the to-do speak
    expect(STAGES.bridge).toBeUndefined();
    expect(decisionEntryAllowed(st, '2026-09').ok).toBe(true);   // the months are recorded
    const { stoppedWork, ...noMonth } = alexD;
    expect(deriveStage(sc(noMonth, { locked: true }), NOW).key).toBe('running');
  });
  it('stopped in an earlier tax year with the plan\'s income from then: running (plan year 3), never the bridge', () => {
    const st = deriveStage(sc({ currentAge: 62, currentAgeAsOf: '2026-03-01', retired: true, stoppedWork: '2023-10', firstTaxYear: 2023, spStartDate: '12 June 2030' }, { locked: true }), NOW);
    expect(st.key).toBe('running');
    expect([st.beforeStart, st.planYearNow, st.stoppedWork]).toEqual([false, 3, '2023-10']);
    expect(deriveStage(sc({ currentAge: 62, currentAgeAsOf: '2026-03-01', retired: true, stoppedWork: '2023-10' }), NOW).key).toBe('draft-retired');
  });
  it('Alex from April 2027: Running', () => {
    const st = deriveStage(sc({ currentAge: 62, currentAgeAsOf: '2026-03-01', retired: true, firstTaxYear: 2027 }, { locked: true }), new Date(2027, 4, 1));
    expect(st.key).toBe('running');
    expect(st.banner).toBeNull();
  });
  it('retrospective adopter: retired, draft, plan starts this tax year → Draft, retired; accumulation hidden', () => {
    const st = deriveStage(sc({ currentAge: 68, currentAgeAsOf: '2026-09-10', retired: true, firstTaxYear: 2026 }), NOW);
    expect(st.key).toBe('draft-retired');
    expect(st.hidden).toEqual(['accumulation']);
    expect(st.beforeStart).toBe(false);
  });
  it('legacy plan (no age today): unknown while draft; locked counts as running', () => {
    expect(deriveStage(sc({ shapeAgeNow: 64 }), NOW).key).toBe('unknown');
    expect(deriveStage(sc({ shapeAgeNow: 64 }, { locked: true }), new Date(2028, 0, 1)).key).toBe('running');
  });
  it('the demo / empty scenario does not throw', () => {
    expect(deriveStage({}, NOW).key).toBe('unknown');
    expect(deriveStage(null, NOW).key).toBe('unknown');
  });
  it('every stage definition is complete', () => {
    for (const d of Object.values(STAGES)) { expect(Array.isArray(d.leads)).toBe(true); expect(Array.isArray(d.readOnly)).toBe(true); expect(Array.isArray(d.hidden)).toBe(true); }
  });
});

describe('arrivalCheck', () => {
  const samDoc = { pots: { sipp: 500000, potAtRetirement: { sipp: 620000 } } };
  const after = deriveStage(sc({ currentAge: 58, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }, { locked: true }), new Date(2028, 9, 1));   // October 2028: retired in September
  it('within 10% → runs as locked', () => {
    const a = arrivalCheck(after, samDoc, { sipp: 600000 });
    expect(a.within).toBe(true);
    expect(a.message).toMatch(/within 10%/);
  });
  it('beyond 10% → offers the choice', () => {
    const a = arrivalCheck(after, samDoc, { sipp: 500000 });
    expect(a.within).toBe(false);
    expect(a.message).toMatch(/unlock and re-plan/);
  });
  it('nothing to check before the start, for retirees, or without a document', () => {
    const before = deriveStage(sc({ currentAge: 58, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }, { locked: true }), NOW);
    expect(arrivalCheck(before, samDoc, { sipp: 1 })).toBeNull();
    const alex = deriveStage(sc({ currentAge: 62, currentAgeAsOf: '2026-03-01', retired: true, firstTaxYear: 2027 }, { locked: true }), new Date(2027, 4, 1));
    expect(arrivalCheck(alex, samDoc, { sipp: 1 })).toBeNull();
    expect(arrivalCheck(after, null, { sipp: 1 })).toBeNull();
  });
});

describe('journeyAppend', () => {
  it('records stage changes once, with dates, and keeps the last 40', () => {
    const a = deriveStage(sc({ currentAge: 45, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 62 }), NOW);
    let j = journeyAppend([], a, NOW);
    expect(j).toHaveLength(1);
    expect(journeyAppend(j, a, NOW)).toBe(j);   // same stage → same array
    // retaken in 7.10.0: saving and approaching are one stage in the journey (the line between them is the move window,
    // which the person may choose and a release may move), so the planner writes nothing for it on open
    const b = deriveStage(sc({ currentAge: 57, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }), NOW);
    expect(b.key).toBe('approaching');
    expect(journeyAppend(j, b, new Date(2027, 0, 1), 'lock')).toBe(j);
    const c = deriveStage(sc({ currentAge: 58, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }, { locked: true }), NOW);
    j = journeyAppend(j, c, new Date(2027, 0, 1), 'lock');
    expect(j[1]).toMatchObject({ stage: 'committed-saving', note: 'lock' });
  });
  it('an old journey ending in the placing `bridge` is the same stage as running: reading the plan again adds nothing (7.4.2)', () => {
    // Fixture 20 is a locked plan stored the old way: its last journey entry is `bridge`, and it now reads as running.
    // Opening it on the classic page must write nothing, so the journey comes back as the same array.
    const f20 = JSON.parse(readFileSync('tests/fixtures/plans/20-locked-start-after-stop.json', 'utf8'));
    expect(f20.journey.at(-1).stage).toBe('bridge');
    for (const now of [new Date('2026-11-04T09:00:00Z'), new Date(2027, 2, 1), new Date(2027, 5, 1)]) {
      const settings = effectiveStressSettings(f20, { now });
      for (const st of [deriveStage(f20, now), deriveStage({ ...f20, stressTool: { ...f20.stressTool, settings } }, now)]) {
        expect(st.key).toBe('running');
        expect(journeyAppend(f20.journey, st, now)).toBe(f20.journey);
      }
    }
    // A real change after it is still recorded.
    const draft = deriveStage(sc({ currentAge: 62, currentAgeAsOf: '2026-03-01', retired: true }), NOW);
    expect(draft.key).not.toBe('running');
    expect(journeyAppend(f20.journey, draft, NOW)).toHaveLength(f20.journey.length + 1);
  });
});

/**
 * Release step R2 (research/saving-enough-and-check-in.md 4.3, 4.6): one placing for both apps from the Accumulation tab's
 * ages; the planner's opening tab for the saver stages only; the committed saver's banner far from and near the stop.
 */
describe('a saver, placed and opened as a saver (release step R2)', () => {
  const acc = (currentAge, retirementAge) => ({ accumulationTool: { settings: { currentAge, retirementAge, potNow: 40000, netMonthly: 200, employerMonthly: 150, salary: 30000, schemeType: 'ras', escalationPct: 0, isaMonthly: 0 } } });
  it('ages typed only on the Accumulation tab place an unlocked plan by them: saving, or approaching inside the move window (3 years)', () => {
    const far = deriveStage(sc({}, {}, acc(30, 67)), NOW);
    expect(far.key).toBe('saving');
    expect(far.fromAccumulation).toBe(true);
    expect(far.accumulationAges).toEqual({ currentAge: 30, retirementAge: 67 });
    expect(far.reasons).toContain('ages from the Accumulation tab');
    expect(far.yearsToStart).toBe(37);
    expect(far.banner.tab).toBe('accumulation');
    // retaken in 7.10.0: one clock, the move window (3 years by default): four years out is saving, three is approaching
    const four = deriveStage(sc({}, {}, acc(62, 66)), NOW);
    expect(four.key).toBe('saving');
    expect(four.yearsToStart).toBe(4);
    const near = deriveStage(sc({}, {}, acc(63, 66)), NOW);
    expect(near.key).toBe('approaching');
    expect(near.yearsToStart).toBe(3);
  });
  it('never when the Timing block has an age, never on a locked plan, never with no later stop', () => {
    expect(deriveStage(sc({ currentAge: 45, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 62 }, {}, acc(30, 67)), NOW).fromAccumulation).toBeUndefined();
    const locked = deriveStage(sc({}, { locked: true }, acc(30, 67)), NOW);
    expect(locked.key).toBe('running');
    expect(locked.fromAccumulation).toBeUndefined();
    expect(deriveStage(sc({}, {}, acc(67, 67)), NOW).key).toBe('unknown');
    expect(deriveStage(sc({}, {}, acc(0, 67)), NOW).key).toBe('unknown');
    expect(deriveStage(sc({}, {}), NOW).key).toBe('unknown');
    expect(accumulationAgesOf(acc(30, 67))).toEqual({ currentAge: 30, retirementAge: 67, years: 37 });
    expect(accumulationAgesOf({})).toBe(null);
  });
  it('the planner opens a saver on their stage\'s first lead; a retired draft on the Stress tester; a plan being lived on on Monthly Entry', () => {
    const at = (stress, decision = {}, extra = {}, now = NOW) => openingTab(deriveStage(sc(stress, decision, extra), now)).tab;
    expect(at({ currentAge: 45, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 62 })).toBe('accumulation');                     // saving
    expect(at({ currentAge: 57, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 })).toBe('stress');                           // approaching
    expect(at({ currentAge: 58, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }, { locked: true })).toBe('accumulation');   // committed-saving
    expect(at({}, {}, acc(30, 67))).toBe('accumulation');                                                                                   // saving, by the Accumulation ages
    expect(at({ currentAge: 66, currentAgeAsOf: '2026-03-01', retired: true, firstTaxYear: 2028 }, { locked: true })).toBe('decision');    // bridge
    expect(at({ currentAge: 62, currentAgeAsOf: '2026-03-01', retired: true, firstTaxYear: 2026 }, { locked: true })).toBe('decision');    // running
    expect(at({ currentAge: 68, currentAgeAsOf: '2026-09-10', retired: true, firstTaxYear: 2026 })).toBe('stress');                        // draft-retired (7.12.0)
    expect(at({})).toBe('decision');                                                                                                          // unknown
    expect(openingTab(null)).toEqual({ tab: 'decision', sub: null });
    expect(openingTab({ key: 'running', leads: STAGES.running.leads })).toEqual({ tab: 'decision', sub: 'entry' });
    expect(STAGES.saving.leads[0]).toBe('accumulation');
    // a saver's and a retired draft's banner button opens the tab the planner opened on: the two never disagree
    for (const key of ['saving', 'approaching', 'committed-saving', 'draft-retired']) expect(STAGES[key].banner.tab, key).toBe(openingTab({ key, leads: STAGES[key].leads }).tab);
  });
  it('a plan whose phase is Moving opens on Transition when locked and something is held, on its plan document when nothing is, and on the Stress tester when not locked', () => {
    expect(openingTab({ key: 'committed-saving', locked: true, leads: STAGES['committed-saving'].leads }, 'moving', { held: true })).toEqual({ tab: 'transition', sub: null });
    expect(openingTab({ key: 'committed-saving', locked: true, leads: STAGES['committed-saving'].leads }, 'moving')).toEqual({ tab: 'decision', sub: 'plandoc' });
    expect(openingTab({ key: 'approaching', leads: STAGES.approaching.leads }, 'moving', { held: true })).toEqual({ tab: 'stress', sub: null });
    const stages = [null, ...Object.keys(STAGES).filter((k) => k !== 'closed').map((key) => ({ key, leads: STAGES[key].leads }))];
    for (const st of stages) for (const phase of ['saving', 'drawing', null, undefined]) {
      expect(openingTab(st, phase), `${st && st.key} ${phase}`).toEqual(openingTab(st));
    }
  });
  it('a committed saver far from the stop is not offered the move; within five years it is, as a choice', () => {
    const far = deriveStage(sc({ currentAge: 50, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }, { locked: true }), NOW);
    expect(far.key).toBe('committed-saving');
    expect(far.banner.text).not.toMatch(/Moving what you hold/);
    expect(far.banner.text).toMatch(/Keep paying in, and check in once a year on the Accumulation planner/);
    for (const key of Object.keys(STAGES)) if (STAGES[key].banner) expect(STAGES[key].banner.text + (STAGES[key].banner.nearText || '')).not.toMatch(/target portfolio|buying/);
  });
});

/**
 * One clock (7.10.0, spec-7100 §2): the move window places a plan in both apps — its default (3 years) until the person
 * chooses 1 to 5. A plan 3 to 5 years out reads saving, and a locked saver's banner says nothing of moving what is held
 * until the window opens.
 */
describe('the move window places a saver (one clock)', () => {
  const withWindow = (p, years) => ({ ...p, phases: { moving: { window: { years, at: '2026-09-01T12:00:00.000Z' } } } });
  it('APPROACHING_YEARS is the window\'s default', () => {
    expect(APPROACHING_YEARS).toBe(3);
  });
  it('four years out reads saving at the default window, approaching with a five-year window chosen; one year with a one-year window', () => {
    const four = sc({ currentAge: 56, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 });
    expect(deriveStage(four, NOW).key).toBe('saving');
    expect(deriveStage(withWindow(four, 5), NOW).key).toBe('approaching');
    expect(deriveStage(withWindow(four, 5), NOW).banner.text).toMatch(/^Within 5 years of the month you stop work\. /);
    const two = sc({ currentAge: 58, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 });
    expect(deriveStage(two, NOW).key).toBe('approaching');
    expect(deriveStage(withWindow(two, 1), NOW).key).toBe('saving');
    const one = sc({ currentAge: 59, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 });
    expect(deriveStage(withWindow(one, 1), NOW).banner.text).toMatch(/^Within 1 year of the month you stop work\. /);
  });
  it('a locked saver four years out: no word of moving what is held; inside the window it is offered', () => {
    const near = 'Moving your mix to the plan\'s can start now, if you want to (Transition).';
    const four = deriveStage(sc({ currentAge: 56, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }, { locked: true }), NOW);
    expect(four.key).toBe('committed-saving');
    expect(four.banner.text).not.toContain(near);
    const three = deriveStage(sc({ currentAge: 57, currentAgeAsOf: '2026-09-10', retired: false, retireAge: 60 }, { locked: true }), NOW);
    expect(three.banner.text).toContain(near);
  });
});

describe('the first screen by stage (7.12.0): each plan opens where its next thing is, never on a set-up warning', () => {
  // made-up plans, read on 16 November 2026 through the full view's own reader (homeBannerUi.openingTabOf)
  const TODAY = new Date(2026, 10, 16, 12);
  const working = (age, stop, more = {}) => ({ configured: true, baseSalary: 24000, equityMin: 120000, bondMin: 60000, cashTarget: 20000, currentAge: age, currentAgeAsOf: '2026-11-16', retired: false, retireAge: stop, ...more });
  const retired = (more = {}) => ({ configured: true, baseSalary: 24000, equityMin: 120000, bondMin: 60000, cashTarget: 20000, currentAge: 66, currentAgeAsOf: '2026-11-16', retired: true, firstTaxYear: 2026, ...more });
  const LOCK = { locked: true, lockedAt: '2026-06-01T09:00:00.000Z' };
  const HELD = { lines: [{ ticker: 'VWRL', value: 50000, wrapper: 'SIPP' }], updatedAt: '2026-11-01' };
  const plan = (id, stress, decision = {}, extra = {}) => ({ id, planDetails: { name: id }, isActive: true, ...sc(stress, decision, extra) });
  const rows = [
    ['no figures yet', plan('p1', {}), { tab: 'stress', sub: 'stresssettings' }],
    // a saver who came in by the saver's door and typed what they pay in and their pension on the Accumulation planner
    // only: those are figures someone gave the plan, so it opens where they were typed, never on "no figures yet"
    ['saving, its figures typed on the Accumulation planner only', plan('p10', {}, {}, { accumulationTool: { settings: { currentAge: 30, retirementAge: 67, salary: 31000, potNow: 9000, netMonthly: 100, schemeType: 'ras', employerMonthly: 93 } } }), { tab: 'accumulation', sub: null }],
    ['a wizard plan with ages and the Accumulation planner\'s boxes empty', plan('p11', {}, {}, { accumulationTool: { settings: { currentAge: 30, retirementAge: 67, salary: 0, potNow: 0 } } }), { tab: 'stress', sub: 'stresssettings' }],
    ['saving, not locked', plan('p2', working(45, 62)), { tab: 'accumulation', sub: null }],
    ['inside the move window, not locked', plan('p3', working(58, 60)), { tab: 'stress', sub: null }],
    ['locked, still working, before the move window', plan('p4', working(50, 60), LOCK), { tab: 'accumulation', sub: null }],
    ['locked, inside the move window, something held', plan('p5', working(58, 60), LOCK, { holdings: HELD }), { tab: 'transition', sub: null }],
    ['locked, inside the move window, nothing held', plan('p6', working(58, 60), LOCK), { tab: 'decision', sub: 'plandoc' }],
    ['retired, not locked', plan('p7', retired()), { tab: 'stress', sub: null }],
    ['locked, living on it', plan('p8', retired(), LOCK), { tab: 'decision', sub: 'entry' }],
    ['closed', plan('p9', retired(), LOCK, { closedAt: '2026-09', nextPlanId: 'p8' }), { tab: 'decision', sub: 'history' }]
  ];
  it.each(rows)('%s', async (_, p, want) => {
    const { openingTabOf } = await import('../src/ui/homeBannerUi.js');
    const before = JSON.stringify(p);
    const got = await openingTabOf({ refreshLifeStage: async () => deriveStage(p, TODAY), getActiveScenarioId: async () => p.id, listScenariosAsync: async () => [p] }, TODAY);
    expect(got).toEqual(want);
    expect(JSON.stringify(p)).toBe(before);
  });
});

/**
 * The known list after 7.34.0: places where two pages, or two sentences, said two things about the same plan on the same day
 * (ONE ANSWER). Each block shows the disagreement as it was and holds the one reading now. Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { answerB } from './v7/b/_b.js';
import { keptPlansOf } from '../src/answers/keep/keptPlan.js';
import { lastsOf } from '../src/answers/plan/lastsRun.js';
import { saverVerdictOf } from '../src/answers/plan/saving.js';
import { answerFor } from '../src/answers/index.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { deriveTiming } from '../src/services/PlanTiming.js';
import { dateOf } from '../src/answers/plan/dates.js';
import { savingPlan, savingKernel, savingYearsByLife } from '../src/answers/shared/saving.js';
import { livesList } from '../src/answers/shared/lives.js';

describe('1. "Are you paying in enough?" counts the months to the stop, as the plan\'s own test does', () => {
  const N = 40;
  const KEPT_ON = '2026-09-30';
  // Pat: 60, a £200,000 pension, £600 a month going in, stopping at 63, £2,300 a month kept from question B
  const PAT = { household: 'single', you: { age: 60, pot: 200000, statePension: { kind: 'full' }, finalSalary: { has: true, yearly: 9000, fromAge: 63 }, payIn: { kind: 'total', total: 600 } },
    savings: 20000, isaGrowth: 'invested', savingsIn: 0, savingRisk: 'balanced', risk: 'balanced', charge: 0.5, endAge: 95, stop: { age: 63 }, confidence: 'balanced' };
  const ENV = { today: KEPT_ON, futures: N, seed: 0, trace: false };
  const pat = () => ({ ...keptPlansOf('b', answerB({ ...PAT, spend: { kind: 'amount', amount: 2300 } }, { ...ENV, detail: 'answer' }), ENV).yours, id: 'p1' });

  /** On `today`: the months to the stop, the plan's own test ("Does it last?", the Stress tester's and the Review's) and the saver verdict as the app runs it. */
  async function both(plan, today) {
    const now = dateOf(today);
    const months = deriveTiming(effectiveStressSettings(plan, { now }), now).monthsToStop;
    const { a } = lastsOf(plan, { today, futures: N, histories: false });
    const v = saverVerdictOf([{ plan }], plan.id, { today });
    const b = await answerFor('b', v.inputs, { today, futures: N, seed: 0, trace: false, detail: 'answer', ...(v.env || {}) });
    return { months, test: { lasted: Math.round(a.fixedAge * N), weighted: a.weighted }, saver: { lasted: N - b.chance.fails, weighted: b.chance.weighted }, b };
  }

  it('a stop part-way through a year: the chance the Saving tab gives is the plan\'s test, to the future', async () => {
    const plan = pat();
    // on the base, read on 15 December 2026 (33 months to the stop) the plan's test counted 25 of 40 and the Saving tab 24:
    // its saving years ran three whole years, the plan's 33 months
    for (const [today, months] of [['2026-12-15', 33], ['2027-03-10', 30], ['2027-06-20', 27]]) {
      const r = await both(plan, today);
      expect(r.months).toBe(months);
      expect(r.saver, today).toEqual(r.test);
    }
  }, 120000);

  it('a stop a whole number of years away: as before, figure for figure', async () => {
    const r = await both(pat(), KEPT_ON);
    expect(r.months).toBe(36);
    expect(r.saver).toEqual(r.test);
    // (7.36.0, one clock: the State Pension's first tax year by its weeks; 0.7305811529513448 on the months' count)
    expect(r.saver).toEqual({ lasted: 24, weighted: 0.7269470004364849 });
  }, 120000);

  it('the saving kernel at a count of months is the saving years at those months, life by life', () => {
    const lives = livesList(12, 8);
    const household = { people: [{ who: 'you', age: 60, pots: { pension: 100000, isa: 5000 }, saving: { payIn: { total: 500 }, savingsIn: 50 } }], chargesPct: 0.5, portfolio: { kind: 'risk', level: 'balanced' } };
    const env = { fromPlan: { stopAge: 63, monthsToStop: 33 } };
    const plan = savingPlan(household, 63, env);
    expect(plan.people[0].months).toBe(33);
    const kp = savingKernel(plan, 0, lives, 'pension');
    const ks = savingKernel(plan, 0, lives, 'savings');
    const y = savingYearsByLife(plan, 0, lives, { months: 33 });
    for (let i = 0; i < 12; i++) {
      const k = i * 4 + 3;
      expect(kp.A[i] + 500 * kp.B[i]).toBeCloseTo(y.pension[k] / y.price[k], 6);
      expect(ks.A[i] + 50 * ks.B[i]).toBeCloseTo(y.savings[k] / y.price[k], 6);
    }
    // another stop of the same plan: the same month of the year, the whole years between moved (a stop at 64: 45 months)
    expect(savingPlan(household, 64, env).people[0].months).toBe(45);
    // whole years: no months, the kernel it always was
    const whole = savingPlan(household, 63, { fromPlan: { stopAge: 63, monthsToStop: 36 } });
    expect(whole.people[0].months).toBeUndefined();
    expect(Array.from(savingKernel(whole, 0, lives).B)).toEqual(Array.from(savingKernel(savingPlan(household, 63, {}), 0, lives).B));
  });
});

// ---- 3: the old lock's sentence wherever the Review says the plan's month ------------------------------------------------
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { joDraft, asRead, at } from './helpers/joOneAnswer.js';
import { contextFor } from '../src/reading/context.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { sectionsOf } from '../src/ui/reviewView.js';
import { ladderApartOf as ladderStepApartOf } from '../src/reading/planMonth.js';

const DEC = new Date(2026, 11, 11, 12, 0, 0);
const words = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1').trim();
const OLD_LOCK = join(process.cwd(), 'tests', 'fixtures', 'one-answer', 'jo-ladder-locked-before-the-step-fix.json');
const reviewTakeOf = (L) => at(DEC, () => {
  const base = reviewBaseOf(L, contextFor(L, { now: DEC, plans: [L] }), { settings: effectiveStressSettings(L, { now: DEC }) });
  return words((sectionsOf(base).find((x) => x.id === 'take') || {}).html);
});

describe('3. the Review says why the ladder pays more than the step wherever it says the plan\'s month', () => {
  it('a ladder locked before the step was read as taken: said once in "What you can take out", with no take row', () => {
    const L = asRead(JSON.parse(readFileSync(OLD_LOCK, 'utf8')), DEC);
    const SAID = at(DEC, () => ladderStepApartOf(L, 2026)).words;
    const take = reviewTakeOf(L);
    // the base said the plan's month here with nothing after it: the sentence came only beside a take row
    expect(take).toContain('the plan pays');
    expect(take.split(SAID).length - 1).toBe(1);
  });
  it('a plan whose ladder and step agree says nothing more', () => {
    const d = joDraft();
    const L = asRead(d, DEC);
    expect(reviewTakeOf(L)).not.toContain('as if every pound were taxed');
  });
});

// ---- 4: the State Pension's words, one age and one day on every page -------------------------------------------------------
import { lifeTimelineOf } from '../src/services/LifeTimeline.js';
import { spLineHtml } from '../src/reading/statePension.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { incomeAnywayWords } from '../src/strategies/incomeAnyway.js';
import { spYearlyBoxValue } from '../src/ui/stressFormSp.js';

const personOn = (f) => { const d = joDraft(); f(d.stressTool.settings); return asRead(d, DEC); };
const spMark = (plan) => at(DEC, () => ((lifeTimelineOf(plan, { now: DEC }).marks || []).find((m) => m.kind === 'statePension') || {}).words || null);
const settingsLine = (plan) => at(DEC, () => words(spLineHtml(plan, { now: DEC })));
const anyway = (plan) => at(DEC, () => incomeAnywayWords(enginePlanOf({ settings: effectiveStressSettings(plan, { now: DEC }), now: DEC.toISOString() })));
// Kim: 70, State Pension paid since 20 May 2024 (date saved); Sam: 70, paid with no date saved; Ian: 65, the law's age has months
const KIM = (s) => { s.currentAge = 70; s.currentAgeAsOf = '2026-09-10'; s.shapeAgeNow = 70; s.spStartDate = '20 May 2024'; s.spWeeklyAmount = 221.2; };
const SAM = (s) => { s.currentAge = 70; s.currentAgeAsOf = '2026-09-10'; s.shapeAgeNow = 70; delete s.spStartDate; s.spWeeklyAmount = 0; s.statePension = 11000; delete s.statePensionYear; };
const IAN = (s) => { s.currentAge = 65; s.currentAgeAsOf = '2026-01-10'; s.shapeAgeNow = 65; delete s.spStartDate; s.spWeeklyAmount = 0; s.statePension = 11000; delete s.statePensionYear; };
const ALI = (s) => { delete s.spStartDate; s.spWeeklyAmount = 230; s.statePension = 11000; delete s.statePensionYear; };

describe('4. the State Pension: one age and one day, said as what is true on the day', () => {
  it('paid since a day gone: "has been paid since", at the age on that day (never "starts at 70")', () => {
    const kim = personOn(KIM);
    // (7.36.0) the age on the day by the plan's count of the age (70 on 10 September 2026). (one birthday) Counted from the
    // birthday every age in the plan reads (20 May, the State Pension date's: no date the timetable gives agrees with 70 on 10
    // September 2026), 68 on 20 May 2024; before, from 10 September (the day the age was given), 67 and 8 months
    expect(spMark(kim)).toBe('Your State Pension has been paid since 68 (20 May 2024): £11,502 a year before tax.');
    expect(anyway(kim)).toContain('State Pension (being paid now)');
  });
  it('paid with no date saved: the life line marks it, and the floor says "being paid now", never "from age 70"', () => {
    const sam = personOn(SAM);
    expect(spMark(sam)).toBe('Your State Pension has been paid since 66 (10 September 2022): £11,000 a year before tax, assumed as none was entered.');
    expect(anyway(sam)).toContain('State Pension (being paid now, assumed — none entered)');
    expect(anyway(sam)).not.toContain('from age 70');
  });
  it('an age with months: the life line says the age Settings says', () => {
    const ian = personOn(IAN);
    expect(spMark(ian)).toBe('Your State Pension starts at 66 and 10 months (10 November 2027): £11,000 a year before tax, in today\'s money, assumed as none was entered.');
    expect(settingsLine(ian)).toContain('from age 66 and 10 months');
  });
  it('a date ahead: the age on its day, from the one birthday (Jo, 63 on 10 September 2026: 66 on 9 June 2029, the birthday every age in the plan reads; 7.36.0 to 7.45.0 said 65 and 8 months, counted from 10 September)', () => {
    expect(spMark(personOn(() => {}))).toBe('Your State Pension starts at 66 (9 June 2029): £11,502 a year before tax, in today\'s money.');
  });
  it('Settings\' yearly box opens on the yearly figure the plan counts when the weekly one does not make it', () => {
    const ali = personOn(ALI);
    const s = effectiveStressSettings(ali, { now: DEC });
    expect(settingsLine(ali)).toContain('11,000');
    expect(spYearlyBoxValue(230, s)).toBe(11000);
    // a weekly figure with its date: weekly × 52, as before; nothing at all: empty
    expect(spYearlyBoxValue(221.2, effectiveStressSettings(personOn(() => {}), { now: DEC }))).toBe(11502);
    expect(spYearlyBoxValue('', null)).toBe('');
  });
});

// ---- 6: smaller things ----------------------------------------------------------------------------------------------------
import { riseYearOf } from '../src/answers/shared/saving.js';
import { lockCannotWords } from '../src/ui/lockFromStressUi.js';
import { homeBannerOf } from '../src/ui/homeBannerUi.js';

describe('6. smaller things', () => {
  it('a plan\'s own yearly rise in what goes in steps on the plan\'s years, not on the day it is read', () => {
    // a stop 33 months away (read in March) and 31 months away (read in May): the rise falls in the same calendar months
    const stepsOf = (M) => { const S = Math.ceil(M / 12); return Array.from({ length: M }, (_, m) => riseYearOf(m, S, M)); };
    const march = stepsOf(33), may = stepsOf(31);
    expect(march.slice(2)).toEqual(may);                  // May's months are March's from the third on
    expect(march.indexOf(1)).toBe(9);                     // the first rise 9 months on: a year before the stop's last year
    expect(stepsOf(36)).toEqual(Array.from({ length: 36 }, (_, m) => Math.floor(m / 12)));   // whole years: as before
  });
  it('the lock\'s words when the way cannot be bought tell what can be done, never instruct', () => {
    const W = lockCannotWords({ reason: 'it costs £412,000, £12,000 more than the pension at the start' });
    expect(W).not.toContain('Then lock the plan');
    expect(W).toContain('the plan can be locked');
  });
  it('the home banner with no day given reads no to-do (the page always gives the day)', () => {
    const html = readFileSync(join(process.cwd(), 'src', 'ui', 'homeBannerUi.js'), 'utf8');
    expect(html).toMatch(/homeBannerOf\(entriesOf\(plans, now\), activeId, \{ today: dayOf\(now\)/);
    expect(() => homeBannerOf([], 'x')).not.toThrow();
  });
});

// ---- A: where the rest of a year's step comes from, beside the plan's month from the pension ---------------------------------
import { incomeStepsOf } from '../src/reading/income.js';
import { whereAmIFor } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { ladderPosition, documentLadder } from '../src/services/LadderPosition.js';
import { ladderMonthContextOf, restOfYearOf, planMonthOfYear as oneMonthOf } from '../src/reading/planMonth.js';
const ladderRestOfYear = (pl, ty) => restOfYearOf(oneMonthOf(pl, ty));
import { ladderMonthsOf } from '../src/ui/planStartUi.js';
import { takeBasisOf } from '../src/ui/heldTest.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';

describe('A. a year a lump sum pays part of the step: where the rest comes from, on every page that says the plan\'s month', () => {
  // made-up Jo (tests/helpers/joOneAnswer.js), her ladder locked in September 2026; in 2031/32 the ladder pays £4,610 of the year
  // from the pension (at the plan's prices) and £6,288 comes from money from a relative, held as cash outside the pension
  // (the one-month round) from the one reader of the plan's month (src/reading/planMonth.js), never the document's row: the year's
  // income as the plan takes it, the lump sum as the run spends it
  const REST_2031 = 'In 2031/32 your plan’s income is £33,485 a year before tax, in that year’s money: £5,399 from your pension, £7,522 from a lump sum, £13,994 from the State Pension and £6,570 from other income.';
  const pagesOn = (Y) => {
    const D = new Date(Y, 5, 11, 12, 0, 0);
    const L = asRead(JSON.parse(readFileSync(OLD_LOCK, 'utf8')), D);
    return at(D, () => {
      const st = incomeStepsOf(L, contextFor(L, { now: D, plans: [L] })).steps;
      const strip = words(whereAmIHtml(whereAmIFor(L, { now: D }), null, { steps: st }));
      const card = ladderPosition(documentLadder(L.planDocument, 'gilt-rotation'), { today: D, month: ladderMonthContextOf(L, Y) }).instruction;
      const history = words(ladderMonthsOf(L, { 0: [{ taxYear: String(Y % 100) + '/' + String((Y + 1) % 100) }] }).hint);
      const T = testTodayOf(L, contextFor(L, { now: D, plans: [L] }));
      const p = enginePlanOf({ settings: T.run, now: D.toISOString() });
      const r = stressTestStrategy(T.run.strategyId, { ...p, mcRuns: 20, stride: 24 });
      const B = takeBasisOf({ plan: L, settings: T.run, phase: 'drawing', today: D.toISOString().slice(0, 10), runP: p, runR: r });
      return { L, strip, card, history, review: (B && B.apart) || '' };
    });
  };

  it('2031/32: the one reader says the rest in pounds, in that year\'s money', () => {
    const { L, strip, card, history, review } = pagesOn(2031);
    const R = at(new Date(2031, 5, 11, 12), () => ladderRestOfYear(L, 2031));
    expect(R).toMatchObject({ taxYear: 2031, pension: 5399, lump: 7522, sp: 13994, other: 6570, step: 33485 });
    expect(R.words).toBe(REST_2031);
    // the plan's month is said as from the pension on This period's card and the strip, and the rest is said after it
    expect(card).toContain('a month before tax from your pension');
    expect(card).toContain(REST_2031);
    expect(strip).toContain(REST_2031);
    expect(history).toContain('from your pension before tax');
    expect(history).toContain(REST_2031);
    // the Review's "Your plan sets out … from your pension this tax year" says it after (takeBasisOf)
    expect(review).toContain(REST_2031);
  }, 120000);

  it('a year with no lump sum (2032/33): nothing new is said', () => {
    const { L, card, history, strip } = pagesOn(2032);
    expect(at(new Date(2032, 5, 11, 12), () => ladderRestOfYear(L, 2032))).toBeNull();
    for (const t of [card, history, strip]) expect(t).not.toContain('the plan’s income is');
  }, 120000);
});

// ---- B: Moving, a ladder with rotation and no plan document --------------------------------------------------------------------
import { movingOf } from '../src/services/MovingByClass.js';
import { movingReadsOf } from '../src/services/MovingInputs.js';
import { rotatedWords } from '../src/ui/movingByClassView.js';
import { contractYearsOf } from '../src/ui/components/PlanDocumentView.js';

describe('B. Moving on a ladder with rotation and no plan document: the years after the cut age are said apart, in no total', () => {
  // a made-up ladder with rotation: cash for 2026/27, rungs for 2027/28 to 2030/31 at ages 65 to 68, the cut at 66
  const LADDER = { years: [
    { Y: 2026, age: 64, from: 'cash', need: 20000 },
    { Y: 2027, age: 65, from: 'rung-2027', need: 20000, matures: '2027-03-22' }, { Y: 2028, age: 66, from: 'rung-2028', need: 20000, matures: '2028-03-22' },
    { Y: 2029, age: 67, from: 'rung-2029', need: 20000, matures: '2029-03-22' }, { Y: 2030, age: 68, from: 'rung-2030', need: 20000, matures: '2030-03-22' }
  ] };
  const now = new Date(2026, 11, 16, 12);
  const plan = { id: 'pat', stressTool: { settings: { strategyId: 'gilt-rotation', retired: true } }, transition: {} };
  const of = (o = {}) => movingOf(plan, { now, settings: plan.stressTool.settings, ladder: LADDER, yields: { real: 0.02 }, ...o }).funding;
  const ROTATION = { cutAge: 66, trigger: 30 };

  it('no document: the years to the cut age are in the table; the years after it are said, and counted in no total', () => {
    const F = of({ rotation: ROTATION });
    expect(F.rows.map((r) => r.Y)).toEqual([2027, 2028]);
    expect(F.gapYears.concat(F.fundedYears).sort()).toEqual([2027, 2028]);
    expect(F.rotated).toEqual({ cutAge: 66, trigger: 30, years: [2029, 2030] });
    expect(rotatedWords(F.rotated)).toBe('After age 66, 2029/30 to 2030/31 are paid by the rung bought for each year unless shares fall 30% below their high: then the rotation sells those rungs for shares, and those years are paid from the shares instead. Your plan’s test says how often that happens; those years are not in the table above or its totals.');
    expect(movingHtml({ ...movingOf(plan, { now, settings: plan.stressTool.settings, ladder: LADDER, yields: { real: 0.02 }, rotation: ROTATION }) }, { yields: { real: 0.02 } })).toContain('data-mv-rotated="1"');
    // the gaps' cost is the two years' only
    expect(F.gapCost).toBeLessThan(of().gapCost);
  });

  it('a locked plan with a document: its years as the document pays them, the rotation not read again', () => {
    const doc = { strategy: { id: 'gilt-rotation', r: { signature: { triggeredShare: 0.2, rotateCutAge: 66, rotateTrigger: 30 }, plan: { years: LADDER.years } } },
      timeline: LADDER.years.map((y, i) => ({ y: i, taxYear: ty2(y.Y), age: y.age, contract: y.from === 'cash' ? 0 : 20000, market: y.from === 'cash' ? 20000 : 0, source: y.from })) };
    const F = of({ contractYears: contractYearsOf(doc), rotation: ROTATION });
    expect(F.rows.map((r) => r.Y)).toEqual([2027, 2028, 2029, 2030]);
    expect(F.rotated).toBeUndefined();
  });

  it('the page reads the cut age from the plan as the engine builds it, only with no document', () => {
    const d = joDraft();
    d.stressTool.settings.strategyId = 'gilt-rotation';
    const L = asRead(d, DEC);
    const R = at(DEC, () => movingReadsOf(L, effectiveStressSettings(L, { now: DEC }), { now: DEC, ladder: LADDER }));
    expect(R.contractYears).toBeNull();
    expect(R.rotation).toMatchObject({ cutAge: 75, trigger: 30 });
    const locked = asRead(JSON.parse(readFileSync(OLD_LOCK, 'utf8')), DEC);
    const R2 = at(DEC, () => movingReadsOf(locked, effectiveStressSettings(locked, { now: DEC }), { now: DEC, ladder: LADDER }));
    expect(Array.isArray(R2.contractYears)).toBe(true);
    expect(R2.rotation).toBeUndefined();
  });
});
const ty2 = (Y) => Y + '/' + String(Y + 1).slice(2);
import { movingHtml } from '../src/ui/movingByClassView.js';

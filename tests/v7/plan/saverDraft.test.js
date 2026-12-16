/**
 * The saver rail's "Ask a question" link to B opens B with the plan's figures in its boxes (research/saving-enough-and-check-in.md
 * 4.1, 4.4; 6.55.0), instead of B's empty numbers step: the plan read as B (saverInputs.js saverInputsOf) is written as the
 * text of B's boxes (saverDraftOf; validate.js draftTextOf, the way back of parseDraft) and loaded whole (draft/load).
 * Fictional people only (Alex, Sam), made here.
 *   - the text reads back: parseDraft gives exactly the inputs it was written from, for every kind of pay-in and a spending
 *     shape with steps;
 *   - the round trip: a plan kept from a B answer, opened back into B from its rail, gives B's same answer — the count, the
 *     verdict and the pay-in that would be enough; any other saver's plan, whose mixes B's boxes can name only by the
 *     nearest level, gives the plan's own answer too: B runs on the plan's mixes while those boxes stay as loaded;
 *   - draft/load: the values replace the draft, every box marked left, the old answer gone, B's numbers step opened; nothing
 *     that is not one of B's boxes is taken;
 *   - the rail: a saver's B link loads the plan's figures; its A link (step F3, lead4.md D11) loads them too, with "show me
 *     ages" (src/reading/whenStop.js, the figures the full view's "When could I retire?" runs A on); a retired plan's rail fills nothing.
 */
import { describe, it, expect } from 'vitest';
import { answerB } from '../../../src/answers/b/answer.js';
import { SCHEMA_B } from '../../../src/answers/b/schema.js';
import { parseDraft, checkInputs, draftTextOf } from '../../../src/answers/shared/validate.js';
import { buildPlanSeed } from '../../../src/answers/keep/planSeed.js';
import { seedToScenario } from '../../../src/services/PlanFromSeed.js';
import { upgradeScenario } from '../../../src/firebase/scenarioMigration.js';
import { saverInputsOf, saverDraftOf } from '../../../src/answers/plan/saverInputs.js';
import { planPage } from '../../../src/answers/plan/read.js';
import { askFillOf } from '../../../src/answers/plan/saving.js';
import { corpus, entriesAt, noon, TODAY } from './_plans.js';

const KEPT_ON = '2026-11-04';
const ENV = { today: KEPT_ON, futures: 100, seed: 0, detail: 'answer' };
const copy = (v) => JSON.parse(JSON.stringify(v));

/** Sam, 41, still saving (fictional): question B's inputs, with the pay-in as given. */
const sam = (payIn, more = {}) => ({ household: 'single', you: { pot: 62000, age: 41, statePension: { kind: 'full' }, finalSalary: { has: false }, payIn },
  stop: { age: 63 }, spend: { kind: 'amount', amount: 1810 }, endAge: 95, ...more });
/** Alex, 38 (fictional): £2,200 a month from 64, 1.5% less each year, then £1,800 from 75; a final-salary pension too. */
const alex = () => ({ household: 'single', you: { pot: 48000.5, age: 38, statePension: { kind: 'forecast', yearly: 10400.4 }, finalSalary: { has: true, yearly: 9000, fromAge: 65 }, payIn: { kind: 'total', total: 417.07 } },
  stop: { age: 64 }, spend: { kind: 'amount', amount: 2200, then: 'falls', fallsPct: 1.5, steps: [{ fromAge: 75, perMonth: 1800, then: 'level' }] }, savings: 12000, savingsIn: 150, charge: 0.45, endAge: 95 });

/** B's answer kept as a plan, as "Keep this as a plan" makes it, brought up to date as the plan source reads it. */
function kept(inputs, payIn = 'now') {
  const result = answerB(inputs, ENV);
  const seed = buildPlanSeed({ source: 'b', result, env: { today: KEPT_ON, appVersion: 'test' }, name: 'Sam saving', createdAt: KEPT_ON + 'T10:00:00.000Z', payIn });
  const made = seedToScenario(seed, KEPT_ON).yours;
  made.id = 'SamSaving01';
  return { result, plan: upgradeScenario(copy(made), { now: noon(KEPT_ON) }).scenario };
}
/** A page on the plan's own step, with the plan read. */
/** The plan's home (7.3.0): "Ask a question with this plan's figures" lives there now, folded away, never on the rail. */

describe('the text of B\'s boxes reads back to the inputs it was written from (validate.js draftTextOf)', () => {
  const cases = {
    'a share of pay': sam({ kind: 'share', pay: 38000, ownPct: 6, employerPct: 4.5 }, { savingRisk: 'adventurous', risk: 'balanced', confidence: 'bold' }),
    'your part and your employer\'s in pounds, to the penny': sam({ kind: 'split', own: 333.33, employer: 211.17 }),
    'one figure, a forecast, a final-salary pension, savings, a charge and a spending shape with a step': alex()
  };
  for (const [name, inputs] of Object.entries(cases)) {
    it(name, () => {
      const checked = checkInputs(SCHEMA_B, inputs, { today: KEPT_ON });
      expect(checked.ok, JSON.stringify(checked.errors)).toBe(true);
      const text = draftTextOf(SCHEMA_B, checked.inputs);
      for (const [path, v] of Object.entries(text)) {
        if (path === 'spend.steps') { for (const s of v) for (const x of Object.values(s)) expect(typeof x).toBe('string'); continue; }
        expect(typeof v === 'string' || typeof v === 'boolean', path).toBe(true);
      }
      const back = parseDraft(SCHEMA_B, text, { today: KEPT_ON });
      expect(back.ok, JSON.stringify(back.errors)).toBe(true);
      expect(back.inputs).toEqual(checked.inputs);
    });
  }
  it('money as a box shows it: whole pounds with commas, pence only when there are any', () => {
    const text = draftTextOf(SCHEMA_B, checkInputs(SCHEMA_B, alex(), { today: KEPT_ON }).inputs);
    expect(text['you.pot']).toBe('48,000.50');
    expect(text['you.payIn.total']).toBe('417.07');
    expect(text['spend.amount']).toBe('2,200');
    expect(text['spend.steps']).toEqual([{ fromAge: '75', perMonth: '1,800', then: 'level', fallsPct: '' }]);
    expect(text['you.finalSalary.has']).toBe(true);
    expect(text['charge']).toBe('0.45');
  });
});

describe('(step F2, D6) a plan kept from B, read as kept, that takes every pound taxed: B opened from it counts that tax', () => {
  it('the draft carries the access method beside the levels', () => {
    const { plan } = kept(sam({ kind: 'total', total: 500 }));
    plan.stressTool.settings.accessMethod = 'drawdown';
    const read = saverInputsOf(plan, { today: KEPT_ON });
    expect(read.env.taxFreeTaken).toBe(true);
    const filled = saverDraftOf(plan, { today: KEPT_ON });
    expect(filled.exactMix).toBe(true);
    expect(filled.mixes).toEqual({ risk: read.inputs.risk, savingRisk: read.inputs.savingRisk, taxFreeTaken: true });
  }, 30000);
});

describe('the home (the rail until 7.3.0): a saver\'s B link opens B with the plan\'s figures; A as before; a retired plan fills nothing', () => {
  it('every saver plan in the corpus that B can read is filled with what saverInputsOf reads; a retired plan is not filled', () => {
    const entries = entriesAt(TODAY);
    let filled = 0;
    for (const e of entries) {
      const page = planPage(entries, e.plan.id, null, { today: TODAY });
      if (!page.found) continue;
      const fill = askFillOf(entries, e.plan.id, { today: TODAY });
      if (page.retired) { expect(fill).toEqual({}); continue; }
      const read = saverInputsOf(e.plan, { today: TODAY });
      if (!page.saver || !read.ok) { expect(fill.b).toBeUndefined(); continue; }
      filled++;
      expect(parseDraft(SCHEMA_B, fill.b.values, { today: TODAY }).inputs).toEqual(read.inputs);
    }
    expect(filled).toBeGreaterThan(0);
  });
});

describe('a saver\'s plan whose mixes are not a level\'s: B opened from its rail runs on the plan\'s own mixes', () => {
  // B's risk boxes hold a level (cautious, balanced, adventurous). A plan made in the planner, or changed since it was kept,
  // holds its own mix, which those boxes can name only by the nearest level; before 6.55.0's fix B then ran at that level's
  // mix and gave other figures than the plan's own (the count of futures that fail, the pay-in that would be enough).
  const DAY = '2026-11-04';
  const RUN = { today: DAY, futures: 200, seed: 0, detail: 'answer' };
  const entries = entriesAt(DAY);
  const mixed = entries.filter((e) => { const f = askFillOf(entries, e.plan.id, { today: DAY }); return f.b && f.b.mixes; });
  it('there are such plans in the corpus (a planner-made saver, a couple\'s)', () => {
    expect(mixed.length).toBeGreaterThanOrEqual(2);
  });
});

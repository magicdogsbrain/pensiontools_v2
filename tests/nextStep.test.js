/**
 * 6.20.2 — the next-step banner follows the life stage (research/v7/square-one-audit.md §1, §5 item 1).
 *
 * Before: once the budget, the target and the Stress settings were done, the banner told everyone — a saver 12 years
 * from retiring included — to "set up the monthly Decision Tool"; the stage's own advice waited behind it. A plan made
 * from a V7 answer with no budget was told "Start here: walk through what retirement will actually cost".
 * Now: the onboarding chain's last step is the stage's own sentence (a saver → the Saving tab); only a plan
 * the app cannot place (no age today) keeps the Decision tool step. A plan from a V7 answer gets its budget offered as a
 * guide, never "Start here", and is never offered "use the budget as the start of the income shape".
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { nextStepFor, nextStepAction, NEXT_STEP_WORDS, spendingSetOf } from '../src/services/NextStep.js';
import { STAGES } from '../src/services/LifeStage.js';
import { parse } from '../src/ui/inlineHandlers.js';

const stage = (key, extra = {}) => {
  const d = STAGES[key];
  return { key, label: d.label, locked: ['committed-saving', 'bridge', 'running'].includes(key), banner: d.banner ? { ...d.banner, text: d.banner.text.replace(/\{start\}/g, '2037/38') } : null, ...extra };
};
const budgetWith = (annual) => ({ lines: annual ? [{ annual, tier: 'essential' }] : [], derived: { allInComfortableMonthly: annual / 12 } });
const DONE = { budget: budgetWith(24000), stress: { baseSalary: 30000, configured: true }, decision: { configured: false } };
const text = (step) => step.html.replace(/<[^>]+>/g, '');

describe('the onboarding chain (a plan made in today\'s app): unchanged until its last step', () => {
  it('no spending set anywhere → "Start here" with the walk-through, until it is put away', () => {
    const s = nextStepFor({ ...DONE, budget: budgetWith(0), stress: { baseSalary: 0, configured: true }, stage: stage('saving') });
    expect(text(s)).toBe(NEXT_STEP_WORDS.startHere);
    expect(s.btn).toBe('Start the budget walk-through');
    expect(s.action).toEqual({ kind: 'budget-wizard' });
    expect(s.walk).toBe(true);
    // put away for good: the chain goes on without it
    expect(nextStepFor({ ...DONE, budget: budgetWith(0), stress: { baseSalary: 0, configured: true }, decision: { configured: false }, stage: stage('approaching'), walkPutAway: true }).html).not.toContain('Start here');
  });
  it('(F2) spending typed in Settings, no budget: never "Start here"', () => {
    expect(spendingSetOf({ budget: budgetWith(0), stress: { baseSalary: 30000 } })).toBe(true);
    expect(spendingSetOf({ budget: budgetWith(0), stress: {}, fromAnswer: true })).toBe(true);
    expect(spendingSetOf({ budget: budgetWith(0), stress: {} })).toBe(false);
    const s = nextStepFor({ ...DONE, budget: budgetWith(0), stage: stage('approaching') });
    expect(text(s)).toBe(STAGES.approaching.banner.text);
  });
  it('a budget but no target → use it as the start of the income shape', () => {
    const s = nextStepFor({ ...DONE, stress: { baseSalary: 0 }, stage: stage('approaching') });
    expect(text(s)).toMatch(/^Your budget adds up to about £2,000\/mo take-home\. That is today's spending/);
    expect(s.btn).toBe('Use it as the start of my income shape');
    expect(s.action).toEqual({ kind: 'apply-budget' });
  });
  it('a target but the Stress tester not set up → its settings', () => {
    const s = nextStepFor({ ...DONE, stress: { baseSalary: 30000 }, stage: stage('saving') });
    expect(s.btn).toBe('Open Stress Tester settings');
    expect(s.action).toEqual({ kind: 'stress-settings' });
  });
});

describe('the last step follows the life stage, not "set up the Decision tool"', () => {
  it('(F2) a saver whose spending is set: no stage sentence and never the Decision tool (the banner says what is next for them)', () => {
    expect(nextStepFor({ ...DONE, stage: stage('saving') })).toBeNull();
  });
  it('a saver with no spending set, the walk-through put away: pointed at the Saving tab', () => {
    const s = nextStepFor({ ...DONE, budget: budgetWith(0), stress: { configured: true }, stage: stage('saving'), walkPutAway: true });
    expect(text(s)).toBe(STAGES.saving.banner.text);
    expect(s.btn).toBe('Open the Saving tab');
    expect(s.action).toEqual({ kind: 'tab', tab: 'accumulation' });
    expect(text(s)).not.toMatch(/Decision Tool/i);
  });
  it('someone within five years: on course first (Accumulation), then the plan they will draw on; the lock and the move when ready, never the next step (release step R2)', () => {
    const s = nextStepFor({ ...DONE, stage: stage('approaching') });
    // only the words changed: the button is the Stress tester's, as before, the tab this stage opens on
    expect(s.btn).toBe('Open the Stress tester');
    expect(s.action).toEqual({ kind: 'tab', tab: 'stress' });
    expect(text(s)).toContain('Check you are on course (the Saving tab)');
    expect(text(s)).toContain('locking it and moving your mix come when you are ready');
    expect(text(s)).not.toMatch(/then lock the plan|start moving your holdings/);
  });
  it('a retiree with a draft: stress-test it, then lock it from the Stress tester\'s Settings page', () => {
    const s = nextStepFor({ ...DONE, stage: stage('draft-retired') });
    expect(text(s)).toContain('lock it from the Stress tester');
    expect(s.action).toEqual({ kind: 'tab', tab: 'stress' });
  });
  it('a plan the app cannot place (no age today) still gets the Decision tool step', () => {
    const s = nextStepFor({ ...DONE, stage: stage('unknown') });
    expect(s.btn).toBe('Open the Decision Tool');
    expect(s.action).toEqual({ kind: 'tab', tab: 'decision' });
  });
  it('no stage worked out: as before, the Decision tool step', () => {
    expect(nextStepFor({ ...DONE, stage: null }).btn).toBe('Open the Decision Tool');
  });
  it('everything done and no stage sentence: nothing to say', () => {
    expect(nextStepFor({ ...DONE, decision: { configured: true }, stage: stage('unknown') })).toBeNull();
  });
  it('the stage still speaks once the Decision tool is set up (someone within the window who set it up anyway)', () => {
    expect(nextStepFor({ ...DONE, decision: { configured: true }, stage: stage('approaching') }).btn).toBe('Open the Stress tester');
  });
});

describe('a locked plan: its stage speaks, or nothing (as before)', () => {
  it('locked while saving → the stage\'s sentence, whatever the chain would say', () => {
    const s = nextStepFor({ budget: budgetWith(0), stress: {}, decision: {}, stage: stage('committed-saving') });
    expect(text(s)).toBe(STAGES['committed-saving'].banner.text.replace(/\{start\}/g, '2037/38'));
    // a locked saver keeps paying in and recording the pot: the Saving tab, never "buying the target portfolio"
    expect(s.action).toEqual({ kind: 'tab', tab: 'accumulation' });
    expect(text(s)).not.toMatch(/target portfolio/);
  });
  it('running → nothing (the where-am-I strip speaks)', () => {
    expect(nextStepFor({ budget: budgetWith(0), stress: {}, decision: {}, stage: stage('running') })).toBeNull();
  });
});

describe('a plan made from a V7 answer: the budget is a guide, never "Start here"', () => {
  it('no budget: the stage speaks, with the budget offered as a guide beside it until that is put away', () => {
    const s = nextStepFor({ ...DONE, budget: budgetWith(0), stage: stage('approaching'), fromAnswer: true });
    expect(text(s)).not.toMatch(/Start here/);
    expect(text(s)).toContain(STAGES.approaching.banner.text);
    expect(text(s)).toContain('Your budget is a guide');
    expect(s.walk).toBe(true);
    expect(s.btn).toBe('Open the Stress tester');
    expect(s.html).toContain('data-on-click="switchToTab(\'budget\'); setTimeout(() => openBudgetWizard(), 400); return false;"');
    expect(text(nextStepFor({ ...DONE, budget: budgetWith(0), stage: stage('approaching'), fromAnswer: true, walkPutAway: true }))).not.toContain('Your budget is a guide');
    // a saver: the amount chosen is their spending, so nothing here (what is next is said instead)
    expect(nextStepFor({ ...DONE, budget: budgetWith(0), stage: stage('saving'), fromAnswer: true })).toBeNull();
  });
  it('the guide link is a handler the page can run', () => {
    expect(() => parse("switchToTab('budget'); setTimeout(() => openBudgetWizard(), 400); return false;")).not.toThrow();
  });
  it('with a budget: the stage alone, no guide line', () => {
    const s = nextStepFor({ ...DONE, stage: stage('approaching'), fromAnswer: true });
    expect(text(s)).toBe(STAGES.approaching.banner.text);
  });
  it('never offers to turn the budget into the target', () => {
    const s = nextStepFor({ ...DONE, stress: { baseSalary: 0, configured: true }, stage: stage('approaching'), fromAnswer: true });
    expect(s.action).not.toEqual({ kind: 'apply-budget' });
    expect(text(s)).not.toMatch(/income shape/);
  });
  it('(F2) no budget and nothing else to say: nothing, never the walk-through on its own (the amount chosen is the spending)', () => {
    expect(nextStepFor({ ...DONE, budget: budgetWith(0), decision: { configured: true }, stage: stage('unknown'), fromAnswer: true })).toBeNull();
  });
  it('locked: its stage speaks; no guide line', () => {
    const s = nextStepFor({ ...DONE, budget: budgetWith(0), stage: stage('committed-saving'), fromAnswer: true });
    expect(text(s)).not.toContain('Your budget is a guide');
  });
});

describe('nextStepAction: what each button does', () => {
  const fakeWin = () => {
    const calls = [];
    const win = {
      calls,
      switchToTab: (t) => calls.push(['tab', t]),
      openBudgetWizard: () => calls.push(['wizard']),
      applyBudgetToPlan: async () => calls.push(['apply']),
      updateNextStepBanner: () => calls.push(['banner']),
      scrollTo: () => calls.push(['top']),
      document: { querySelector: (q) => ({ click: () => calls.push(['click', q]) }) }
    };
    return win;
  };
  const flush = () => new Promise((r) => setTimeout(r, 450));
  it('the walk-through, the budget, the Stress settings and a tab with its sub-tab', async () => {
    let w = fakeWin(); nextStepAction({ kind: 'budget-wizard' }, w)(); await flush();
    expect(w.calls).toEqual([['tab', 'budget'], ['wizard']]);
    w = fakeWin(); await nextStepAction({ kind: 'apply-budget' }, w)();
    expect(w.calls).toEqual([['apply'], ['banner']]);
    w = fakeWin(); nextStepAction({ kind: 'stress-settings' }, w)(); await flush();
    expect(w.calls).toEqual([['tab', 'stress'], ['top'], ['click', '.sub-tab[data-stresstab="stresssettings"]']]);
    w = fakeWin(); nextStepAction({ kind: 'tab', tab: 'decision', sub: 'plandoc' }, w)(); await flush();
    expect(w.calls).toEqual([['tab', 'decision'], ['click', '.sub-tab[data-decisiontab="plandoc"]']]);
    // a month to record (the walk: "Record October" opened on November): Monthly Entry, its month box set and its listeners run
    w = fakeWin();
    const box = { value: '2026-11', events: [], dispatchEvent(ev) { this.events.push(ev.type); } };
    w.document.getElementById = (id) => (id === 'entryMonth' ? box : null);
    w.Event = class { constructor(type) { this.type = type; } };
    nextStepAction({ kind: 'tab', tab: 'decision', sub: 'entry', month: '2026-10' }, w)(); await flush();
    expect(w.calls).toEqual([['tab', 'decision'], ['click', '.sub-tab[data-decisiontab="entry"]']]);
    expect(box.value).toBe('2026-10');
    expect(box.events).toEqual(['input', 'change']);
    // 7.10.0: a page of the new app (the plan home's review, "did you stop work?"): its address there
    w = { ...fakeWin(), location: { href: '/classic/' } };
    nextStepAction({ kind: 'v7', href: '../#/plan/AlexReview01/review' }, w)();
    expect(w.location.href).toBe('../#/plan/AlexReview01/review');
    // the start's own action is gone (7.10.0: the start is changed under Timing, never a banner of its own)
    w = fakeWin(); nextStepAction({ kind: 'start-later' }, w)(); await flush();
    expect(w.calls).toEqual([]);
  });
});

// retaken in 7.10.0 (spec-7100 §5): the banner's reading moved to src/ui/homeBannerUi.js (the plan home's first thing due,
// else this chain); index.html keeps the newer-plan banner and the stage, first, and hands the rest to it
// retaken in 7.11.0 (spec-7110 §5): the three steps moved to homeBannerUi.js updateHomeBanner, in the same order; index.html
// keeps one line that hands it the page's own functions
describe('index.html: the banner is the module\'s', () => {
  const html = readFileSync('index.html', 'utf8');
  const at = html.indexOf('window.updateNextStepBanner = () => updateHomeBanner(window, document, {');
  const fn = html.slice(at, html.indexOf('\n', at));
  const ui = readFileSync('src/ui/homeBannerUi.js', 'utf8');
  const update = ui.slice(ui.indexOf('export async function updateHomeBanner('), ui.indexOf('\n}\n', ui.indexOf('export async function updateHomeBanner(')));
  it('the page works out the stage first and hands it to the module, which reads the plan and the home and hands both to nextStepFor', () => {
    expect(at).toBeGreaterThan(-1);
    for (const name of ['showPlanNewerBanner', 'refreshLifeStage', 'getActiveScenarioId', 'listScenariosAsync', 'planFromAnswer']) expect(fn, name).toContain(name);
    expect(update.indexOf('deps.showPlanNewerBanner()')).toBeGreaterThan(-1);
    expect(update.indexOf('deps.showPlanNewerBanner()')).toBeLessThan(update.indexOf('deps.refreshLifeStage()'));
    expect(update.indexOf('deps.refreshLifeStage()')).toBeLessThan(update.indexOf('showHomeBanner(win, doc,'));
    expect(ui).toContain('nextStepFor(');
    expect(ui).toContain('planFromAnswer()');
    expect(ui).toContain('nextStepAction(');
    expect(ui).toContain('homeOf(');
    expect(fn + ui).not.toContain('set up the monthly Decision Tool');
  });
  // 7.11.0: the banner sets the way back to the simple view (#classicToSimple) to the plan that is open, so every way the
  // plan menu changes the open plan without a reload redraws it — a switch, and a delete of the open plan (which opens
  // another: ScenarioRepository.deleteScenario); before, a delete left the way back on the plan that was gone
  // step S (lead4.md R2): a switch and a delete go through changePlan → repaintPlan (src/ui/repaintPlan.js), which draws the
  // plan menu again and then the banner, after the plan has changed
  it('the plan menu redraws the banner after a switch and after a delete, once the menu is drawn again', () => {
    const block = (from, to) => { const a = html.indexOf(from); const b = html.indexOf(to, a + from.length); expect(a, from).toBeGreaterThan(-1); expect(b, to).toBeGreaterThan(a); return html.slice(a, b); };
    expect(block('// Click to switch scenario', '// Rename buttons')).toContain('await choosePlan(id, switchScenario);');
    expect(block('// Delete buttons', 'showToast(\'Failed to delete plan: \'')).toContain("await changePlan('delete', () => deleteScenario(id));");
    const mod = readFileSync('src/ui/repaintPlan.js', 'utf8');
    const forms = mod.slice(mod.indexOf('async function repaintForms('), mod.indexOf('/** A Decision page drawn'));
    expect(forms.indexOf('await d.renderScenarioSelector();')).toBeGreaterThan(-1);
    expect(forms.indexOf('await d.renderScenarioSelector();')).toBeLessThan(forms.indexOf('win.updateNextStepBanner'));
    expect(mod).toMatch(/const choosePlan = \(id, switchTo\) => trackBusy\(inTurn\(async \(\) => \{\n\s*if \(!id \|\| \(await getActiveScenarioId\(\)\) === id\) return false;\n\s*return changePlanNow\('switch'/);
    const change = mod.slice(mod.indexOf('async function changePlanNow('));
    expect(change.indexOf('await change();')).toBeLessThan(change.indexOf('await repaintPlanNow(reason);'));
  });
});

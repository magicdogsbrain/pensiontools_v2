/**
 * 7.19.0 — the step that changes a locked plan's way of drawing or mix (src/ui/wayChangeUi.js, its words src/ui/wayChangeView.js)
 * and the pages that list the changes: every control it draws is one the page's handler grammar can read (inlineHandlers.js),
 * its words tell and never instruct, and the step makes the one logged write with the plan document written again. Also: the
 * changes on History (Over the years), the figure on the day of the change beside the lock's (This period and the Review), and
 * the Review's lines. Made-up plans only (corpus 13: Pat, a locked full ladder; 04: a locked buckets plan; 18: a closed plan).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from '../src/ui/inlineHandlers.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { wayChangePatch, mixOfChoice, logOf, changesOf, latestChangeOf, LOG_ROOT, wayOf } from '../src/services/WayChange.js';
import { wayChangeStepHtml, wayChangesListHtml, changeLineOf, mixText, WAY_CHANGE_WORDS } from '../src/ui/wayChangeView.js';
import { installWayChange, documentKeepingPosition } from '../src/ui/wayChangeUi.js';
import { runForDocument } from '../src/answers/plan/lastsRun.js';
import { documentPatch } from '../src/answers/plan/lock.js';
import { earlierTestNote } from '../src/services/OneAnswer.js';
import { overTheYearsOf } from '../src/services/OverTheYears.js';
import { overTheYearsHtml } from '../src/ui/overTheYearsView.js';
import { atLockOf, lockCompareOf, changeCompareOf } from '../src/ui/periodRuns.js';
import { directionTableOf } from '../src/ui/reviewView.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf } from '../src/reading/gather.js';
import { applyPatch } from '../src/answers/plan/about.js';
import { PlanLockedError } from '../src/services/LockedPlanGuard.js';
import { STRATEGY_NAMES } from '../src/strategies/stressTest.js';

const NOW = new Date(2026, 11, 13, 12);
const AT = NOW.toISOString();
const load = (name) => upgradeScenario(JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')), { now: NOW }).scenario;
const handlersOf = (html) => [...html.matchAll(/data-on-[a-z]+="([^"]*)"/g)].map((m) => m[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
const unreadable = (html) => handlersOf(html).filter((h) => { try { parse(h); return false; } catch (e) { return true; } });
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const NEVER = [/strategy log/i, /\byou should\b/i, /\bfails?\b/i, /run-up/i, /\bbridge\b/i, /\bbetter\b/i];

const pat = load('13-stopped-drawing-since');
const toPnv = wayChangePatch(pat, { to: { strategyId: 'pots-and-valves' }, at: AT, tested: { was: { chance: 100, one: true }, now: { chance: 91.2, one: false }, from: 'your record for November 2026' } });
const patAfter = applyPatch(pat, { ...toPnv.patch, planDocument: { ...pat.planDocument, changedAt: AT, atLock: atLockOf(pat.planDocument) } });

const done = (chance, one = false) => ({ state: 'done', chance, futures: one ? 1 : 1000, one, short: false });
const STEPS = {
  wayAsk: { kind: 'way', phase: 'ask', today: '2026-12-13', wayFrom: 'full-il-gilt', wayTo: 'pots-and-valves', mixChanged: false, mixFrom: null, mixTo: null, test: { was: done(100, true), now: done(91.2) }, from: 'your record for November 2026', endAge: 92 },
  wayWorking: { kind: 'way', phase: 'ask', today: '2026-12-13', wayFrom: 'full-il-gilt', wayTo: 'pots-and-valves', test: { was: { state: 'working' }, now: { state: 'working' } } },
  mixAsk: { kind: 'mix', phase: 'ask', today: '2026-12-13', wayFrom: 'buckets-in-order', wayTo: 'buckets-in-order', mixChanged: true, mixFrom: { key: 'balanced', custom: false, shares: { shares: 50, bonds: 40, other: 0, cash: 10 }, tent: false }, mixTo: { key: 'cautious', custom: false, shares: { shares: 30, bonds: 45, other: 0, cash: 25 }, tent: true }, choice: { level: 'cautious', sleeve: false, tent: true }, test: { was: done(88), now: done(84) } },
  mixNothing: { kind: 'mix', phase: 'ask', today: '2026-12-13', nothing: true, choice: { level: 'balanced', sleeve: false, tent: false }, test: { was: done(88), now: { state: 'working' } } },
  back: { kind: 'back', phase: 'ask', today: '2027-01-20', backTo: '2026-12-13', wayFrom: 'pots-and-valves', wayTo: 'full-il-gilt', test: { was: done(91), now: done(100, true) } },
  saving: { kind: 'way', phase: 'saving', today: '2026-12-13', wayFrom: 'full-il-gilt', wayTo: 'pots-and-valves', test: { was: done(100, true), now: done(91) } },
  done: { kind: 'way', phase: 'done', at: '2026-12-13', wayFrom: 'full-il-gilt', wayTo: 'pots-and-valves', mixChanged: false },
  refused: { kind: 'way', phase: 'refused', why: WAY_CHANGE_WORDS.unaffordable },
  cannot: { kind: 'way', phase: 'ask', today: '2026-12-13', wayFrom: 'pots-and-valves', wayTo: 'full-il-gilt', test: { was: done(80), now: { state: 'failed', unaffordable: true, why: 'it costs more than the pot' } } }
};

describe('the step\'s controls and words', () => {
  for (const [name, st] of Object.entries(STEPS)) {
    it(name + ': every control is readable, and no word instructs or misnames', () => {
      const html = wayChangeStepHtml(st, { names: STRATEGY_NAMES });
      expect(unreadable(html)).toEqual([]);
      const t = textOf(html);
      for (const re of NEVER) expect(re.test(t), name + ' says ' + re).toBe(false);
    });
  }
  it('says what changes, what does not, and the test as it is and with the change side by side', () => {
    const t = textOf(wayChangeStepHtml(STEPS.wayAsk, { names: STRATEGY_NAMES }));
    expect(t).toContain('What changes, from today (13 December 2026)');
    expect(t).toContain('The way of drawing becomes Pots & Valves. It is Full index-linked gilt ladder now.');
    expect(t).toContain('Your recorded months: every figure stays as you recorded it');
    expect(t).toContain('The income the plan pays, its income steps and its dates.');
    expect(t).toContain('As it is');
    expect(t).toContain('With the change');
    expect(t).toContain('Paid in full');
    expect(t).toContain('91%');
    expect(t).toContain('Change it');
    expect(t).toContain('Leave it');
    const handlers = handlersOf(wayChangeStepHtml(STEPS.wayAsk, {}));
    expect(handlers).toEqual(expect.arrayContaining(['wayChangeGo()', 'wayChangeLeave()']));
    expect(handlersOf(wayChangeStepHtml(STEPS.mixAsk, {}))).toEqual(expect.arrayContaining(['wayChangeMixPick()']));
    expect(handlersOf(wayChangeStepHtml(STEPS.done, {}))).toEqual(expect.arrayContaining(['wayChangeBack()', 'wayChangeLeave()']));
  });
  it('a way that cannot be paid for from today\'s figures is not offered, and says why', () => {
    const html = wayChangeStepHtml(STEPS.cannot, { names: STRATEGY_NAMES });
    expect(handlersOf(html)).not.toContain('wayChangeGo()');
    expect(textOf(html)).toContain('Cannot be paid for from the pots: it costs more than the pot');
    expect(textOf(html)).toContain(WAY_CHANGE_WORDS.unaffordableNow);
  });
  it('a mix in words, as the Settings page names it', () => {
    expect(mixText(STEPS.mixAsk.mixTo)).toBe('Cautious: 30% shares, 45% bonds, 25% cash, with the bond tent');
    expect(mixText({ key: 'balanced', custom: true, shares: { shares: 55, bonds: 30, other: 10, cash: 5 }, tent: false })).toBe('your own split: 55% shares, 30% bonds, 10% diversifiers, 5% cash');
  });
  it('after the change: saved, from when, and "Change it back"', () => {
    const t = textOf(wayChangeStepHtml(STEPS.done, { names: STRATEGY_NAMES }));
    expect(t).toContain('Saved. From 13 December 2026, the plan draws by Pots & Valves.');
    expect(t).toContain('Your recorded months are as they were.');
    expect(t).toContain('Change it back');
  });
});

describe('the changes listed, newest first, with their dates', () => {
  const back = wayChangePatch(patAfter, { back: latestChangeOf(patAfter).was, at: '2027-01-20T12:00:00.000Z' });
  const two = applyPatch(patAfter, back.patch);
  it('the plan document page', () => {
    const html = wayChangesListHtml(two, { names: STRATEGY_NAMES, lockedOn: two.decisionTool.settings.lockedAt });
    expect(unreadable(html)).toEqual([]);
    const items = [...html.matchAll(/<li>([^<]*)<\/li>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
    expect(items).toEqual([
      '20 January 2027: the way of drawing went back from Pots & Valves to Full index-linked gilt ladder.',
      '13 December 2026: the way of drawing changed from Full index-linked gilt ladder to Pots & Valves.'
    ]);
    expect(handlersOf(html)).toEqual(['wayChangeBack()']);
    expect(wayChangesListHtml(pat, {})).toBe('');
    expect(wayChangesListHtml(two, { closed: true })).not.toContain('wayChangeBack');
  });
  it('a mix change in words', () => {
    const b = load('04-buckets-running');
    const m = applyPatch(b, wayChangePatch(b, { mix: mixOfChoice(b.stressTool.settings, { level: 'cautious', tent: true }), at: AT }).patch);
    expect(changeLineOf(changesOf(m)[0], STRATEGY_NAMES)).toMatch(/^13 December 2026: your mix changed from .+ to Cautious: 30% shares, 45% bonds, 25% cash, with the bond tent\.$/);
  });
  it('History, Over the years: a mark where the way changed, said once, and the list', () => {
    const o = overTheYearsOf(two.decisionTool.history, { log: changesOf(two) });
    expect(o.logged.map((c) => c.at)).toEqual([o.entries.length, o.entries.length]);   // both after the latest record
    const html = overTheYearsHtml(o, { names: STRATEGY_NAMES });
    expect(unreadable(html)).toEqual([]);
    expect(html).toContain('data-oty-logged-list="1"');
    expect(textOf(html)).toContain('The changes made since the plan was locked, newest first:');
    expect(textOf(html)).toContain('13 December 2026: the way of drawing changed from Full index-linked gilt ladder to Pots & Valves.');
    expect((html.match(/>way changed</g) || []).length).toBe(2);
    // a plan with no log: as before
    const plain = overTheYearsOf(pat.decisionTool.history);
    expect(plain.logged).toEqual([]);
    expect(overTheYearsHtml(plain, { names: STRATEGY_NAMES })).toBe(overTheYearsHtml(overTheYearsOf(pat.decisionTool.history, { log: [] }), { names: STRATEGY_NAMES }));
  });
  it('a record under the new way and the logged change are marked once', () => {
    const hist = [...patAfter.decisionTool.history, { ...patAfter.decisionTool.history[patAfter.decisionTool.history.length - 1], date: '2026-12', strategyId: 'pots-and-valves' }];
    const o = overTheYearsOf(hist, { log: changesOf(patAfter) });
    expect(o.changes).toEqual([]);
    expect(o.logged).toHaveLength(1);
    expect(o.logged[0].at).toBe(o.entries.length - 1);
  });
});

describe('the figure on the day of the change, beside the lock\'s', () => {
  it('the lock\'s figure is carried into the document written again; the change\'s comes from the step', () => {
    expect(lockCompareOf(patAfter)).toEqual(lockCompareOf(pat));
    expect(lockCompareOf(pat).one).toBe(true);
    expect(changeCompareOf(patAfter)).toEqual({ chance: 91.2, on: '2026-12-13', one: false });
    expect(changeCompareOf(pat)).toBeNull();
  });
  it('the table names each row by its date, oldest first, each said as its own test said it', () => {
    const rv = { lasts: { chance: 90, futures: 1000 }, compare: { lock: lockCompareOf(patAfter), change: changeCompareOf(patAfter), record: { chance: 89, month: '2026-11' } } };
    const html = directionTableOf(rv);
    const rows = [...html.matchAll(/<tr[^>]*><td>([^<]*)<\/td><td>([^<]*)<\/td><\/tr>/g)].map((m) => [m[1], m[2]]);
    expect(rows[0][0]).toMatch(/^When the plan was locked \(/);
    expect(rows[0][1]).toBe('Paid in full');
    expect(rows[1][0]).toBe('At your record for November 2026');
    expect(rows[2][0]).toBe('On the day of the latest change to the way of drawing or your mix (13 December 2026), with the change');
    expect(rows[2][1]).toMatch(/^91(\.2)?%$/);
  });
  it('the Review says the way it draws by since the change, and the way it was locked with', () => {
    const ctx = contextFor(patAfter, { now: NOW, plans: [patAfter] });
    const base = reviewBaseOf(patAfter, ctx, { settings: lastsInputOf(patAfter, ctx).settings });
    expect(base.changed.plan).toEqual(expect.arrayContaining([{ id: 'strategy', was: 'full-il-gilt', now: 'pots-and-valves', on: '2026-12-13' }]));
    const base0 = reviewBaseOf(pat, contextFor(pat, { now: NOW, plans: [pat] }), {});
    expect((base0.changed.plan || []).filter((c) => c.id === 'strategy' || c.id === 'mix')).toEqual([]);
  });
});

describe('the step on the page (installWayChange)', () => {
  let win, deps, saved;
  const run = vi.fn(async () => ({ p: {}, r: {} }));
  beforeEach(() => {
    document.body.innerHTML = '';
    saved = [];
    win = {};
    const planStored = JSON.parse(JSON.stringify(pat));
    deps = {
      getActiveScenarioAsStored: async () => planStored,
      getActiveScenarioAsync: async () => planStored,
      listScenariosAsync: async () => [planStored],
      saveActiveWayChange: vi.fn(async (patch) => { saved.push(patch); }),
      readLock: async () => ({ id: planStored.id, now: NOW, at: NOW, entries: [], plan: planStored }),
      documentRun: vi.fn(async () => ({ p: { years: [] }, r: { affordable: true, ruin: { mc: 0 } } })),
      repaint: vi.fn(async () => {}),
      todayOf: () => NOW,
      runInWorker: async () => { throw new Error('no worker here'); },
      strategyPlanFor: () => ({}),
      stressTestStrategy: () => ({}),
      names: STRATEGY_NAMES,
      showToast: vi.fn()
    };
    installWayChange(win, document, deps);
  });

  it('a plan that is not locked: nothing opens, the caller goes on as before', async () => {
    deps.getActiveScenarioAsStored = async () => load('02-pnv-draft');
    installWayChange(win, document, deps);
    expect(await win.openWayChange({ to: { strategyId: 'buckets-in-order' } })).toBe(false);
    expect(document.getElementById('wayChangeStep')).toBeNull();
  });

  it('a closed plan: the step says it is kept as it was, and nothing is written', async () => {
    deps.getActiveScenarioAsStored = async () => load('18-moved-to-new-plan');
    installWayChange(win, document, deps);
    expect(await win.openWayChange({ to: { strategyId: 'buckets-in-order' } })).toBe(true);
    expect(document.getElementById('wayChangeBox').textContent).toContain(WAY_CHANGE_WORDS.closed);
    expect(deps.saveActiveWayChange).not.toHaveBeenCalled();
  });

  it('"Change it": one write with the log entry, the settings, the strategy block and the plan document; then every tab drawn again', async () => {
    expect(await win.openWayChange({ to: { strategyId: 'pots-and-valves' } })).toBe(true);
    const box = document.getElementById('wayChangeBox');
    expect(box.textContent).toContain('The way of drawing becomes Pots & Valves');
    await win.wayChangeGo();
    expect(saved).toHaveLength(1);
    const w = saved[0];
    expect(Object.keys(w).sort()).toEqual(['planDocument', 'planDocumentArchive', 'strategy', LOG_ROOT, 'stressTool.settings'].sort());
    expect(w[LOG_ROOT]).toHaveLength(1);
    expect(w[LOG_ROOT][0].was).toEqual(wayOf(pat.stressTool.settings));
    expect(w['stressTool.settings'].strategyId).toBe('pots-and-valves');
    expect(w.planDocument.lockedAt).toBe(pat.planDocument.lockedAt);
    expect(w.planDocument.atLock).toEqual(atLockOf(pat.planDocument));
    expect(w.planDocumentArchive[w.planDocumentArchive.length - 1].createdAt).toBe(pat.planDocument.createdAt);
    expect(deps.repaint).toHaveBeenCalledWith('lock');
    expect(win._wayChangeState().phase).toBe('done');
    expect(box.textContent).toContain('Saved. From');
  });

  it('a way that cannot be paid for from the pots: refused in words, nothing written', async () => {
    deps.documentRun = async () => ({ p: {}, r: { affordable: false } });
    installWayChange(win, document, deps);
    await win.openWayChange({ to: { strategyId: 'gilt-rotation' } });
    await win.wayChangeGo();
    expect(saved).toHaveLength(0);
    expect(document.getElementById('wayChangeBox').textContent).toContain(WAY_CHANGE_WORDS.unaffordable);
  });

  it('refused by the plan as stored (another window changed it): said in words, the page drawn again from the store', async () => {
    deps.saveActiveWayChange = vi.fn(async () => { throw new PlanLockedError([LOG_ROOT], { fromStore: true }); });
    installWayChange(win, document, deps);
    await win.openWayChange({ to: { strategyId: 'pots-and-valves' } });
    await win.wayChangeGo();
    expect(document.getElementById('wayChangeBox').textContent).toContain(WAY_CHANGE_WORDS.stale);
    expect(deps.repaint).toHaveBeenCalled();
  });

  it('"Leave it": nothing written, the step gone', async () => {
    await win.openWayChange({ to: { strategyId: 'pots-and-valves' } });
    win.wayChangeLeave();
    expect(document.getElementById('wayChangeStep')).toBeNull();
    expect(saved).toHaveLength(0);
  });

  it('the mix chooser: the plan as it is changes nothing; a level chosen is the change', async () => {
    await win.openMixChange();
    const box = document.getElementById('wayChangeBox');
    expect(box.textContent).toContain(WAY_CHANGE_WORDS.nothing);
    expect(unreadable(box.innerHTML)).toEqual([]);
    box.querySelector('input[name="wcLevel"][value="adventurous"]').checked = true;
    win.wayChangeMixPick();
    await new Promise((r) => setTimeout(r, 0));
    expect(win._wayChangeState().nothing).toBe(false);
    expect(document.getElementById('wayChangeBox').textContent).toContain('Your mix becomes Adventurous');
  });
});

describe('the Settings banner of a locked plan', () => {
  it('"Change your mix…" calls a handler the grammar reads', () => {
    const src = readFileSync('src/ui/planCloseUi.js', 'utf8');
    const m = /data-on-click="(openMixChange\(\))"/.exec(src);
    expect(m).not.toBeNull();
    expect(() => parse(m[1])).not.toThrow();
  });
});

describe('the document written with a change reads back as the figure it was written with', () => {
  // corpus 03: a ladder locked in July in its year 0, its document placing the pots in that month; changed in December
  const g = load('03-gilt-ladder-locked');
  const w = wayChangePatch(g, { to: { strategyId: 'pots-and-valves' }, at: AT });
  const after = applyPatch(g, w.patch);
  const today = '2026-12-13';
  const run = runForDocument(after, { today });
  const dp = documentPatch(after, { now: NOW, run, entries: [] });
  const built = { ...dp.patch.planDocument, changedAt: AT, atLock: atLockOf(g.planDocument) };
  const kept = documentKeepingPosition(built, after);

  it('a document built today says today\'s month; the one written keeps the month the run read', () => {
    expect(g.planDocument.pots.asOfPlanYear).toBe(0);
    expect(built.timing.monthsIntoYear).not.toBe(g.planDocument.timing.monthsIntoYear);
    expect(kept.timing.monthsIntoYear).toBe(g.planDocument.timing.monthsIntoYear);
    expect(documentKeepingPosition(kept, after)).toBe(kept);
  });

  it('the plan as written runs to the same figure, so no earlier-test line shows on the day', () => {
    const written = applyPatch(after, { ...w.patch, ...dp.patch, planDocument: kept });
    const again = runForDocument(written, { today });
    expect(again.r.ruin).toEqual(run.r.ruin);
    expect(again.r.terminal).toEqual(run.r.terminal);
    expect(earlierTestNote(run.r, again.r, { changedOn: '13 December 2026' })).toBe('');
  });
});

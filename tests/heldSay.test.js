/**
 * 7.32.0: what you hold today, said on a locked plan. The rules beside the store's (tests/heldSayStore.test.js):
 *   1. the Review's block "What you hold and what your plan holds" and its test read the statement, with its date; once a later
 *      month is recorded they read the record; the block's one link to the card
 *   2. carried or dropped: a copy, a download, an opened file, the upgrade and close-and-carry-on treat it exactly as they treat
 *      the same statement on a plan that is not locked
 *   3. the card's words (src/ui/heldSayView.js) and its page (src/ui/heldSayUi.js): shown on a locked plan that is not closed,
 *      what it reads and from where, the boxes, a refusal beside them, the one write; every data-on-* parsed
 *   4. reading saves nothing; neither the engine version nor the saved-plan version moves
 * Kim is made up (tests/helpers/kimLock.js); every figure is invented.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { at } from './helpers/joOneAnswer.js';
import { kimBeforeLock, lockKim, kimMonth, KIM_LOCK } from './helpers/kimLock.js';
import { reviewPage } from './helpers/joHeld.js';
import { handlersOf } from './helpers/handlers.js';
import { statedHeldPatch, heldTodayOf } from '../src/services/HeldToday.js';
import { unlockPatch, applyPatch } from '../src/answers/plan/lock.js';
import { copyOf } from '../src/services/PlanCopy.js';
import { planExportJson } from '../src/services/PlanExport.js';
import { successorOf } from '../src/services/PlanClose.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { upToDateWhole } from '../src/storage/upToDate.js';
import { HELD_SAY_LINK } from '../src/ui/reviewView.js';
import { HELD_SAY_WORDS, heldSayCardHtml, heldReadingLine } from '../src/ui/heldSayView.js';
import { installHeldSay } from '../src/ui/heldSayUi.js';
import { effectiveStressSettings, whereAmIFor } from '../src/services/PlanReading.js';
import { whereAmIHtml } from '../src/ui/components/PlanDocumentView.js';
import { SCHEMA_VERSION } from '../src/storage/schema.js';
import { ENGINE_VERSION } from '../src/strategies/version.js';

const SAID = new Date(2026, 11, 15, 10, 0, 0);
const TYPED = { shares: '300000', bonds: '200000', cash: '40000', other: '', isa: '15000', taxable: '' };
const KIM = lockKim(kimBeforeLock()).plan;
/** Kim, locked, what she holds said on 15 December (a mix unlike her plan's). */
const said = (plan = KIM) => {
  const P = at(SAID, () => statedHeldPatch(plan, TYPED, { now: SAID, settings: effectiveStressSettings(plan, { now: SAID }) }));
  if (!P.ok) throw new Error(JSON.stringify(P));
  return { plan: { ...plan, ...P.patch }, held: P.patch.heldNow };
};

describe('1. the Review reads the statement, then a later record', () => {
  it('the block and its test read what she said, with its day; the one link to the card', async () => {
    const { plan } = said();
    expect(at(SAID, () => heldTodayOf(plan, { now: SAID }))).toMatchObject({ from: 'typed', asOf: '2026-12-15' });
    const R = await reviewPage(plan, { now: SAID, mcRuns: 40, stride: 36 });
    expect(R.rv.heldVsPlan.differs).toBe(true);
    expect(R.rv.heldVsPlan.held.amounts).toMatchObject({ shares: 300000, bonds: 200000, cash: 40000 });
    expect(R.text).toContain('What you hold differs from what your plan holds today (what you hold is from what you said you hold on 15 December 2026).');
    expect(R.text).toContain(HELD_SAY_LINK);
    expect(handlersOf(R.html).has('openHeldCard')).toBe(true);
    const job = R.jobs.find((j) => j.held);
    expect(job, 'the test on what is held ran').toBeTruthy();
  }, 120_000);
  it('a month recorded after it (January) is newer: the block reads the record', async () => {
    const { plan } = said();
    const dec = kimMonth(plan, { total: 538000, cash: 20000, isa: 15000 }, { now: new Date(2026, 11, 20, 12), month: '2026-12' }).plan;
    const jan = kimMonth(dec, { total: 536000, cash: 18000, isa: 15000 }, { now: new Date(2027, 0, 20, 12), month: '2027-01' }).plan;
    const now = new Date(2027, 0, 21, 12);
    expect(at(now, () => heldTodayOf(jan, { now }))).toMatchObject({ from: 'record', asOf: '2027-01' });
    const R = await reviewPage(jan, { now, mcRuns: 40, stride: 36 });
    expect(R.text).not.toContain('what you said you hold on 15 December 2026');
  }, 120_000);
});

describe('a lock priced on a statement keeps the statement\'s classes', () => {
  it('what she said by kind before the lock reads by kind after it: the lock\'s own figure is the statement\'s, to the pound and of the same day', () => {
    const before = kimBeforeLock();
    const after = lockKim(before).plan;
    const B = heldTodayOf(before, { settings: effectiveStressSettings(before) }), A = heldTodayOf(after, { settings: effectiveStressSettings(after) });
    expect(B.pension.byClass).toEqual({ shares: 0, bonds: 518000, cash: 22000, other: 0 });
    expect(A.pension).toMatchObject({ value: B.pension.value, from: 'typed', asOf: B.pension.asOf });
    expect(A.pension.byClass).toEqual(B.pension.byClass);
    // a lock priced on another figure than the statement's (or another day's) is not the statement: no classes are lent to it
    const moved = JSON.parse(JSON.stringify(after)); moved.planDocument.pots.sipp = moved.planDocument.pots.sipp - 5000;
    expect(heldTodayOf(moved, { settings: effectiveStressSettings(moved) }).pension.byClass).toBe(undefined);
    const otherDay = JSON.parse(JSON.stringify(after)); otherDay.heldNow.asOf = '2026-12-01';
    expect(heldTodayOf(otherDay, { settings: effectiveStressSettings(otherDay) }).pension.byClass).toBe(undefined);
  });
});

describe('the plan document\'s strip says a statement is what she said, never "your record"', () => {
  it('"From what you said you hold on 14 December 2026" after the lock priced on it; a month recorded later reads as a record', () => {
    const after = lockKim(kimBeforeLock()).plan;
    const strip = (plan, now) => at(now, () => whereAmIHtml(whereAmIFor(plan, { now })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
    const said = strip(after, KIM_LOCK);
    expect(said).toContain('From what you said you hold on 14 December 2026.');
    expect(said).not.toContain('From your record');
    const M = kimMonth(after, { total: 538000, cash: 20000, isa: 0 }, { now: new Date(2027, 0, 20, 12), month: '2027-01' });
    const later = strip(M.plan, new Date(2027, 0, 20, 12));
    expect(later).toContain('From your record, ');
    expect(later).not.toContain('what you said you hold');
  });
  it('the Review\'s "Where you are now" says the same: what she holds, from what she said, with its day', async () => {
    const after = lockKim(kimBeforeLock()).plan;
    const R = await reviewPage(after, { now: KIM_LOCK, mcRuns: 40, stride: 48 });
    expect(R.text).toContain('Your figures are what you hold, from what you said you hold on 14 December 2026: £540,000 in all.');
    expect(R.text).not.toContain('Your figures are from your record for December 2026');
    const M = kimMonth(after, { total: 538000, cash: 20000, isa: 0 }, { now: new Date(2027, 0, 20, 12), month: '2027-01' });
    const later = await reviewPage(M.plan, { now: new Date(2027, 0, 20, 12), mcRuns: 40, stride: 48 });
    expect(later.text).toContain('Your figures are from your record for January 2027: £538,000 in all.');
  }, 300_000);
});

describe('2. carried or dropped exactly as on a plan that is not locked', () => {
  const DAY = new Date(2026, 11, 16, 12);
  const unlocked = (plan) => at(DAY, () => applyPatch(plan, unlockPatch(plan, { now: DAY }).patch));
  it('a copy, a download, an opened file and the upgrade carry it as it is', () => {
    const { plan, held } = said();
    const open = unlocked(plan);
    expect(open.heldNow).toEqual(held);
    for (const p of [plan, open]) {
      expect(copyOf(p, 'Kim — a copy', { now: DAY }).heldNow).toEqual(held);
      expect(copyOf(p, 'Kim (opened)', { carryHistory: true, now: DAY }).heldNow).toEqual(held);
      expect(JSON.parse(planExportJson(p)).heldNow).toEqual(held);
      expect(upgradeScenario(p, { now: DAY }).scenario.heldNow).toEqual(held);
    }
    // the upgrade from an older stored shape: the same on a locked plan as on one not locked
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'stored', 'v0', 'locked-with-months.json'), 'utf8'));
    const rawOpen = { ...raw, decisionTool: { ...raw.decisionTool, settings: { ...raw.decisionTool.settings, locked: false } } };
    // (a shape before the statements were stored is given its statement by the upgrade's own step, on both alike)
    expect(upgradeScenario({ ...raw, heldNow: held }, { now: DAY }).scenario.heldNow).toEqual(upgradeScenario({ ...rawOpen, heldNow: held }, { now: DAY }).scenario.heldNow);
    expect(upToDateWhole({ ...raw, heldNow: held }, { now: DAY }).whole.heldNow).toEqual(upToDateWhole({ ...rawOpen, heldNow: held }, { now: DAY }).whole.heldNow);
  });
  it('close and carry on: the new plan holds what was given at the move, on a locked plan as on one not locked', () => {
    const { plan } = said();
    const raw = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'stored', 'v0', 'locked-with-months.json'), 'utf8'));
    const running = { id: raw.id, ...upToDateWhole(raw, { now: DAY }).whole };
    const P = at(DAY, () => statedHeldPatch(running, TYPED, { now: DAY, settings: effectiveStressSettings(running, { now: DAY }) }));
    expect(P.ok).toBe(true);
    const lockedSaid = { ...running, ...P.patch };
    const plainSaid = { ...running, decisionTool: { ...running.decisionTool, settings: { ...running.decisionTool.settings, locked: false } }, heldNow: P.patch.heldNow };
    const a = successorOf(lockedSaid, { month: '2026-11', name: 'Next', now: DAY });
    const b = successorOf(plainSaid, { month: '2026-11', name: 'Next', now: DAY });
    expect(a.heldNow).toEqual(b.heldNow);
    expect(a.heldNow).toMatchObject({ from: 'typed', asOf: '2026-12-16' });
    expect('lastRecord' in a.heldNow).toBe(false);   // the move's own figures, never the old plan's statement
    void plan;
  });
});

describe('3. the card', () => {
  const page = (plan, saves = []) => {
    const dom = new JSDOM('<div id="ssHeldCard" style="display:none"></div>');
    const win = dom.window, doc = win.document;
    let cur = plan;
    installHeldSay(win, doc, {
      getActiveScenarioAsStored: async () => cur,
      saveActiveHeldStated: async (typed) => { const P = statedHeldPatch(cur, typed, { now: SAID, settings: effectiveStressSettings(cur, { now: SAID }) }); if (!P.ok) return P; saves.push(typed); cur = { ...cur, ...P.patch }; return { ok: true, heldNow: P.patch.heldNow }; },
      settingsOf: (p) => effectiveStressSettings(p, { now: SAID }), repaint: async () => {}, goToSettings: () => {}, goToMoving: () => {}, todayOf: () => SAID
    });
    return { win, doc, card: doc.getElementById('ssHeldCard'), saves, cur: () => cur };
  };
  it('shown on a locked plan that is not closed; hidden on one not locked', async () => {
    const P = page(KIM);
    await at(SAID, () => P.win.paintHeldCard());
    expect(P.card.style.display).not.toBe('none');
    expect(P.card.textContent).toContain(HELD_SAY_WORDS.title);
    const open = page(at(SAID, () => applyPatch(KIM, unlockPatch(KIM, { now: SAID }).patch)));
    await at(SAID, () => open.win.paintHeldCard());
    expect(open.card.style.display).toBe('none');
  });
  it('the boxes, a refusal beside them, the one write; every data-on-* parsed', async () => {
    const P = page(KIM);
    await at(SAID, () => P.win.paintHeldCard());
    await at(SAID, () => P.win.heldSayOpen());
    for (const k of ['cash', 'bonds', 'shares', 'other', 'isa', 'taxable']) expect(P.doc.getElementById('hsBox_' + k), k).toBeTruthy();
    const names = handlersOf(P.card.innerHTML);
    for (const n of names) expect(typeof P.win[n], n).toBe('function');
    P.doc.getElementById('hsBox_cash').value = '-5';
    await at(SAID, () => P.win.heldSaySave());
    expect(P.saves).toHaveLength(0);
    expect(P.card.textContent).toContain(HELD_SAY_WORDS.problems.notNumber);
    for (const [k, v] of Object.entries(TYPED)) P.doc.getElementById('hsBox_' + k).value = v;
    await at(SAID, () => P.win.heldSaySave());
    expect(P.saves).toHaveLength(1);
    expect(P.cur().heldNow).toMatchObject({ from: 'typed', asOf: '2026-12-15', pension: { shares: 300000, bonds: 200000, cash: 40000, other: 0 } });
    expect(P.card.textContent).toContain('Kept: what you hold on 15 December 2026.');
  });
  it('on a plan just locked on what was said: the kinds of the statement it was priced on', async () => {
    const P = page(KIM);
    await at(SAID, () => P.win.paintHeldCard());
    expect(P.card.textContent).toContain('Your pension holds £540,000: cash £22,000, gilts and bonds £518,000, shares £0, other £0.');
    expect(P.card.textContent).toContain('From what you said you hold on 14 December 2026.');
  });
  it('what it reads, and from where', () => {
    const { plan } = said();
    const H = at(SAID, () => heldTodayOf(plan, { now: SAID }));
    expect(heldReadingLine(H)).toBe('Your pension holds £540,000: cash £40,000, gilts and bonds £200,000, shares £300,000, other £0. ISAs and savings £15,000. From what you said you hold on 15 December 2026.');
    expect(heldReadingLine(null)).toBe(HELD_SAY_WORDS.none);
    expect(heldSayCardHtml).toBeTypeOf('function');
  });
});

describe('4. nothing else moves', () => {
  it('reading saves nothing; the versions stay', async () => {
    const { plan } = said();
    const before = JSON.stringify(plan);
    await reviewPage(plan, { now: SAID, mcRuns: 20, stride: 36 });
    at(KIM_LOCK, () => heldTodayOf(plan, { now: KIM_LOCK }));
    expect(JSON.stringify(plan)).toBe(before);
    expect(SCHEMA_VERSION).toBe(4);
    expect(ENGINE_VERSION).toBe('6.44.0');   // 6.43.0 came with 7.34.0 (src/strategies/version.js), not with this change
  }, 120_000);
});

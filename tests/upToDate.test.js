/**
 * "Bring your plans up to date" (7.25.0): the reading and the one guarded write (src/storage/upToDate.js), the full view's
 * page and its three controls (src/ui/upToDatePage.js, parsed as the page parses its data-on-* handlers), and the simple
 * view's side — the reducer, the screen drawn in place of any address, the plan write's transaction, and no write of a plan
 * that still asks. Made-up plans only (tests/fixtures/stored).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { h, render } from 'preact';

import { upToDateOf, upToDateWhole, upToDateRefusal, upToDateFile, upToDateFileName, upToDateResultOf, upToDateCount, needsUpToDate } from '../src/storage/upToDate.js';
import { UP_TO_DATE, whyOf } from '../src/v7/copy/upToDate.js';
import { upToDateHtml, installUpToDate } from '../src/ui/upToDatePage.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { SCHEMA_VERSION } from '../src/storage/schema.js';
import { handlersOf } from './helpers/handlers.js';
import { createStore } from '../src/v7/effects/store.js';
import { initialState } from '../src/v7/state/initial.js';
import { reduce } from '../src/v7/state/reduce.js';
import { A } from '../src/v7/state/actions.js';
import { parse } from '../src/v7/router/routes.js';
import { upgradedList, upToDateFor } from '../src/v7/effects/planSource.js';
import { startPlanWrite } from '../src/v7/effects/planWrite.js';
import { upToDateView } from '../src/v7/state/select.js';
import { App } from '../src/v7/App.jsx';

const STORED = join(process.cwd(), 'tests', 'fixtures', 'stored');
const at = (v, kind) => JSON.parse(readFileSync(join(STORED, 'v' + v, kind + '.json'), 'utf8'));
const DAY = new Date(2026, 11, 15, 12);
const TODAY = '2026-12-15';
const copy = (v) => JSON.parse(JSON.stringify(v));
const tick = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

describe('the reading and the guarded write (storage/upToDate.js)', () => {
  const OPEN = at(3, 'open-pots-and-valves'), LOCKED = at(0, 'locked-with-months'), DONE = at(4, 'saved-list');
  it('names each plan below a step that asks, with what will be written in the person\'s terms; a plan up to date is not named; nothing asks when none does', () => {
    const r = upToDateOf([OPEN, LOCKED, DONE], { now: DAY });
    expect(r.ask).toBe(true);
    expect(r.plans.map((p) => p.id)).toEqual([OPEN.id, LOCKED.id]);
    expect(r.plans.find((p) => p.id === LOCKED.id).lines).toContain('Fund and platform charges: none, as this plan has been tested since it was locked');
    expect(r.says.length).toBe(1);
    expect(upToDateOf([DONE], { now: DAY })).toEqual({ ask: false, plans: [], says: [] });
    expect(needsUpToDate(OPEN)).toBe(true);
    expect(needsUpToDate(DONE)).toBe(false);
    expect(needsUpToDate({ ...DONE, schemaVersion: SCHEMA_VERSION + 1 })).toBe(false);
  });
  it('the whole document: the plan as the chain makes it on that day, its stamp as stored, no id; a plan up to date is skipped', () => {
    const w = upToDateWhole(LOCKED, { now: DAY });
    expect(w.ok && !w.skip).toBe(true);
    expect('id' in w.whole).toBe(false);
    expect(w.whole.lastModified).toBe(LOCKED.lastModified);
    expect(w.whole.schemaVersion).toBe(SCHEMA_VERSION);
    const { id, ...expected } = upgradeScenario(LOCKED, { now: DAY }).scenario;
    expect(w.whole).toEqual(expected);
    expect(upToDateWhole(DONE, { now: DAY })).toMatchObject({ ok: true, skip: true });
  });
  it('the guard accepts exactly that, and refuses anything riding on it: a changed setting, a changed record, an extra key, a moment moved, a plan already up to date', () => {
    const w = upToDateWhole(LOCKED, { now: DAY }).whole;
    expect(upToDateRefusal(LOCKED, w)).toBeNull();
    const bad = [
      (x) => { x.stressTool.settings.chargesPct = 0.5; },
      (x) => { x.decisionTool.history[0].pot = 1; },
      (x) => { x.somethingElse = 1; },
      (x) => { x.stated.at = new Date(2027, 0, 1, 12).toISOString(); },
      (x) => { x.lastModified = '2030-01-01T00:00:00.000Z'; },
      (x) => { x.schemaVersion = 3; }
    ];
    for (const f of bad) { const x = copy(w); f(x); expect(upToDateRefusal(LOCKED, x), f.toString()).toBeTruthy(); }
    expect(upToDateRefusal(DONE, copy(DONE))).toBeTruthy();
  });
  it('the file: the plans exactly as stored, in "Download everything"\'s shape; the name dated by the local day', () => {
    const text = upToDateFile([OPEN, LOCKED], { version: '7.25.0', now: DAY });
    const f = JSON.parse(text);
    expect(f).toMatchObject({ app: 'PensionTools', version: '7.25.0', profile: null });
    expect(f.plans).toEqual([OPEN, LOCKED]);
    expect(upToDateFileName(DAY)).toBe('pensiontools-plans-as-saved-2026-12-15.json');
  });
  it('after the press: written and skipped count as done; a plan that could not be read or was refused is left and said; one not saved just now is offered again', () => {
    const plans = [{ id: 'a', name: 'A', problem: null }, { id: 'b', name: 'B', problem: null }, { id: 'c', name: 'C', problem: 'read' }];
    expect(upToDateResultOf({ a: 'written', b: 'skipped' }, plans)).toEqual({ done: true, failed: [{ id: 'c', name: 'C', problem: 'read', again: false }] });
    expect(upToDateResultOf({ a: 'written', b: 'write' }, plans.slice(0, 2))).toEqual({ done: false, failed: [{ id: 'b', name: 'B', problem: 'write', again: true }] });
    expect(upToDateCount({ a: 'written', b: 'skipped', c: 'read' })).toBe(2);
    for (const p of ['read', 'write', 'refused']) expect(whyOf(p).length).toBeGreaterThan(40);
  });
  it('every fixture below the asking step is brought up to date and passes the guard; every one at it is skipped', () => {
    for (const v of [0, 1, 2, 3, 4]) for (const f of readdirSync(join(STORED, 'v' + v))) {
      const raw = JSON.parse(readFileSync(join(STORED, 'v' + v, f), 'utf8'));
      const w = upToDateWhole(raw, { now: DAY });
      if (v < 4) { expect(w.ok && !w.skip, v + '/' + f).toBe(true); expect(upToDateRefusal(raw, w.whole), v + '/' + f).toBeNull(); } else expect(w.skip, f).toBe(true);
    }
  });
});

describe('the words: tell, never instruct; nothing about how plans are stored; no "tab"', () => {
  it('every line of the page', () => {
    const lines = Object.values(UP_TO_DATE).map((v) => (typeof v === 'function' ? v(2, 'x') : v)).concat([UP_TO_DATE.lead(1), UP_TO_DATE.done(1)]);
    for (const l of lines) for (const w of [/\btab\b/i, /migrat/i, /schema/i, /version/i, /run-up/i, /bridge/i, /you should/i, /you must/i, /please/i]) expect(w.test(l), l).toBe(false);
  });
});

describe('the full view\'s page (src/ui/upToDatePage.js)', () => {
  const OPEN = at(3, 'open-pots-and-valves'), LOCKED = at(0, 'locked-with-months');
  const reading = () => ({ ...upToDateOf([OPEN, LOCKED], { now: DAY }), raws: [OPEN, LOCKED] });
  it('draws the plans, the lines, the two controls; every control names a handler the page installs, and only those', () => {
    const html = upToDateHtml(reading());
    expect(html).toContain(UP_TO_DATE.press);
    expect(html).toContain(UP_TO_DATE.download);
    expect(html).toContain(UP_TO_DATE.noMove);
    expect([...handlersOf(html)].sort()).toEqual(['bringMyPlansUpToDate', 'downloadPlansAsSaved']);
    const done = upToDateHtml(reading(), { result: { done: true, failed: [] }, count: 2 });
    expect(done).toContain(UP_TO_DATE.done(2));
    expect([...handlersOf(done)]).toEqual(['carryOnAfterUpToDate']);
    const again = upToDateHtml(reading(), { result: { done: false, failed: [{ id: 'x', name: 'Jo', problem: 'write', again: true }] }, count: 1 });
    expect(again).toContain(UP_TO_DATE.whyWrite);
    expect([...handlersOf(again)]).toEqual(['bringMyPlansUpToDate']);
  });
  it('the three handlers are this page\'s alone: no other file defines them on the window', () => {
    const files = ['index.html', ...readdirSync('src/ui').map((f) => 'src/ui/' + f), ...readdirSync('src/ui/components').map((f) => 'src/ui/components/' + f)].filter((f) => /\.(html|js)$/.test(f));
    for (const name of ['downloadPlansAsSaved', 'bringMyPlansUpToDate', 'carryOnAfterUpToDate']) {
      const where = files.filter((f) => new RegExp('window\\.' + name + '\\s*=|win\\.' + name + '\\s*=').test(readFileSync(f, 'utf8')));
      expect(where, name).toEqual(['src/ui/upToDatePage.js']);
    }
  });
  it('the gate shows the page and hides the planner; download saves one file; the press writes each plan, says it is done, and Carry on opens the planner', async () => {
    const dom = new JSDOM('<body><div id="mainApp"></div><div id="upToDatePage" class="hidden"></div></body>');
    const win = dom.window, doc = win.document;
    const saved = [], pressed = [], opened = [];
    let stored = [OPEN, LOCKED];
    const deps = {
      now: () => DAY, version: '7.25.0',
      plansToBringUpToDate: async () => { const r = upToDateOf(stored, { now: DAY }); return { ...r, raws: stored.filter((x) => r.plans.some((p) => p.id === x.id)) }; },
      bringPlansUpToDate: async (ids) => { pressed.push(ids); stored = stored.map((x) => (ids.includes(x.id) ? { id: x.id, ...upToDateWhole(x, { now: DAY }).whole } : x)); return Object.fromEntries(ids.map((id) => [id, 'written'])); },
      saveFile: (w, name, text) => { saved.push({ name, text }); return true; },
      carryOn: (u) => opened.push(u)
    };
    const g = installUpToDate(win, doc, deps);
    expect(await g.gate({ uid: 'u1', isGuest: true })).toBe(false);   // a guest is never asked
    expect(await g.gate({ uid: 'u1' })).toBe(true);
    expect(doc.getElementById('mainApp').classList.contains('hidden')).toBe(true);
    expect(doc.getElementById('upToDatePage').textContent).toContain(UP_TO_DATE.title);
    win.downloadPlansAsSaved();
    expect(saved.length).toBe(1);
    expect(JSON.parse(saved[0].text).plans).toEqual([OPEN, LOCKED]);
    expect(doc.getElementById('upToDatePage').textContent).toContain(UP_TO_DATE.downloaded(saved[0].name));
    await win.bringMyPlansUpToDate();
    expect(pressed).toEqual([[OPEN.id, LOCKED.id]]);
    expect(doc.getElementById('upToDatePage').textContent).toContain(UP_TO_DATE.done(2));
    win.carryOnAfterUpToDate();
    expect(opened).toEqual([{ uid: 'u1' }]);
    expect(doc.getElementById('upToDatePage').classList.contains('hidden')).toBe(true);
    // the same sign-in again: nothing asks
    expect(await g.gate({ uid: 'u1' })).toBe(false);
  });
});

describe('the simple view: the page in place of any address, no write of a plan that asks, the press through the one transaction', () => {
  const OPEN = at(3, 'open-pots-and-valves'), LOCKED = at(0, 'locked-with-months');
  function harness(raws, { failWrite = false } = {}) {
    const store = createStore(initialState({ today: TODAY, build: 'test' }), reduce);
    store.dispatch({ type: A.ROUTE_SET, route: parse('#/plan/' + OPEN.id + '/about') });
    store.dispatch({ type: A.SESSION_SET, session: { kind: 'in', email: 'a@b.c' } });
    const docs = new Map(raws.map((r) => [String(r.id), copy(r)]));
    const read = () => store.dispatch({ type: A.PLANS_SET, list: upgradedList([...docs.entries()].map(([id, d]) => ({ id, ...d })), DAY, { ask: true }), source: 'account', readAt: '10:00', upToDate: upToDateFor([...docs.entries()].map(([id, d]) => ({ id, ...d })), DAY) });
    read();
    const sets = [], updates = [];
    const fb = {
      doc: (db, ...path) => ({ path: path.join('/'), id: path[path.length - 1] }),
      updateDoc: (ref, data) => { updates.push({ path: ref.path, data }); return Promise.resolve(); },
      runTransaction: async (db, fn) => {
        const writes = [];
        const tx = { get: async (ref) => ({ exists: () => docs.has(ref.id), data: () => copy(docs.get(ref.id)) }), set: (ref, d) => { writes.push([ref.id, copy(d)]); } };
        const r = await fn(tx);
        if (failWrite && writes.length) throw new Error('offline');
        for (const [id, d] of writes) { sets.push(id); docs.set(id, d); }
        return r;
      }
    };
    const handles = () => ({ db: { name: 'db' }, user: { uid: 'u1', emailVerified: true }, reread: async () => read() });
    const saved = [];
    const win = { Blob: function (parts) { this.text = parts.join(''); }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, setTimeout: (f) => f(), clearTimeout() {}, document: { body: { appendChild() {} }, createElement: () => ({ click() { saved.push(1); }, remove() {} }) } };
    startPlanWrite(store, { win, now: () => new Date(TODAY + 'T10:00:00.000Z'), fb, handles });
    return { store, docs, sets, updates, saved };
  }
  const drawn = (store) => { const dom = new JSDOM('<body><div id="r"></div></body>'); const g = globalThis; const keep = { document: g.document, window: g.window }; g.window = dom.window; g.document = dom.window.document; try { render(h(App, { state: store.getState(), dispatch: store.dispatch }), dom.window.document.getElementById('r')); return dom.window.document.getElementById('r').textContent; } finally { g.window = keep.window; g.document = keep.document; } };

  it('the account read marks each plan that asks; the page is drawn whatever the address; a save of a plan that asks is refused, nothing written', async () => {
    const p = harness([OPEN, LOCKED]);
    const s = p.store.getState();
    expect(s.plans.list.every((e) => e.ask)).toBe(true);
    expect(upToDateView(s).plans.map((x) => x.id)).toEqual([OPEN.id, LOCKED.id]);
    for (const hash of ['#/plan/' + OPEN.id + '/about', '#/plans', '#/', '#/c/numbers', '#/account']) {
      p.store.dispatch({ type: A.ROUTE_SET, route: parse(hash) });
      expect(drawn(p.store), hash).toContain(UP_TO_DATE.press);
    }
    p.store.dispatch({ type: A.ROUTE_SET, route: parse('#/plan/' + OPEN.id + '/about') });
    p.store.dispatch({ type: A.PLAN_EDIT, planId: OPEN.id, path: 'stopAge', value: '63' });
    p.store.dispatch({ type: A.PLAN_SAVE, planId: OPEN.id });
    await tick();
    expect(p.updates).toEqual([]);
    expect(p.sets).toEqual([]);
  });
  it('a window\'s plans (nobody signed in) never ask', () => {
    expect(upgradedList([OPEN], DAY).every((e) => !e.ask)).toBe(true);
    const store = createStore(initialState({ today: TODAY, build: 'test' }), reduce);
    store.dispatch({ type: A.SESSION_SET, session: { kind: 'nobody', email: null } });
    store.dispatch({ type: A.PLANS_SET, list: upgradedList([OPEN], DAY), source: 'window', readAt: '10:00', upToDate: upToDateFor([OPEN], DAY) });
    expect(upToDateView(store.getState())).toBeNull();
  });
  it('download: one file; the press: one transaction per plan, each written whole as the chain makes it; done, then Carry on, and the page goes', async () => {
    const p = harness([OPEN, LOCKED]);
    p.store.dispatch({ type: A.UP_TO_DATE_DOWNLOAD });
    expect(p.saved.length).toBe(1);
    expect(p.store.getState().ui.upToDate.downloaded).toBe('pensiontools-plans-as-saved-2026-12-15.json');
    p.store.dispatch({ type: A.UP_TO_DATE_PRESS });
    p.store.dispatch({ type: A.UP_TO_DATE_PRESS });   // pressed twice: one run
    await tick(20);
    expect(p.sets.sort()).toEqual([OPEN.id, LOCKED.id].sort());
    for (const raw of [OPEN, LOCKED]) { const { id, ...want } = upgradeScenario(raw, { now: DAY }).scenario; expect(p.docs.get(raw.id), raw.id).toEqual({ ...want, lastModified: raw.lastModified }); }
    const s = p.store.getState();
    expect(s.ui.upToDate.result).toEqual({ done: true, failed: [] });
    expect(s.plans.upToDate).toBeNull();
    expect(drawn(p.store)).toContain(UP_TO_DATE.done(2));
    p.store.dispatch({ type: A.UP_TO_DATE_CARRY_ON });
    expect(upToDateView(p.store.getState())).toBeNull();
    expect(drawn(p.store)).not.toContain(UP_TO_DATE.press);
  });
  it('a lost connection: each plan untouched, the page offers the press again', async () => {
    const p = harness([OPEN], { failWrite: true });
    p.store.dispatch({ type: A.UP_TO_DATE_PRESS });
    await tick(20);
    expect(p.docs.get(OPEN.id)).toEqual(OPEN);
    const u = p.store.getState().ui.upToDate;
    expect(u.result).toEqual({ done: false, failed: [{ id: OPEN.id, name: expect.any(String), problem: 'write', again: true }] });
    expect(drawn(p.store)).toContain(UP_TO_DATE.whyWrite);
    expect(drawn(p.store)).toContain(UP_TO_DATE.press);
  });
});

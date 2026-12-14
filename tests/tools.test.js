/**
 * Tools (7.23.0): the planner's Tools tab and the same page in a dialog from the front page. Fictional plans only (the
 * committed test corpus, brought up to date in memory).
 *
 *  - the tab is last in the row, its panel a sibling of the others, open at every stage (no stage hides it), drawn by the
 *    repaint like every tab (repaintPlan.js drawTab), counted among the plan's tabs (planState) and on the phone's More sheet;
 *  - the page lists what it holds, one line each, and links each quick question to its own box;
 *  - every control the page draws speaks the page's handler grammar (src/ui/inlineHandlers.js), one handler per name.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { parse } from '../src/ui/inlineHandlers.js';
import { installTools, TOOLS_DIALOG_ID } from '../src/ui/toolsUi.js';
import { toolsPageHtml } from '../src/ui/toolsView.js';
import { QUICK } from '../src/ui/quickQuestions.js';
import { PLAN_TABS } from '../src/ui/planState.js';
import { MORE_TABS, moreSheetHtml } from '../src/ui/mobileMenu.js';
import { STAGES } from '../src/services/LifeStage.js';
import { corpus, entryOf } from './v7/plan/_plans.js';

const DAY = '2026-12-14';
const raw = corpus();
const planOf = (k) => entryOf(raw[k], DAY).plan;
const indexRaw = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

/** Every data-on-* the html draws, parsed by the page's own grammar; the names it calls. */
export function handlersOf(html) {
  const d = new JSDOM('<body>' + html + '</body>').window.document;
  const names = new Set();
  for (const el of d.querySelectorAll('*')) {
    for (const a of el.attributes) {
      if (!a.name.startsWith('data-on-')) continue;
      const prog = parse(a.value);
      for (const s of prog.stmts) if (s.type === 'call' && s.callee.type === 'ident') names.add(s.callee.name);
    }
  }
  return names;
}

describe('the Tools tab in the planner', () => {
  const doc = new JSDOM(indexRaw.replace(/<script[\s\S]*?<\/script>/g, '')).window.document;
  it('is the last tab in the row, with its own panel beside the others', () => {
    const tabs = [...doc.querySelectorAll('nav.tabs .tab[data-tab]')].map((t) => t.dataset.tab);
    expect(tabs[tabs.length - 1]).toBe('tools');
    expect(doc.querySelector('nav.tabs .tab[data-tab="tools"]').textContent.trim()).toBe('Tools');
    const panel = doc.getElementById('tools-content');
    expect(panel.classList.contains('tab-content')).toBe(true);
    expect(panel.parentElement).toBe(doc.getElementById('decision-content').parentElement);
    expect(panel.querySelector('#toolsPage')).not.toBeNull();
  });
  it('no stage hides it, the repaint draws it like every tab, and the phone reaches it from More', () => {
    for (const st of Object.values(STAGES)) expect(st.hidden || [], st.key).not.toContain('tools');
    expect(PLAN_TABS).toContain('tools');
    expect(readFileSync(resolve(process.cwd(), 'src/ui/repaintPlan.js'), 'utf8')).toMatch(/name === 'tools'\) await call\(win\.loadToolsUI\)/);
    expect(MORE_TABS).toContain('tools');
    expect(moreSheetHtml({ version: '7.23.0', householdVisible: false })).toContain("mobileGo('tools')");
  });
});

describe('the page', () => {
  let win, doc;
  beforeEach(() => {
    const dom = new JSDOM('<!doctype html><body><div id="toolsPage"></div></body>', { url: 'https://example.test/' });
    win = dom.window; doc = win.document;
  });
  it('lists what it holds, one line each, and each quick question opens its own box', async () => {
    const opened = [];
    win.openQuickQuestion = (id) => opened.push(id);
    installTools(win, doc, { runInWorker: async () => null, readPlan: async () => ({ plan: planOf('02-pnv-draft'), plans: [], today: DAY }) });
    await win.loadToolsUI();
    const root = doc.querySelector('#toolsPage [data-tools-root]');
    expect(root.dataset.where).toBe('tab');
    for (const q of QUICK) {
      const b = root.querySelector('[data-testid="tools-quick-' + q.id + '"]');
      expect(b.textContent).toBe(q.title);
      win.toolsQuick(b, q.id);
    }
    expect(opened).toEqual(QUICK.map((q) => q.id));
    expect(root.querySelector('[data-testid="tools-go-assumptions"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="tools-go-whatsNew"]')).not.toBeNull();
    for (const s of root.querySelectorAll('details.tools-section')) expect(s.querySelector('summary').textContent.split('\n').length).toBe(1);
  });
  it('opens in a dialog with no plan, which closes and leaves nothing behind', () => {
    installTools(win, doc, { runInWorker: async () => null, readPlan: async () => null });
    win.openToolsDialog();
    const ov = doc.getElementById(TOOLS_DIALOG_ID);
    expect(ov.getAttribute('role')).toBe('dialog');
    expect(ov.querySelector('[data-tools-root]').dataset.where).toBe('dialog');
    expect(ov.querySelector('[data-testid="tools-go-assumptions"]')).toBeNull();   // the planner's pages are not behind the front page
    win.closeToolsDialog();
    expect(doc.getElementById(TOOLS_DIALOG_ID)).toBeNull();
  });
  it('every control speaks the page grammar, and each name it calls is a handler the page installs, once', async () => {
    installTools(win, doc, { runInWorker: async () => null, readPlan: async () => null });
    const names = new Set([...handlersOf(toolsPageHtml({ where: 'tab' })), ...handlersOf(toolsPageHtml({ where: 'dialog', plan: false }))]);
    for (const n of names) expect(typeof win[n], n).toBe('function');
    for (const n of ['loadToolsUI', 'openToolsDialog', 'closeToolsDialog', 'toolsQuick', 'toolsGo']) {
      expect(indexRaw.includes('window.' + n + ' ='), n + ' already defined in index.html').toBe(false);
    }
  });
});

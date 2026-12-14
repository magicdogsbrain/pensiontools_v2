/**
 * Tools (7.23.0): the planner's Tools tab, and the same page in a dialog from the front page (no plan). Pure: HTML strings.
 * Every control speaks the page's handler grammar (src/ui/inlineHandlers.js) and finds its own page by
 * `closest('[data-tools-root]')`, so the tab and the dialog never share an id.
 *
 *   TOOLS_WORDS                       the page's words
 *   toolsPageHtml({ where, sections })   the page: what it holds, one line each, then the links to what the planner already has
 */
import { QUICK } from './quickQuestions.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const TOOLS_WORDS = Object.freeze({
  title: 'Tools',
  intro: 'Sums on figures you type, read beside your plan when one is open. Nothing here changes your plan, and nothing you type here is saved.',
  introNoPlan: 'Sums on figures you type. No account is needed and nothing is saved.',
  elsewhere: 'Already in the planner',
  quick: 'Quick questions, each in its own box:',
  assumptions: 'Assumptions & data: where every figure comes from',
  whatsNew: 'What’s new: every change, newest first'
});

/** One line of the list: a tool's section, closed until pressed (a <details>, so it needs no handler to open). */
export function sectionHtml({ id, title, line, body }) {
  return '<details class="tools-section" data-tool="' + esc(id) + '" style="border-top:1px solid var(--border);padding:8px 0;">'
    + '<summary style="cursor:pointer;"><strong>' + esc(title) + '</strong> <span class="hint">— ' + esc(line) + '</span></summary>'
    + '<div class="tools-body" style="margin-top:8px;">' + body + '</div></details>';
}

/** The links to what the planner already has: each quick question opens its own box; in the planner, the pages. */
export function elsewhereHtml({ where }) {
  const W = TOOLS_WORDS;
  const btn = (call, text, testid) => '<button type="button" class="secondary" style="padding:3px 10px;margin:2px 4px 2px 0;font-size:13px;" data-testid="' + testid + '" data-on-click="' + call + '">' + esc(text) + '</button>';
  let h = '<div class="tools-elsewhere" style="border-top:1px solid var(--border);padding:8px 0 0;"><div><strong>' + esc(W.elsewhere) + '</strong></div>'
    + '<p class="hint" style="margin:6px 0 2px;">' + esc(W.quick) + '</p><div>'
    + QUICK.map((q) => btn('toolsQuick(this, \'' + q.id + '\')', q.title, 'tools-quick-' + q.id)).join('') + '</div>';
  if (where === 'tab') h += '<div style="margin-top:6px;">' + btn('toolsGo(this, \'assumptions\')', W.assumptions, 'tools-go-assumptions') + btn('toolsGo(this, \'whatsNew\')', W.whatsNew, 'tools-go-whatsNew') + '</div>';
  return h + '</div>';
}

/** The page. `sections`: the tools' own sections (sectionHtml), in order. */
export function toolsPageHtml({ where = 'tab', sections = [], plan = true } = {}) {
  const W = TOOLS_WORDS;
  return '<div data-tools-root data-where="' + esc(where) + '">'
    + (where === 'tab' ? '<div class="card">' : '')
    + '<h2 style="margin:0 0 6px;">' + esc(W.title) + '</h2>'
    + '<p class="hint" style="margin:0 0 10px;">' + esc(plan ? W.intro : W.introNoPlan) + '</p>'
    + '<div class="tools-list" data-testid="toolsList">' + sections.join('') + elsewhereHtml({ where }) + '</div>'
    + (where === 'tab' ? '</div>' : '')
    + '</div>';
}

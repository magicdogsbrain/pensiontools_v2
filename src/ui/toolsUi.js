/**
 * Tools (7.23.0): the planner's Tools tab (last in the row, open to every plan at every stage and to a guest) and the same
 * page in a dialog from the front page, with no plan. The page lists what it holds, one line each (toolsView.js). Nothing
 * here writes: every sum is worked on what is typed and the plan as read, and kept only while the page is open.
 *
 *   installTools(win, doc, { runInWorker, readPlan })
 *     win.loadToolsUI()          the tab, drawn for the plan open now (repaintPlan.js drawTab)
 *     win.openToolsDialog()      the page in a dialog, with no plan (the front page)
 *     win.closeToolsDialog()
 *     win.toolsQuick(el, id)     a quick question's own box (window.openQuickQuestion)
 *     win.toolsGo(el, where)     a page the planner already has: 'assumptions', 'whatsNew'
 */
import { toolsPageHtml } from './toolsView.js';

export const TOOLS_DIALOG_ID = 'toolsDialogOverlay';

export function installTools(win, doc, { runInWorker, readPlan }) {
  const $ = (id) => doc.getElementById(id);
  void runInWorker;

  /** The sections for a page: `ctx` = { where, plan } (plan null in the dialog). */
  const sectionsFor = () => [];

  win.loadToolsUI = async function () {
    const el = $('toolsPage');
    if (!el) return;
    let r = null;
    try { r = await readPlan(); } catch { r = null; }
    const ctx = { where: 'tab', read: r && r.plan ? r : null };
    el.innerHTML = toolsPageHtml({ where: 'tab', sections: sectionsFor(ctx), plan: !!ctx.read });
  };

  win.openToolsDialog = function () {
    $(TOOLS_DIALOG_ID)?.remove();
    const ov = doc.createElement('div');
    ov.id = TOOLS_DIALOG_ID;
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Tools');
    ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.6);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:16px 8px;';
    const box = doc.createElement('div');
    box.className = 'card';
    box.style.cssText = 'max-width:640px;width:100%;margin:0;box-sizing:border-box;';
    box.innerHTML = '<div style="display:flex;justify-content:flex-end;"><button type="button" class="secondary" data-testid="tools-dialog-close" data-on-click="closeToolsDialog()" aria-label="Close" style="padding:4px 10px;">&times;</button></div>'
      + toolsPageHtml({ where: 'dialog', sections: sectionsFor({ where: 'dialog', read: null }), plan: false });
    ov.appendChild(box);
    doc.body.appendChild(ov);
    const onKey = (e) => { if (e.key === 'Escape') win.closeToolsDialog(); };
    doc.addEventListener('keydown', onKey);
    ov._onKey = onKey;
    ov.addEventListener('click', (e) => { if (e.target === ov) win.closeToolsDialog(); });
  };

  win.closeToolsDialog = function () {
    const ov = $(TOOLS_DIALOG_ID);
    if (!ov) return;
    if (ov._onKey) doc.removeEventListener('keydown', ov._onKey);
    ov.remove();
  };

  win.toolsQuick = function (el, id) {
    if (el && el.closest && el.closest('#' + TOOLS_DIALOG_ID)) win.closeToolsDialog();
    if (typeof win.openQuickQuestion === 'function') win.openQuickQuestion(id);
  };

  win.toolsGo = function (el, where) {
    if (where === 'whatsNew') { if (typeof win.openWhatsNew === 'function') win.openWhatsNew(); return; }
    if (where === 'assumptions') {
      if (typeof win.switchToTab === 'function') win.switchToTab('strategies');
      win.setTimeout(() => { if (typeof win.showStrategyPage === 'function') win.showStrategyPage('assumptions'); }, 300);
    }
  };
}

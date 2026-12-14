/**
 * Tools (7.23.0): the planner's Tools tab (last in the row, open to every plan at every stage and to a guest) and the same
 * page in a dialog from the front page, with no plan. The page lists what it holds, one line each (toolsView.js). Nothing
 * here writes: every sum is worked on what is typed and the plan as read, and kept only while the page is open.
 *
 * "Your plan with this bought" (answers/plan/boughtRun.js) is worked only on a press, in the engine worker, one side at a
 * time with the progress said; the page stays usable meanwhile, and a later press wins. The plan as it is is worked once a
 * plan and kept, and so is each trial, while the page is open.
 *
 *   installTools(win, doc, { runInWorker, readPlan, today })
 *     win.loadToolsUI()          the tab, drawn for the plan open now (repaintPlan.js drawTab)
 *     win.openToolsDialog()      the page in a dialog, with no plan (the front page)
 *     win.closeToolsDialog()
 *     win.workToolQuote(el)      "I've been quoted an annuity": the quote's sums, then the plan with it bought
 *     win.workToolLadder(el)     "Price a gilt ladder": its cost through the schedule view, then the plan with it bought
 *     win.toolsLadderRises(el)   the ladder's yield box and words follow how it pays
 *     win.toolsQuick(el, id)     a quick question's own box (window.openQuickQuestion)
 *     win.toolsGo(el, where)     a page the planner already has: 'assumptions', 'whatsNew', and where the mix is set:
 *                                'allocation' (Stress tester → Settings), 'saving', 'moving'
 */
import { toolsPageHtml, sectionHtml } from './toolsView.js';
import { quoteFormHtml, quoteFactsHtml, quoteFactListHtml, sidesHtml, taxFreeSentence, whyNotSentence, wherePlanTypedHtml, BOUGHT_WORDS } from './boughtView.js';
import { quoteCheck, quoteFactsOf, ladderCheck, ladderRowsOf, ladderYieldFor } from '../answers/plan/bought.js';
import { ladderFormHtml, ladderPricedHtml, ladderYieldLine, LADDER_WORDS } from './ladderToolView.js';
import { ladderYieldsOf } from '../services/LadderYield.js';
import { kindsHtml } from './kindsView.js';
import { todayOf, dayKeyOf } from '../reading/clock.js';

export const TOOLS_DIALOG_ID = 'toolsDialogOverlay';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** A plan's key while the page is open: its id, the day and a hash of what it holds (a change makes a new key). */
export function planKeyOf(plan, today) {
  const t = JSON.stringify(plan || null);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193) >>> 0;
  return (plan && plan.id) + ':' + today + ':' + h.toString(36) + ':' + t.length;
}

/** The boxes of one form in a page, by name. */
function valuesOf(root, sel) {
  const out = {};
  const form = root.querySelector(sel);
  if (!form) return out;
  for (const el of form.querySelectorAll('input[name], select[name]')) out[el.name] = el.value;
  return out;
}

const BOX_NAMES = { cost: 'what it costs', annual: 'what it pays a year', age: 'your age', amount: 'the amount a year', fromTaxYear: 'the first year', toTaxYear: 'the last year', yieldPct: 'the yield' };
const PROBLEM = { required: 'needs a figure', notANumber: 'needs a figure', tooLow: 'is too low', tooHigh: 'is too high', moreThanCost: 'is as much as the cost or more', beforeFirst: 'is before the first year' };
export const problemWords = (errors) => Object.entries(errors || {}).map(([k, e]) => (BOX_NAMES[k] || k) + ' ' + (PROBLEM[e] || 'needs a figure in range')).join('; ').replace(/^./, (c) => c.toUpperCase()) + '.';

export function installTools(win, doc, { runInWorker, readPlan, today = () => dayKeyOf(todayOf()) }) {
  const $ = (id) => doc.getElementById(id);
  const kept = new Map();      // plan key → { basis, asIs }
  const trials = new Map();    // plan key + trial → the side with it bought
  const reads = new Map();     // page ('tab' | 'dialog') → { plan, today, key } as read when drawn
  const tokens = {};           // page + tool → the press that may still paint

  /** The sections for a page: `ctx` = { where, basis } (basis null with no plan). */
  const sectionsFor = (ctx) => [
    sectionHtml({ id: 'quote', title: 'I’ve been quoted an annuity', line: 'what a quote pays for what it costs, and your plan with it bought', body: quoteBodyHtml(ctx) }),
    sectionHtml({ id: 'ladder', title: 'Price a gilt ladder', line: 'what a set income for set years costs today, and your plan with it bought', body: ladderBodyHtml(ctx) }),
    sectionHtml({ id: 'kinds', title: 'Kinds of investment', line: 'the classes your mix is made of, and the kinds under each, in plain words', body: kindsHtml({ links: ctx.where === 'tab' ? { allocation: true, saving: tabShown('accumulation'), moving: tabShown('transition') } : {} }) })
  ];

  /** Whether a tab is in the row for this plan (a stage can hide one). */
  const tabShown = (name) => { const t = doc.querySelector('.tab[data-tab="' + name + '"]'); return !!t && !t.dataset.stageHidden && t.style.display !== 'none'; };

  /** The yields a ladder is priced on: the plan's, or with no plan the planner's dated assumption. */
  const yieldsOf = (ctx) => (ctx.basis && ctx.basis.yields) || ladderYieldsOf({});

  function ladderBodyHtml(ctx) {
    return '<div data-ladder-form-holder="1">' + ladderFormHtml({ where: ctx.where, basis: ctx.basis, yields: yieldsOf(ctx), todayIso: ctx.today || today() }) + '</div>'
      + '<p class="hint" data-testid="tools-ladder-what" style="margin:8px 0 0;">' + esc(LADDER_WORDS.what) + '</p>'
      + '<div data-tools-out="ladder" style="margin-top:10px;"></div>'
      + '<div data-tools-plan="ladder" style="margin-top:10px;">' + planLeadHtml(ctx) + '</div>';
  }

  function quoteBodyHtml(ctx) {
    const b = ctx.basis;
    return '<div data-quote-form-holder="1">' + quoteFormHtml({ where: ctx.where, basis: b }) + '</div>'
      + '<div data-tools-out="quote" style="margin-top:10px;"></div>'
      + '<div data-tools-plan="quote" style="margin-top:10px;">' + planLeadHtml(ctx) + '</div>'
      + quoteFactListHtml();
  }

  /** Before a press: whether the plan will be tested, and how the tax-free part is counted; with no plan, that a plan would be. */
  function planLeadHtml(ctx) {
    const b = ctx.basis;
    if (ctx.where === 'dialog' || ctx.noPlan) return '<p class="hint" style="margin:0;">' + esc(BOUGHT_WORDS.noPlan) + '</p>';
    if (ctx.unread || !b) return '<p class="hint" style="margin:0;">' + esc(BOUGHT_WORDS.unread) + '</p>';
    if (!b.runs) return '<p class="hint" data-testid="tools-why-not" style="margin:0;">' + esc(whyNotSentence(b.why, b)) + '</p>';
    return '<p class="hint" data-testid="tools-tax-free" style="margin:0;">' + esc(taxFreeSentence(b.access)) + '</p>' + wherePlanTypedHtml();
  }

  /** What the page was drawn for: the plan read and what the tools read of it (no run of the test). */
  async function readFor(where) {
    if (where === 'dialog') return { plan: null, today: today(), key: null, basis: null };
    let r = null;
    try { r = await readPlan(); } catch { r = null; }
    if (!r || !r.plan) return { plan: null, today: today(), key: null, basis: null, noPlan: true };
    const key = planKeyOf(r.plan, r.today);
    let k = kept.get(key);
    if (!k) {
      let basis = null;
      try { basis = await runInWorker('bought', { plan: r.plan, today: r.today, basis: true }); } catch { basis = null; }
      if (!basis || !basis.ok) return { plan: r.plan, today: r.today, key, basis: null, unread: true };
      k = { basis, asIs: null };
      kept.set(key, k);
    }
    return { plan: r.plan, today: r.today, key, basis: k.basis };
  }

  win.loadToolsUI = async function () {
    const el = $('toolsPage');
    if (!el) return;
    const r = await readFor('tab');
    reads.set('tab', r);
    el.innerHTML = toolsPageHtml({ where: 'tab', sections: sectionsFor({ where: 'tab', basis: r.basis, noPlan: r.noPlan, unread: r.unread, today: r.today }), plan: !!r.plan });
  };

  win.openToolsDialog = function () {
    win.closeToolsDialog();
    const ov = doc.createElement('div');
    ov.id = TOOLS_DIALOG_ID;
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Tools');
    ov.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.6);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:16px 8px;';
    const box = doc.createElement('div');
    box.className = 'card';
    box.style.cssText = 'max-width:640px;width:100%;margin:0;box-sizing:border-box;';
    reads.set('dialog', { plan: null, today: today(), key: null, basis: null });
    box.innerHTML = '<div style="display:flex;justify-content:flex-end;"><button type="button" class="secondary" data-testid="tools-dialog-close" data-on-click="closeToolsDialog()" aria-label="Close" style="padding:4px 10px;">&times;</button></div>'
      + toolsPageHtml({ where: 'dialog', sections: sectionsFor({ where: 'dialog', basis: null, today: today() }), plan: false });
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

  const rootOf = (el) => (el && el.closest ? el.closest('[data-tools-root]') : null);
  const whereOf = (root) => (root && root.dataset.where === 'dialog' ? 'dialog' : 'tab');

  /**
   * "Your plan with this bought" for one tool's press: the plan as it is (kept), then with the trial (kept), each in the
   * worker with its progress said; painted only if no later press came meanwhile.
   */
  async function workSides(root, tool, trial) {
    const where = whereOf(root);
    const r = reads.get(where);
    const out = root.querySelector('[data-tools-plan="' + tool + '"]');
    const say = (t) => { const st = root.querySelector('[data-tools-status="' + tool + '"]'); if (st) st.textContent = t || ''; };
    const mine = {}; tokens[where + tool] = mine;
    const alive = () => tokens[where + tool] === mine && root.isConnected;
    if (!out || !r || !r.plan || !r.basis || !r.basis.runs) return;
    const k = kept.get(r.key);
    const tKey = r.key + '|' + JSON.stringify(trial);
    try {
      if (!k.asIs) {
        say(BOUGHT_WORDS.working);
        const a = await runInWorker('bought', { plan: r.plan, today: r.today });
        if (!a || !a.ok || !a.figures || !a.figures.affordable) throw new Error('asIs');
        k.asIs = a.figures;
      }
      if (!alive()) return;
      let res = trials.get(tKey);
      if (!res) {
        say(BOUGHT_WORDS.workingBought);
        res = await runInWorker('bought', { plan: r.plan, today: r.today, trial });
        if (res && (res.ok || res.why)) trials.set(tKey, res);
      }
      if (!alive()) return;
      say('');
      const lead = '<p class="hint" data-testid="tools-tax-free" style="margin:0 0 8px;">' + esc(taxFreeSentence(r.basis.access, res && res.took)) + '</p>';
      if (res && res.ok && res.figures && res.figures.affordable) out.innerHTML = lead + sidesHtml(k.asIs, res) + wherePlanTypedHtml();
      else out.innerHTML = '<p data-testid="tools-why-not" style="margin:0;">' + esc(res && res.why ? whyNotSentence(res.why, r.basis, res.took || {}) : BOUGHT_WORDS.failed) + '</p>';
    } catch {
      if (alive()) { say(''); out.innerHTML = '<p style="margin:0;">' + esc(BOUGHT_WORDS.failed) + '</p>'; }
    }
  }

  /** The people the life tables are read for: the plan's person when its sex is held, else a man and a woman. */
  function peopleOf(basis, ageNow, day) {
    if (basis && basis.sexGiven) return [{ sex: basis.sex, by: basis.by }];
    // with no plan, born `ageNow` and a half years before today (the age typed is a whole one)
    const m = /^(\d{4})-(\d{2})/.exec(String(day || ''));
    const by = basis && Number.isFinite(basis.by) ? basis.by : (m ? +m[1] + (+m[2] - 1) / 12 : todayOf().getFullYear()) - ageNow - 0.5;
    return [{ sex: 'm', by }, { sex: 'f', by }];
  }

  win.workToolQuote = async function (el) {
    const root = rootOf(el);
    if (!root) return;
    const where = whereOf(root);
    const r = reads.get(where) || { basis: null, today: today() };
    const raw = valuesOf(root, '[data-quote-form]');
    const q = quoteCheck(raw);
    const out = root.querySelector('[data-tools-out="quote"]');
    const status = root.querySelector('[data-tools-status="quote"]');
    if (!q.ok) { if (status) status.textContent = problemWords(q.errors); return; }
    if (status) status.textContent = '';
    const ageNow = r.basis ? r.basis.ageNow : (Number.isFinite(q.values.age) ? q.values.age : null);
    const facts = quoteFactsOf({ cost: q.values.cost, annual: q.values.annual, rises: q.values.rises, ageNow, people: Number.isFinite(ageNow) ? peopleOf(r.basis, ageNow, r.today) : [] });
    if (out) out.innerHTML = quoteFactsHtml(facts, { ageNow });
    const btn = root.querySelector('[data-testid="tools-quote-work"]'); if (btn) btn.textContent = 'Work it out again';
    await workSides(root, 'quote', { kind: 'quote', cost: q.values.cost, annual: q.values.annual, rises: q.values.rises });
  };

  win.toolsLadderRises = function (el) {
    const root = rootOf(el);
    if (!root) return;
    const r = reads.get(whereOf(root)) || {};
    const ys = (r.basis && r.basis.yields) || ladderYieldsOf({});
    const rises = el.value === 'level' ? 'level' : 'cpi';
    const box = root.querySelector('[data-ladder-form] [name="yieldPct"]');
    if (box) box.value = String(Math.round(ladderYieldFor(rises, ys).y * 10000) / 100);
    const hint = root.querySelector('[data-ladder-hint]');
    if (hint) hint.textContent = LADDER_WORDS.amountHint[rises] + ' ' + ladderYieldLine(rises, ys) + ' ' + LADDER_WORDS.firstNote;
  };

  win.workToolLadder = async function (el) {
    const root = rootOf(el);
    if (!root) return;
    const where = whereOf(root);
    const r = reads.get(where) || { basis: null, today: today() };
    const day = r.today || today();
    const l = ladderCheck(valuesOf(root, '[data-ladder-form]'), { todayIso: day });
    const out = root.querySelector('[data-tools-out="ladder"]');
    const status = root.querySelector('[data-tools-status="ladder"]');
    if (!l.ok) { if (status) status.textContent = problemWords(l.errors); return; }
    if (status) status.textContent = '';
    const v = l.values;
    const b = r.basis;
    const ageAt = (Y) => (b && Number.isFinite(b.startAge) && Number.isFinite(b.runFirstTaxYear) ? b.startAge + (Y - b.runFirstTaxYear) : null);
    const rows = ladderRowsOf({ amount: v.amount, fromTaxYear: v.fromTaxYear, toTaxYear: v.toTaxYear, todayIso: day, ageAt });
    // the box as drawn holds the plan's yield to two places: left as it is, the plan's own yield is used, to the digit
    const ys = (b && b.yields) || ladderYieldsOf({});
    const plans = ladderYieldFor(v.rises, ys).y;
    const { y } = v.yieldPct == null || String(Math.round(plans * 10000) / 100) === String(v.yieldPct) ? { y: plans } : ladderYieldFor(v.rises, ys, v.yieldPct);
    if (out) out.innerHTML = ladderPricedHtml({ rows, y, rises: v.rises, amount: v.amount });
    const btn = root.querySelector('[data-testid="tools-ladder-work"]'); if (btn) btn.textContent = 'Price it again';
    if (rows.some((x) => x.priced)) await workSides(root, 'ladder', { kind: 'ladder', amount: v.amount, rises: v.rises, fromTaxYear: v.fromTaxYear, toTaxYear: v.toTaxYear, yieldPct: y * 100 });
    else { const p = root.querySelector('[data-tools-plan="ladder"]'); if (p && r.plan && b && b.runs) p.innerHTML = '<p data-testid="tools-why-not" style="margin:0;">' + esc(whyNotSentence('nothingPriced', b)) + '</p>'; }
  };

  win.toolsQuick = function (el, id) {
    if (el && el.closest && el.closest('#' + TOOLS_DIALOG_ID)) win.closeToolsDialog();
    if (typeof win.openQuickQuestion === 'function') win.openQuickQuestion(id);
  };

  win.toolsGo = function (el, where) {
    if (where === 'whatsNew') { if (typeof win.openWhatsNew === 'function') win.openWhatsNew(); return; }
    if (where === 'allocation') {
      if (typeof win.switchToTab === 'function') win.switchToTab('stress');
      if (typeof win.openToolSettingsTab === 'function') win.openToolSettingsTab('stress');
      win.setTimeout(() => { const c = $('ssAllocation'); if (c && c.scrollIntoView) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 300);
      return;
    }
    if (where === 'saving' || where === 'moving') { if (typeof win.switchToTab === 'function') win.switchToTab(where === 'saving' ? 'accumulation' : 'transition'); return; }
    if (where === 'assumptions') {
      if (typeof win.switchToTab === 'function') win.switchToTab('strategies');
      win.setTimeout(() => { if (typeof win.showStrategyPage === 'function') win.showStrategyPage('assumptions'); }, 300);
    }
  };
}

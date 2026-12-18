/**
 * The full view's Household tab: who the partner is, read through the one link reader (7.12.0).
 *
 * Until 7.12.0 the tab's picker read only the link written on its own plan, so a plan the partner had linked showed
 * "— choose a plan —". It now reads the link either way (services/HouseholdLink.js partnerOf), says which plan holds it
 * in the simple view's own words (#hhLinkedBy), and names the partner with their plan's phase (#hhTheirLine, read.js
 * theirLineOf, the one reader both views use). A result left on the tab from another pair (window._hhLast) is put away
 * whenever the tab is read again, so a plan switch never leaves the last plan's verdict under this plan's picker.
 *
 *   installHouseholdTab(win, doc, deps)   win.loadHouseholdUI and win.savePartnerSelection. `deps`: listScenariosAsync,
 *                                         getActiveScenarioId, setHouseholdPartnerId, showToast; optional now(), getBudgetAsync().
 *   householdTabLines(entries, plan, now) { partnerId, linkedBy, theirLine } — the words under the picker, pure
 *   newPartnerPlanTyped(doc)              what was typed for "Create their plan": { name, age, stopAge, stopped } (step F6).
 *                                         The three boxes start from what this plan's Budget knows about the partner (the setup
 *                                         wizard's), filled on every load of the tab (deps.getBudgetAsync), so a plan is never
 *                                         made with a stop age nobody gave: planStartUi.partnerPlanSettingsOf asks for one.
 *
 * Writes keep the repository's rule: the link is written on this plan only (ScenarioRepository.setHouseholdPartnerId).
 *
 * (7.20.0) The household check moved here from index.html's inline script, with what the two of you need (#hhNeed): the simple
 * view's reading of the tab (answers/plan/household.js householdOf) gives the need — kept, typed, or where it starts from — and
 * the check runs at it (runHousehold's `need`, the split's own). win.runHouseholdCheck, win.rerunHouseholdSplit,
 * win.typeHouseholdNeed (repaints the lines, never the box), win.keepHouseholdNeed / win.clearHouseholdNeed (deps.setHouseholdNeed:
 * `household.need` only). More deps: runInWorker, setHouseholdNeed, getHouseholdSplitDismissed, marketReady().
 * (7.21.0) win.runSurvivorUI (from index.html): "If one of you dies first", asked in ages and read as the simple view reads it;
 * win.drawHouseholdFaster: the "Draw it faster" button beside the comparison.
 * (7.24.0) "Saving together" (src/ui/savingTogetherUi.js): drawn into #hhTogether on every load of the tab, for two linked plans while
 * one or both still save; its presses are win.workSavingTogether, win.workSavingTogetherChanges and win.workSavingTogetherEnough. "After you both": win.typeHouseholdEstate (repaints the
 * figures, never the boxes), win.keepHouseholdEstate / win.clearHouseholdEstate (deps.setHouseholdEstate: `household.estate` only).
 */
import { partnerOf, linkedByOf } from '../services/HouseholdLink.js';
import { partnerCandidates, isClosedPlan } from '../services/PlanClosed.js';
import { theirLineOf } from '../answers/plan/read.js';
import { entriesOf } from './homeBannerUi.js';
import { HOUSEHOLD } from '../v7/copy/household.js';
import { PLAN } from '../v7/copy/plan.js';
import { shownPlanName } from '../services/PlanName.js';
import { householdOf, personNameOf, survivorResultView, pairKeyOf, ESTATE_PATHS } from '../answers/plan/household.js';
import { runHousehold, runSurvivor, householdNamesOf } from '../answers/plan/householdRun.js';
import { householdDrawSplit, limitFrom, pensionOpensNote } from '../services/HouseholdDraw.js';
import { splitWriteMode, isSplitDismissed } from '../services/HouseholdSplitApply.js';
import { effectiveStressSettings } from '../services/PlanReading.js';
import { testReadyOf } from '../services/PlanFigures.js';
import { deriveTiming, taxYearStartOf } from '../services/PlanTiming.js';
import { householdStartWords } from '../services/PlanSeed.js';
import { budgetSharedFromOf } from '../services/PlanCommit.js';
import { contextFor } from '../reading/context.js';
import { dayKeyOf, todayOf } from '../reading/clock.js';
import { planName as readingPlanName } from '../reading/timing.js';
import { installSavingTogether } from './savingTogetherUi.js';
import { splitSectionHtml, splitNoneHtml, splitDismissedHtml, verdictSectionHtml, waysNoteHtml, timelineSectionHtml, wealthSectionHtml, whatToDoHtml, survivorCareHtml, survivorResultHtml, estateSectionHtml, estateBodyHtml, budgetShareHtml, householdNotSetWords, needSectionHtml, needLinesHtml, needButtonsHtml } from './householdView.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fill = (text, slots) => String(text || '').replace(/\{(\w+)\}/g, (m, k) => (slots && slots[k] != null ? String(slots[k]) : m));
/** The name a plan is shown by, as the simple view and the plan chip show it (services/PlanName.js, 7.12.0); its id when it has none. */
const nameOf = (plan) => shownPlanName(plan) || (plan && plan.id != null ? String(plan.id) : '');

/** The words under the picker: which plan holds the link, and the partner with their plan's phase. Pure. */
export function householdTabLines(entries, plan, now) {
  const pe = plan ? partnerOf(entries, plan) : null;
  if (!pe) return { partnerId: null, linkedBy: '', theirLine: '' };
  const partner = pe.plan || pe;
  const name = nameOf(partner);
  const by = linkedByOf(plan, partner);
  const P = HOUSEHOLD.partner;
  const linkedBy = by === 'both' ? P.linkedBoth : by === 'mine' ? fill(P.linkedMine, { name }) : by === 'theirs' ? fill(P.linkedTheirs, { name }) : '';
  let line = null; try { line = theirLineOf(partner, now); } catch (e) { line = null; }
  const theirLine = fill(P.with, { name, line: line ? fill(PLAN.theirLines[line.id] || '', line.slots) : '' }).trim();
  return { partnerId: String(partner.id), linkedBy, theirLine };
}

/** The boxes of "Create their plan" (see the header). */
export const NEW_PARTNER_BOXES = Object.freeze({ name: 'hhNewPlanName', age: 'hhNewPlanAge', stopAge: 'hhNewPlanStopAge', stopped: 'hhNewPlanStopped' });

/** What was typed for "Create their plan" (see the header): the name trimmed, the ages as whole numbers or null. */
export function newPartnerPlanTyped(doc) {
  const box = (k) => doc.getElementById(NEW_PARTNER_BOXES[k]);
  const whole = (k) => { const el = box(k); const n = el ? parseInt(el.value, 10) : NaN; return n > 0 ? n : null; };
  const nameBox = box('name'), tick = box('stopped');
  return { name: String((nameBox && nameBox.value) || '').trim(), age: whole('age'), stopAge: whole('stopAge'), stopped: !!(tick && tick.checked) };
}

/** The three boxes from what this plan's Budget knows about the partner (empty where it knows nothing). */
function fillNewPartnerBoxes(doc, budget) {
  const b = budget || {};
  const put = (k, v) => { const el = doc.getElementById(NEW_PARTNER_BOXES[k]); if (el) el.value = +v > 0 ? String(Math.round(+v)) : ''; };
  put('age', b.partnerAge);
  put('stopAge', b.partnerRetirementAge);
  const tick = doc.getElementById(NEW_PARTNER_BOXES.stopped);
  if (tick) tick.checked = !!b.partnerRetired;
}

export function installHouseholdTab(win, doc, deps) {
  const results = doc.getElementById('hhResults');
  const opening = results ? results.innerHTML : '';   // the tab's opening words, put back when a result is put away
  const nowOf = () => (deps.now ? deps.now() : new Date());
  const put = (id, text) => { const el = doc.getElementById(id); if (el) { el.textContent = text; el.hidden = !text; } };
  // (7.24.0) "Saving together": drawn with the tab (no run), its presses in the engine worker (src/ui/savingTogetherUi.js)
  const together = installSavingTogether(win, doc, { listScenariosAsync: deps.listScenariosAsync, getActiveScenarioId: deps.getActiveScenarioId, runInWorker: deps.runInWorker, marketReady: deps.marketReady });

  /** A result from another pair is put away: the split and the verdict go, the opening words come back. */
  function forgetOtherPair(activeId, partnerId) {
    const L = win._hhLast;
    if (!L) return;
    const same = L.own && String(L.own.id) === String(activeId) && L.partner && partnerId && String(L.partner.id) === String(partnerId);
    if (same) return;
    win._hhLast = null;
    const top = doc.getElementById('hhSplit'), out = doc.getElementById('hhResults');
    if (top) top.innerHTML = '';
    if (out) out.innerHTML = opening;
  }

  win.loadHouseholdUI = async function () {
    try {
      const [scenarios, activeId] = await Promise.all([deps.listScenariosAsync(), deps.getActiveScenarioId()]);
      const list = Array.isArray(scenarios) ? scenarios : [];
      const now = nowOf();
      const entries = entriesOf(list, now);
      const ownEntry = entries.find((e) => String(e.plan.id) === String(activeId));
      const own = ownEntry ? ownEntry.plan : { id: activeId };
      const ownBox = doc.getElementById('hhOwnPlan');
      if (ownBox) ownBox.value = shownPlanName(own, { now }) || 'Current plan';   // the name every place prints (step F1, lead4.md D5)
      const lines = ownEntry ? householdTabLines(entries, own, now) : { partnerId: null, linkedBy: '', theirLine: '' };
      const sel = doc.getElementById('hhPartnerSelect');
      if (sel) {
        sel.disabled = isClosedPlan(own);   // read, not changed, on a closed plan (6.56.0)
        // never itself, a closed plan, or its own previous or next plan (PlanClosed.partnerCandidates)
        sel.innerHTML = '<option value="">' + esc(HOUSEHOLD.partner.chooseNone) + '</option>' + partnerCandidates(list, own)
          .map((sc) => '<option value="' + esc(sc.id) + '"' + (String(sc.id) === lines.partnerId ? ' selected' : '') + '>' + esc(nameOf(sc)) + '</option>').join('');
        sel.value = lines.partnerId || '';
      }
      put('hhLinkedBy', lines.linkedBy);
      put('hhTheirLine', lines.theirLine);
      if (deps.getBudgetAsync) { let b = null; try { b = await deps.getBudgetAsync(); } catch (e) { b = null; } fillNewPartnerBoxes(doc, b); }
      forgetOtherPair(activeId, lines.partnerId);
      paintNeed(entries, activeId, now, true);
      together.paint(entries, activeId, now);
    } catch (e) { console.error('Household load error:', e); }
  };

  // ---- what the two of you need (7.20.0) ----------------------------------------------------------------------------------
  let needState = { entries: null, id: null, now: null };
  const typedNeed = () => { const el = doc.getElementById('hhNeedAmount'); return el ? { 'need.amount': el.value } : {}; };
  /** The tab's reading (householdOf) with what is in the box: the need, and the figure the check runs at. */
  function readTab(typed, result = null) {
    const { entries, id, now } = needState;
    if (!entries || id == null) return null;
    // (7.21.0) with the check's result filed under the pair's key, as the simple view files it, the reading has "After you both"'s figures
    let H = null;
    if (result) {
      try { const own = entries.find((e) => String(e.plan.id) === String(id)); const pe = own ? partnerOf(entries, own.plan) : null; if (pe) H = { key: pairKeyOf(own.plan, pe.plan || pe), status: 'done', limit: null, need: null, result, ms: null, survivor: null, care: null, pick: null }; } catch (e) { H = null; }
    }
    try { return householdOf(entries, id, { today: dayKeyOf(now), typed, H }); } catch (e) { return null; }
  }
  /** Paints #hhNeed: the whole section on a load (`whole`), else only the lines and the buttons (the box keeps its focus). */
  function paintNeed(entries, id, now, whole) {
    if (entries) needState = { entries, id, now };
    const box = doc.getElementById('hhNeed');
    if (!box) return;
    const V = readTab(whole ? {} : typedNeed());
    const n = V && V.found ? V.need : null;
    if (!n) { box.innerHTML = ''; return; }
    if (whole) { box.innerHTML = needSectionHtml(n, { boxValue: V.fields.find((f) => f.path === 'need.amount').shown || '' }); return; }
    const lines = doc.getElementById('hhNeedLines'), buttons = doc.getElementById('hhNeedButtons');
    if (lines) lines.innerHTML = needLinesHtml(n);
    if (buttons) buttons.innerHTML = needButtonsHtml(n);
  }
  win.typeHouseholdNeed = function () { paintNeed(null, null, null, false); };
  async function writeNeed(keep) {
    const V = readTab(typedNeed());
    if (!V || !V.found || !V.partner) return;
    const amount = keep ? (V.run.need != null && !V.errors['need.amount'] ? V.run.need : null) : null;
    if (keep && amount == null) { deps.showToast(HOUSEHOLD.problems.problems, 'warning'); return; }
    try { await deps.setHouseholdNeed(amount, V.partner.id); }
    catch (e) { deps.showToast(HOUSEHOLD.problems.failed, 'error'); return; }
    deps.showToast(fill(keep ? HOUSEHOLD.toast.needKept : HOUSEHOLD.toast.needCleared, { need: V.need.typed || '' }), 'success');
    await win.loadHouseholdUI();
  }
  win.keepHouseholdNeed = function () { return writeNeed(true); };
  win.clearHouseholdNeed = function () { return writeNeed(false); };

  // ---- the household check (moved from index.html, 7.20.0) -----------------------------------------------------------------
  win.runHouseholdCheck = async function () {
    if (deps.marketReady) await deps.marketReady();   // the one market (lead4.md R5): never priced on the copy built in while the day's file loads
    const out = doc.getElementById('hhResults'), top = doc.getElementById('hhSplit');
    const partnerId = doc.getElementById('hhPartnerSelect').value;
    if (!partnerId) { deps.showToast('Choose your partner\'s plan first', 'warning'); return; }
    out.innerHTML = '<p style="font-size:13px;">' + esc(HOUSEHOLD.verdict.working) + '</p>';
    await new Promise((r) => setTimeout(r, 30));
    try {
      const [scenarios, activeId] = await Promise.all([deps.listScenariosAsync(), deps.getActiveScenarioId()]);
      const own = scenarios.find((sc) => sc.id === activeId), partner = scenarios.find((sc) => sc.id === partnerId);
      const now = contextFor(own, { now: todayOf(), plans: scenarios }).now;   // the one day both plans are seen from, as the simple view's checks see them
      if (!own) { out.innerHTML = ''; return; }
      const ownSettings = effectiveStressSettings(own, { now });
      // both plans as their own tools read them; never run on defaults, what is missing named (7.12.0)
      const partnerSettings = partner ? effectiveStressSettings(partner, { now }) : null, unset = [[own, ownSettings], [partner, partnerSettings]].map(([p, st]) => ({ p, r: testReadyOf(p, st) })).find((x) => !x.r.ready);
      if (unset) { out.innerHTML = '<div class="alert alert-warning">' + esc(householdNotSetWords(unset.p ? readingPlanName(unset.p, { now: todayOf() }) : '', unset.r.missing)) + '</div>'; return; }
      // the run is the simple view's (householdRun.js runHousehold), at the tab's need (household.js householdOf: typed, kept,
      // the shared budget's, or none); the split below is read by the same function for its words and for "Use this split"
      const today = dayKeyOf(now), limit = win._hhLimit || null;
      needState = { entries: entriesOf(scenarios, now), id: activeId, now };
      const V = readTab(typedNeed());
      const need = V && V.found && !V.errors['need.amount'] ? V.run.need : null;
      const names = householdNamesOf(own, partner, now), ownName = names.a, pName = names.b;
      const idA = ownSettings.strategyId || 'pots-and-valves', idB = partnerSettings.strategyId || 'pots-and-valves';
      const split = householdDrawSplit({ settings: ownSettings, name: ownName }, { settings: partnerSettings, name: pName }, { limit, need, now });
      const dismissed = isSplitDismissed(await deps.getHouseholdSplitDismissed(), partnerId, split.fingerprint);
      const { mode, locked } = splitWriteMode(own, partner, split.names);
      top.innerHTML = !split.applies ? splitNoneHtml({ split }) : dismissed ? splitDismissedHtml() : splitSectionHtml({ split, fig: null, mode, locked, running: true });
      let res;
      try { res = await deps.runInWorker('household', { plan: own, partner, today, limit, need }); }
      catch (e) { console.warn('engine worker unavailable, running inline', e); res = runHousehold(own, partner, { today, limit, need }); }
      if (!res.ok) {
        top.innerHTML = '';
        out.innerHTML = '<div class="alert alert-warning">' + (res.reason === 'partnerNotSet'
          ? esc(householdNotSetWords(res.which === 'b' ? pName : ownName, res.missing))
          : esc(fill(HOUSEHOLD.verdict.unaffordable, { name: res.which === 'b' ? pName : ownName, reason: res.why ? fill(HOUSEHOLD.verdict.reasonWas, { reason: res.why }) : '' }))) + '</div>';
        return;
      }
      const r = res.own.combined, fig = res.fig, offsets = res.offsets;
      win._hhLast = { now, today, ownSettings, partnerSettings, ownName, pName, split, fig, own, partner, mode, locked, need, res };
      if (split.applies && !dismissed) top.innerHTML = splitSectionHtml({ split, fig, mode, locked });
      const stratNote = waysNoteHtml({ sids: { a: idA, b: idB }, ownName, pName, shifted: offsets.a > 0 || offsets.b > 0 });
      // (7.21.0) named as the sentences beside it name the two (household.js personNameOf: both plans named as people)
      const people = personNameOf(ownName) && personNameOf(pName) ? { a: ownName, b: pName } : null;
      const startsNote = householdStartWords({ offset: offsets.a, firstTaxYear: deriveTiming(ownSettings, now).firstTaxYear }, { offset: offsets.b, firstTaxYear: deriveTiming(partnerSettings, now).firstTaxYear }, people);
      const thisYear = now.getFullYear();
      out.innerHTML = verdictSectionHtml({ r, ownName, pName, stratNote, startsNote, opensNote: pensionOpensNote({ a: ownSettings, b: partnerSettings }, now), setA: ownSettings, setB: partnerSettings, offsets, now, lasts: res.lasts || null, need: res.need == null ? null : res.need })
        + timelineSectionHtml(res.timeline, ownName, pName, thisYear)
        + wealthSectionHtml(r.potFan, thisYear, taxYearStartOf(now))
        + whatToDoHtml(r, ownName, pName)
        + budgetShareHtml({ ownName, pName, sharedFrom: budgetSharedFromOf(own) === partnerId, sharedTo: budgetSharedFromOf(partner) === activeId })
        + survivorCareHtml(ownName, pName, V && V.found ? Object.fromEntries(V.fields.filter((f) => /^survivor\./.test(f.path)).map((f) => [f.path, f.shown == null ? '' : f.shown])) : null)
        + estateHtml(res, { a: ownName, b: pName });
    } catch (e) {
      console.error('Household check error:', e);
      out.innerHTML = '<div class="alert alert-warning">' + esc(HOUSEHOLD.verdict.failed) + '</div>';
    }
  };
  win.rerunHouseholdSplit = function () {
    const L = win._hhLast;
    win._hhLimit = limitFrom({ kind: doc.getElementById('hhLimitKind')?.value || '', who: L?.split?.smaller || 'b', age: doc.getElementById('hhLimitAge')?.value, amount: doc.getElementById('hhLimitAmount')?.value });
    return win.runHouseholdCheck();
  };

  // ---- "If one of you dies first" (7.21.0: moved from index.html, asked in ages as the simple view asks it) -----------------
  const SURVIVOR_PATHS = ['survivor.who', 'survivor.atAge', 'survivor.spendPct', 'survivor.dbPct', 'survivor.spPassed'];
  const typedSurvivor = () => Object.fromEntries(SURVIVOR_PATHS.map((path) => { const el = doc.querySelector('#hhSurvivorSection [data-path="' + path + '"]'); return [path, el ? el.value : '']; }).filter(([, v]) => v != null));
  /** The survivor check: the boxes read by the simple view's reader (householdOf), run by its function (runSurvivor), said in its words. */
  win.runSurvivorUI = async function () {
    if (deps.marketReady) await deps.marketReady();   // the one market (lead4.md R5)
    const box = doc.getElementById('hhSurvivorResult'), L = win._hhLast;
    if (!box || !L) return;
    const V = readTab({ ...typedNeed(), ...typedSurvivor() });
    const errs = V && V.found ? SURVIVOR_PATHS.filter((path) => V.errors[path]) : [];
    if (!V || !V.found || !V.run.survivor || errs.length) {
      const F = HOUSEHOLD.errors;
      box.innerHTML = '<div class="alert alert-warning">' + esc(HOUSEHOLD.survivor.problems) + (errs.length ? ' ' + errs.map((path) => esc((F[path] && F[path][V.errors[path]]) || '')).join(' ') : '') + '</div>';
      return;
    }
    const boxes = { ...V.run.survivor };
    box.innerHTML = '<p style="font-size:13px;">' + esc(HOUSEHOLD.survivor.working) + '</p>';
    await new Promise((r) => setTimeout(r, 30));
    try {
      let res;
      try { res = await deps.runInWorker('householdSurvivor', { plan: L.own, partner: L.partner, today: L.today, boxes }); }
      catch (e) { console.warn('engine worker unavailable, running inline', e); res = runSurvivor(L.own, L.partner, { today: L.today, ...boxes }); }
      const sids = { a: L.ownSettings.strategyId || 'pots-and-valves', b: L.partnerSettings.strategyId || 'pots-and-valves' };
      // the household's figure with both alive: the check's headline on this tab, as the simple view gives it
      const Vc = readTab({ ...typedNeed() }, L.res);
      box.innerHTML = survivorResultHtml(survivorResultView(res, { a: L.ownName, b: L.pName }, sids, Vc && Vc.found ? Vc.verdict : null));
    } catch (e) {
      console.error('Survivor check error:', e);
      box.innerHTML = '<div class="alert alert-warning">' + esc(HOUSEHOLD.survivor.failed) + '</div>';
    }
  };

  // ---- "After you both" (7.21.0): the simple view's section, its boxes kept only on "Keep these figures" ------------------
  const typedEstate = () => Object.fromEntries(ESTATE_PATHS.map((path) => { const el = doc.querySelector('#hhEstate [data-path="' + path + '"]'); return el ? [path, el.value] : null; }).filter(Boolean));
  function estateHtml(res, names) {
    const V = readTab({ ...typedNeed() }, res);
    if (!V || !V.found || !V.estate) return '';
    return estateSectionHtml(V.estate, names, Object.fromEntries(V.fields.filter((f) => /^estate\./.test(f.path)).map((f) => [f.path, f.shown == null ? '' : f.shown])));
  }
  win.typeHouseholdEstate = function () {
    const L = win._hhLast, body = doc.getElementById('hhEstateBody');
    if (!L || !body) return;
    const V = readTab({ ...typedNeed(), ...typedEstate() }, L.res);
    if (V && V.found && V.estate) body.innerHTML = estateBodyHtml(V.estate);
  };
  async function writeEstate(keep) {
    const L = win._hhLast;
    const V = readTab({ ...typedNeed(), ...typedEstate() }, L ? L.res : null);
    if (!V || !V.found || !V.partner) return;
    if (keep && !V.run.estate) { deps.showToast(HOUSEHOLD.problems.problems, 'warning'); return; }
    try { await deps.setHouseholdEstate(keep ? V.run.estate : null, V.partner.id); }
    catch (e) { deps.showToast(HOUSEHOLD.problems.failed, 'error'); return; }
    deps.showToast(keep ? HOUSEHOLD.toast.estateKept : HOUSEHOLD.toast.estateCleared, 'success');
    // the boxes and figures again, from the plans as now saved
    const [scenarios] = await Promise.all([deps.listScenariosAsync()]);
    needState = { ...needState, entries: entriesOf(scenarios, needState.now) };
    const box = doc.getElementById('hhEstate');
    if (box && L) box.outerHTML = estateHtml(L.res, { a: L.ownName, b: L.pName });
  }
  win.keepHouseholdEstate = function () { return writeEstate(true); };
  win.clearHouseholdEstate = function () { return writeEstate(false); };

  // (7.21.0) "Draw it faster": no limit on the smaller pension, and the two plans checked again (the simple view's button)
  win.drawHouseholdFaster = function () {
    win._hhLimit = { kind: 'none' };
    const kind = doc.getElementById('hhLimitKind');
    if (kind) kind.value = 'none';
    return win.runHouseholdCheck();
  };

  win.savePartnerSelection = async function () {
    const sel = doc.getElementById('hhPartnerSelect');
    try {
      await deps.setHouseholdPartnerId((sel && sel.value) || null);   // on this plan only: its own link wins
    } catch (e) { deps.showToast('Could not save partner selection: ' + e.message, 'error'); return; }
    await win.loadHouseholdUI();
  };
}

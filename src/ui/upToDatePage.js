/**
 * "Bring your plans up to date" in the full view (7.25.0): the page drawn from storage/upToDate.js (the simple view
 * draws the same reading and words: src/v7/screens/UpToDateScreen.jsx). Shown before anything else after a sign-in when a
 * plan of the person's is below a step that asks; the planner itself opens only once the press is done.
 *
 *   upToDateHtml(r, ui)            the page: r = upToDateOf's reading; ui = { busy, result, downloaded, downloadFailed }
 *   installUpToDate(win, doc, deps) → { gate(user) }   gate: resolves true when the page was shown (the planner is opened by
 *                                  the page's own "Carry on" / after the press, through deps.carryOn), false when nothing is asked
 *   handlers on window: downloadPlansAsSaved(), bringMyPlansUpToDate(), carryOnAfterUpToDate()
 * deps: plansToBringUpToDate, bringPlansUpToDate (FirestoreService), carryOn(user) (open the planner), now() (the day),
 *       version (the app's), saveFile(win, name, text) (the simple view's download, effects/download.js)
 */
import { upToDateFile, upToDateFileName, upToDateResultOf, upToDateCount } from '../storage/upToDate.js';
import { UP_TO_DATE, whyOf } from '../v7/copy/upToDate.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The page as HTML (see the header). */
export function upToDateHtml(r, ui = {}) {
  const W = UP_TO_DATE;
  const plans = (r && Array.isArray(r.plans) ? r.plans : []);
  const res = ui.result || null;
  let h = '<section class="up-to-date" aria-labelledby="upToDateTitle" style="max-width:760px;margin:32px auto;padding:24px;background:var(--card-bg,#fff);border-radius:12px;line-height:1.5">';
  h += '<h1 id="upToDateTitle" style="margin-top:0">' + esc(W.title) + '</h1>';
  if (res) {
    if (!res.failed.length) h += '<p data-up-to-date="done" role="status">' + esc(W.done(ui.count || 1)) + '</p>';
    else if (ui.count > 0) h += '<p data-up-to-date="done" role="status">' + esc(W.partDone) + '</p>';
    if (res.failed.length) {
      h += '<h2>' + esc(W.cannotHead) + '</h2><ul data-up-to-date="failed">' + res.failed.map((f) => '<li>' + esc(W.cannot(f.name, whyOf(f.problem))) + '</li>').join('') + '</ul>';
    }
    // a plan that could not be saved just now is offered again (nothing opens on a plan still waiting); otherwise on to the planner
    h += res.done ? '<p><button type="button" class="btn primary" data-on-click="carryOnAfterUpToDate()">' + esc(W.carryOn) + '</button></p>'
      : '<p><button type="button" class="btn primary" data-on-click="bringMyPlansUpToDate()"' + (ui.busy ? ' disabled aria-busy="true"' : '') + '>' + esc(ui.busy ? W.pressing : W.press) + '</button></p>';
    return h + '</section>';
  }
  const ready = plans.filter((p) => !p.problem), failed = plans.filter((p) => p.problem);
  h += '<p>' + esc(W.lead(ready.length)) + '</p>';
  h += '<p>' + esc(W.why) + '</p>';
  h += '<p><strong>' + esc(W.noMove) + '</strong></p>';
  for (const p of ready) {
    h += '<h2 style="font-size:1.1rem;margin-bottom:4px">' + esc(W.writesFor(p.name)) + '</h2>';
    h += p.lines.length ? '<ul data-up-to-date-plan="' + esc(p.id) + '">' + p.lines.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>' : '<p data-up-to-date-plan="' + esc(p.id) + '">' + esc(W.nothingFor) + '</p>';
  }
  if (failed.length) h += '<h2 style="font-size:1.1rem">' + esc(W.cannotHead) + '</h2><ul data-up-to-date="failed">' + failed.map((p) => '<li>' + esc(W.cannot(p.name, W.whyRead)) + '</li>').join('') + '</ul>';
  h += '<p>' + esc(W.until) + '</p>';
  h += '<p>' + esc(W.downloadNote) + '</p>';
  h += '<p><button type="button" class="btn secondary" data-on-click="downloadPlansAsSaved()"' + (ui.busy ? ' disabled' : '') + '>' + esc(W.download) + '</button></p>';
  if (ui.downloaded) h += '<p role="status">' + esc(W.downloaded(ui.downloaded)) + '</p>';
  if (ui.downloadFailed) h += '<p role="alert">' + esc(W.downloadFailed) + '</p>';
  if (ui.readFailed) h += '<p role="alert">' + esc(W.readFailed) + '</p>';
  h += '<p><button type="button" class="btn primary" data-on-click="bringMyPlansUpToDate()"' + (ui.busy ? ' disabled aria-busy="true"' : '') + '>' + esc(ui.busy ? W.pressing : W.press) + '</button></p>';
  return h + '</section>';
}

export function installUpToDate(win, doc, deps) {
  const d = deps || {};
  let reading = null;
  let ui = {};
  let user = null;
  const el = () => doc.getElementById('upToDatePage');
  const paint = () => { const e = el(); if (e) { e.innerHTML = upToDateHtml(reading, ui); e.classList.remove('hidden'); } };
  const hide = () => { const e = el(); if (e) { e.innerHTML = ''; e.classList.add('hidden'); } };

  /** Before the planner opens: the page when a plan asks (true), else nothing (false). Never for a guest. */
  async function gate(u) {
    if (!u || u.isGuest) return false;
    let r;
    try { r = await d.plansToBringUpToDate({ now: d.now() }); } catch (e) { console.error('Plans not read for the up-to-date check:', e); return false; }   // the planner's own read says it could not read them
    if (!r || !r.ask) { hide(); return false; }
    user = u; reading = r; ui = {};
    ['mainApp', 'landingPage'].forEach((id) => { const x = doc.getElementById(id); if (x) x.classList.add('hidden'); });
    paint();
    return true;
  }

  win.downloadPlansAsSaved = function () {
    if (!reading) return;
    const now = d.now();
    const name = upToDateFileName(now);
    const ok = d.saveFile(win, name, upToDateFile(reading.raws, { version: d.version, now }));
    ui = { ...ui, downloaded: ok ? name : null, downloadFailed: !ok };
    paint();
  };

  win.bringMyPlansUpToDate = async function () {
    if (!reading || ui.busy) return;
    ui = { ...ui, busy: true, readFailed: false };
    paint();
    let fresh;
    // the plans read again just before the write: another tab or device may have brought some up to date already
    try { fresh = await d.plansToBringUpToDate({ now: d.now() }); } catch (e) { ui = { ...ui, busy: false, readFailed: true }; paint(); return; }
    if (!fresh.ask) { ui = { busy: false, count: reading.plans.filter((p) => !p.problem).length, result: upToDateResultOf({}, reading.plans) }; paint(); return; }   // brought up to date elsewhere meanwhile
    const ids = fresh.plans.filter((p) => !p.problem).map((p) => p.id);
    const outcomes = await d.bringPlansUpToDate(ids, { now: d.now() });
    const result = upToDateResultOf(outcomes, fresh.plans);
    reading = { ...fresh };
    ui = { busy: false, count: upToDateCount(outcomes), result };
    paint();
  };

  win.carryOnAfterUpToDate = function () {
    const u = user;
    reading = null; ui = {}; user = null;
    hide();
    if (typeof d.carryOn === 'function') d.carryOn(u);
  };

  return { gate };
}

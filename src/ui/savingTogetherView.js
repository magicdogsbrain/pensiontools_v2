/**
 * Saving together (7.24.0): the words and the HTML of the Household tab's section, from the section's reading
 * (answers/plan/savingTogether.js savingTogetherOf) and the worker's results (answers/plan/savingTogetherRun.js). Pure:
 * strings only. Every figure is the run's own; nothing here works one out but how many futures of 20 a chance is (the four
 * numbers' own reading, fourNumbers.js in20) and its percentage.
 *
 *   TOGETHER_WORDS                         the section's fixed words
 *   sectionHtml(view, kept)                the whole section: the years on one line, the three presses and what each has
 *                                          given while the page is open (`kept`: { figures, changes, enough })
 *   yearsTableHtml(view)                   the years that matter, with both ages
 *   figuresHtml(view, res)                 each alone, together, the sentence that reads them side by side (and, when they
 *                                          are not counted alike, a line saying so: basisWords), and what the together run
 *                                          assumes for the years between the two stops
 *   changesHtml(view, res)                 "What would change it"
 *   enoughHtml(view, res)                  "What would be enough together"
 *   savingTabLineHtml()                    the Saving tab's line that the two are read together here
 */
import { in20 } from '../answers/plan/fourNumbers.js';
import { pctText } from '../services/OneAnswer.js';
import { WAY } from '../v7/copy/way.js';
import { taxYearLabel } from '../services/PlanTiming.js';
import { personNameOf } from '../answers/plan/household.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
// one decimal, never rounded across a line of the futures of 20 (OneAnswer.pctText): never "100%" beside 19 of 20
const LINES20 = Array.from({ length: 19 }, (_, i) => 5 * (i + 1));
const pct = (w) => (isNum(w) ? pctText(w * 100, 1, LINES20).replace(/\.0%$/, '%') : '');
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const LEVEL = { careful: { name: 'Careful', need: 19 }, balanced: { name: 'Balanced', need: 18 }, bold: { name: 'Bold', need: 14 } };
const levelOf = (id) => LEVEL[id] || LEVEL.balanced;

export const TOGETHER_WORDS = Object.freeze({
  title: 'Saving together',
  bothSaving: 'You are both still saving. Here the two plans are read together as they are: both pots, what each of you pays in, and the tax year each of you stops.',
  oneSaving: 'One of you is still saving and one is drawing. Here the two plans are read together as they are: both pots, what goes in until the stop, and the tax year each of you starts drawing.',
  pressed: 'Nothing is worked out until you press, and nothing here changes either plan: no figure is saved.',
  yearsHead: 'The years that matter',
  yearsNote: 'Each age is the age reached in that tax year, as the year-by-year table of the household check counts it. Every date is the one each plan’s own test uses.',
  columns: { year: 'Tax year', what: 'What happens' },
  now: 'This tax year',
  work: 'Work out how sure, alone and together',
  changes: 'What would change it',
  enough: 'What would be enough together',
  working: 'Working it out…',
  failed: 'This could not be worked out just now. Nothing was changed.',
  changesNote: 'Each row is one change on its own, on the same 1,000 futures. None is saved and none is chosen for you. £100 more goes into the pension as it lands and rises each year as what goes in now rises; spending 10% less lowers every amount each plan spends.',
  enoughNote: 'Each is one change on its own, searched on the same 1,000 futures. Nothing is saved.',
  notWorked: 'not worked out on these plans’ figures',
  savingTab: 'This answer reads your plan on its own. Your two linked plans are read together on the Household tab, under “Saving together”.',
  savingTabButton: 'Open Saving together'
});

/**
 * Who is who in a sentence: the plans' names when both are said as people (household.js personNameOf, as the household
 * check's sentences do), else "you" and "your partner".
 */
export function namesFor(view) {
  const people = !!(personNameOf(view.names.a) && personNameOf(view.names.b));
  const label = (k) => (people ? view.names[k] : k === 'a' ? 'you' : 'your partner');
  return {
    people,
    label,
    /** "Alex stops" / "you stop" / "your partner stops" */
    subj: (k, s, pl) => (people ? view.names[k] + ' ' + s : k === 'a' ? 'you ' + pl : 'your partner ' + s),
    /** "Alex's" / "your" / "your partner's" */
    pos: (k) => (people ? view.names[k] + '’s' : k === 'a' ? 'your' : 'your partner’s'),
    /** the column heading: the plan's name as it is shown */
    column: (k) => view.names[k]
  };
}

/** "18 futures of 20 (91.3%)" */
export const futuresOf = (w) => (!isNum(w) ? TOGETHER_WORDS.notWorked : (in20(w) === 0 ? 'fewer than 1 future of 20' : in20(w) + (in20(w) === 1 ? ' future' : ' futures') + ' of 20') + ' (' + pct(w) + ')');
const levelPhrase = (id) => levelOf(id).name + ' (' + levelOf(id).need + ' futures of 20)';

/** One event of the years table in words. */
export function eventWords(e, N) {
  if (e.kind === 'stop') return N.subj(e.who, 'stops', 'stop') + ' work, at ' + e.age;
  if (e.kind === 'pensionOpens') return N.pos(e.who) + ' pension can first be taken, at ' + e.age;
  if (e.kind === 'finalSalary') return N.pos(e.who) + ' final-salary pension starts, at ' + e.age;
  if (e.kind === 'statePension') return N.pos(e.who) + ' State Pension starts, at ' + e.age;
  if (e.kind === 'end') return N.pos(e.who) + ' plan is tested to ' + e.age;
  return '';
}

export function yearsTableHtml(view) {
  const N = namesFor(view);
  const W = TOGETHER_WORDS;
  const rows = view.years.map((y) => {
    const what = y.events.length ? y.events.map((e) => eventWords(e, N)).join('; ') : (y.now ? W.now : '');
    return '<tr data-year="' + esc(y.Y) + '"><td>' + esc(y.label) + '</td><td>' + esc(y.ages.a ?? '') + '</td><td>' + esc(y.ages.b ?? '') + '</td><td>' + esc(cap(what)) + '</td></tr>';
  }).join('');
  return '<div class="hint" style="font-weight:600;margin:10px 0 4px;">' + esc(W.yearsHead) + '</div>'
    + '<div style="overflow-x:auto;"><table id="hhTogetherYears" data-testid="hhTogetherYears"><thead><tr><th style="text-transform:none;">' + esc(W.columns.year) + '</th><th style="text-transform:none;">' + esc(N.column('a')) + '</th><th style="text-transform:none;">' + esc(N.column('b')) + '</th><th style="text-transform:none;">' + esc(W.columns.what) + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    + '<p class="hint" style="margin:4px 0 0;">' + esc(W.yearsNote) + '</p>';
}

/** How sure, said with what it counts: "counting how long people live", or the age it is counted to. */
function aloneFigure(x, N, k) {
  if (!x || x.status === 'notRead' || !isNum(x.chance)) return TOGETHER_WORDS.notWorked;
  return futuresOf(x.chance) + (x.weighted ? ', counting how long people live' : ', to ' + x.planToAge);
}

/** Each plan alone, in one line each. */
export function aloneLineWords(view, x, k) {
  const N = namesFor(view);
  const who = cap(N.label(k));
  if (!x || x.status === 'notRead') return who + ': ' + TOGETHER_WORDS.notWorked + '.';
  if (x.kind === 'drawing') return who + ', drawing now, alone: the money lasts in ' + aloneFigure(x, N, k) + ', as “Will it last?” on ' + N.pos(k) + ' plan says.';
  const head = who + ', saving to ' + x.stopAge + ', alone: the money lasts in ' + aloneFigure(x, N, k) + ', as ' + N.pos(k) + ' Saving tab says.';
  const lv = levelPhrase(x.level);
  const enough = x.onCourse ? ' What goes in now is enough at ' + lv + '.'
    : x.withinReach && isNum(x.payInNeeded) && x.payInNeeded > 0 ? ' At ' + lv + ', ' + pounds(x.payInNeeded) + ' a month going in would be enough.'
      : ' Paying in alone does not reach ' + lv + '.';
  return head + enough;
}

/** The together figure, its level, the ages in a middle and a poor future, and what is left. */
export function togetherWords(t) {
  const lv = levelOf(t.level);
  const out = [];
  out.push('Together, the two plans as they are: the money lasts in ' + futuresOf(t.chance) + (isNum(t.weighted) ? ', counting how long either of you lives' : ', to ' + t.planToAge) + '.');
  out.push(cap(t.levelWords || ('judged at ' + lv.name)) + ', which asks for ' + lv.need + ' futures of 20: ' + (t.verdict === 'yes' ? 'the household reaches it.' : 'the household falls short of it.'));
  const younger = 'the younger of you';
  const middle = t.lasted * 2 >= t.n ? 'in a middle future it lasts until ' + younger + ' is ' + t.planToAge
    : 'of the futures where it runs out, the middle one runs out when ' + younger + ' is ' + t.floorAge;
  const poor = isNum(t.worstAge) && t.worstAge < t.planToAge ? 'in a poor future (the worst 1 in 10) it runs out by the time ' + younger + ' is ' + t.worstAge
    : 'even in a poor future (the worst 1 in 10) it lasts until ' + younger + ' is ' + t.planToAge;
  out.push(cap(middle) + '; ' + poor + '.');
  if (t.left && isNum(t.left.typical)) out.push('Typically left when ' + younger + ' is ' + t.planToAge + ': ' + pounds(t.left.typical) + ', in today’s money.');
  return out;
}

/** One sentence that reads the three figures side by side. */
export function sideBySideWords(view, res) {
  const N = namesFor(view);
  const fig = (x) => (x && isNum(x.chance) ? futuresOf(x.chance) : TOGETHER_WORDS.notWorked);
  const t = res.together;
  return 'Side by side: ' + N.label('a') + ' alone, ' + fig(res.alone.a) + '; ' + N.label('b') + ' alone, ' + fig(res.alone.b) + '; together, ' + (t && !t.reason ? fig(t) : TOGETHER_WORDS.notWorked) + '.';
}

/**
 * Said under "Side by side" when a plan's own figure is counted to a fixed age (its own test's reading) while together is
 * counted by how long either lives: the three are then not like for like. '' when all are counted alike.
 */
export function basisWords(view, res) {
  const t = res && res.together;
  if (!t || t.reason || !isNum(t.weighted)) return '';
  const N = namesFor(view);
  const fixed = ['a', 'b'].filter((k) => { const x = res.alone && res.alone[k]; return !!x && isNum(x.chance) && !x.weighted && isNum(x.planToAge); });
  if (!fixed.length) return '';
  const said = fixed.map((k) => N.pos(k) + ' own figure counts every future to ' + res.alone[k].planToAge).join(' and ');
  return 'These are not counted alike: ' + said + ', as ' + (fixed.length > 1 ? 'each' : 'that') + ' plan’s own test does, while together counts how long either of you lives.';
}

/**
 * What the together run assumes for the years between the two stops, read from the run (keep/planPath.js coupleCaseOf:
 * each plan pays its own part from its own pots on its own clock; a plan still saving grows by what goes in, future by
 * future, and draws nothing before its stop; a plan that runs out before the other draws ends the household there, as
 * nothing pays its part yet; once both draw, the other's money pays a part that cannot be paid; each plan's own spending).
 */
export function assumesWords(view) {
  const N = namesFor(view);
  const P = view.people;
  const out = [];
  if (view.firstStop === 'same') {
    out.push('Until you both stop, in ' + taxYearLabel(P.a.firstTaxYear) + ', each of you keeps paying in and nothing is drawn; in every future, each pension grows by what goes in and by what markets do in that future.');
    out.push('From then, each plan pays its own spending from its own pots and its own income. When one plan’s money runs out, the other’s pays that spending too, and the money runs out when what is left cannot pay for you both.');
  } else {
    const f = view.firstStop, s = f === 'a' ? 'b' : 'a';
    if (P[f].saving) {
      out.push('Until ' + N.subj(f, 'stops', 'stop') + ', in ' + taxYearLabel(P[f].firstTaxYear) + ', you both keep paying in and nothing is taken out.');
      out.push('From then, ' + N.subj(f, 'draws', 'draw') + ', paying ' + N.pos(f) + ' own spending from ' + N.pos(f) + ' own pots and income.');
    } else out.push(cap(N.subj(f, 'draws', 'draw')) + ' from now, paying ' + N.pos(f) + ' own spending from ' + N.pos(f) + ' own pots and income.');
    out.push('Until ' + N.subj(s, 'stops', 'stop') + ', in ' + taxYearLabel(P[s].firstTaxYear) + ', ' + N.subj(s, 'keeps', 'keep') + ' paying in and nothing is taken out; in every future, ' + N.pos(s) + ' pension grows by what goes in and by what markets do in that future. '
      + cap(N.pos(s)) + ' pay is not counted towards ' + N.pos(f) + ' spending, so if ' + N.pos(f) + ' money runs out before then, the household’s money counts as run out.');
    out.push('Once you both draw, when one plan’s money runs out the other’s pays that spending too, and the money runs out when what is left cannot pay for you both.');
  }
  out.push('Both plans’ spending is counted for as long as either of you lives, which is longer than one life: for that reason alone, together can come out a little lower than each plan on its own.');
  out.push('Each plan spends what it says, year by year' + (view.needKept != null ? ', not the ' + pounds(view.needKept) + ' a year kept for the two of you on this tab: the household check runs at that amount, so its figure is not this one.' : '; with no amount kept for the two of you, the household check gives this same figure.'));
  return out;
}

/** Why together is not worked out (the household run's reason). */
export function reasonWords(view, reason) {
  const N = namesFor(view);
  if (reason === 'notSameStart') return 'Together is not worked out here: the two plans do not count this tax year alike (one is read from a year already gone), so they cannot be put on one calendar. Each plan alone is above.';
  const k = view.people.a.way !== 'pots-and-valves' ? 'a' : view.people.b.way !== 'pots-and-valves' ? 'b' : null;
  const way = k ? (WAY.names[view.people[k].way] || view.people[k].way) : null;
  return 'Together is not worked out here: it is worked out only when both plans draw by Pots & Valves' + (k ? ', and ' + N.pos(k) + ' plan draws by ' + way : '') + '. Each plan alone is above.';
}

const p = (text, attrs = '', style = '') => '<p' + attrs + ' style="margin:6px 0 0;' + style + '">' + esc(text) + '</p>';

export function figuresHtml(view, res) {
  if (!res || !res.ok) return '<div class="alert alert-warning">' + esc(TOGETHER_WORDS.failed) + '</div>';
  let html = '<div data-testid="hhTogetherAlone">' + p(aloneLineWords(view, res.alone.a, 'a'), ' data-who="a"') + p(aloneLineWords(view, res.alone.b, 'b'), ' data-who="b"') + '</div>';
  const t = res.together;
  if (!t || t.reason) return html + '<p class="hint" data-testid="hhTogetherWhyNot" style="margin:8px 0 0;">' + esc(reasonWords(view, t && t.reason)) + '</p>';
  html += '<div data-testid="hhTogetherFigure" data-chance="' + esc(t.chance) + '" style="margin-top:8px;">' + togetherWords(t).map((s, i) => p(s, '', i === 0 ? 'font-weight:600;' : '')).join('') + '</div>';
  html += p(sideBySideWords(view, res), ' data-testid="hhTogetherSide"');
  const basis = basisWords(view, res);
  if (basis) html += '<p class="hint" data-testid="hhTogetherBasis" style="margin:4px 0 0;">' + esc(basis) + '</p>';
  html += '<div class="hint" data-testid="hhTogetherAssumes" style="margin-top:8px;"><strong>How the two are read together.</strong> ' + assumesWords(view).map(esc).join(' ') + '</div>';
  return html;
}

/** A row of "What would change it" in words. */
export function changeRowWords(view, r) {
  const N = namesFor(view);
  if (r.id === 'stopLater') return cap(N.subj(r.who, 'stops', 'stop')) + ' a year later' + (isNum(r.stopAge) ? ', at ' + r.stopAge : '');
  if (r.id === 'payMore') return cap(N.subj(r.who, 'pays', 'pay')) + ' in ' + pounds(r.monthly) + ' a month more';
  if (r.id === 'spendLess') return 'You both spend ' + Math.round((r.share || 0.1) * 100) + '% less';
  return '';
}

export function changesHtml(view, res) {
  if (!res || !res.ok) return '<div class="alert alert-warning">' + esc(res && res.reason ? reasonWords(view, res.reason) : TOGETHER_WORDS.failed) + '</div>';
  const row = (label, x, id) => '<tr' + (id ? ' data-change="' + esc(id) + '"' : ' data-change="base"') + '><td>' + esc(label) + '</td><td>' + esc(x.failed ? TOGETHER_WORDS.notWorked : futuresOf(x.chance)) + '</td></tr>';
  const rows = [row('As the plans are', res.base, null), ...res.rows.map((r) => row(changeRowWords(view, r), r, r.id + (r.who ? '.' + r.who : '')))].join('');
  return '<div style="overflow-x:auto;"><table data-testid="hhTogetherChangesTable"><thead><tr><th style="text-transform:none;">One change</th><th style="text-transform:none;">How sure, counting how long either of you lives</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    + '<p class="hint" style="margin:4px 0 0;">' + esc(TOGETHER_WORDS.changesNote) + '</p>';
}

/** "What would be enough together" in words. */
export function enoughWords(view, res) {
  const N = namesFor(view);
  const lv = levelPhrase(res.base.level);
  const out = [];
  const q = res.payIn || {};
  if (q.already) out.push('As the plans are, the household already reaches ' + lv + ': nothing more is needed going in.');
  else if (q.none) out.push('Nothing goes into either pension now, so there are no shares to keep: the least more a month is not worked out.');
  else if (q.reach === false) out.push('Even ' + pounds(q.most) + ' a month more going in, shared as you pay in now, does not bring the household to ' + lv + '.');
  else if (isNum(q.extra)) {
    const parts = (q.parts || []).map((x) => (x.who === 'a' && !N.people ? 'yours ' : x.who === 'b' && !N.people ? 'your partner’s ' : N.label(x.who) + '’s ') + pounds(x.extra)).join(' and ');
    out.push(pounds(q.extra) + ' a month more going into your pensions, shared as you pay in now (' + parts + ' a month), brings the household to ' + lv + ': the money lasts in ' + futuresOf(q.chance) + '.');
  }
  for (const s of res.stops || []) {
    if (s.failed) { out.push(cap(N.pos(s.who)) + ' earliest stop: ' + TOGETHER_WORDS.notWorked + '.'); continue; }
    if (s.reach === false) { out.push('No stop for ' + N.label(s.who) + ' up to ' + s.most + ' brings the household to ' + lv + ' on its own.'); continue; }
    const when = ' (in ' + taxYearLabel(s.taxYear) + ')';
    if (s.earliest < s.stopAge) out.push(cap(N.subj(s.who, 'could', 'could')) + ' stop as early as ' + s.earliest + when + ' with the household still at ' + lv + ': the money lasts in ' + futuresOf(s.chance) + '.');
    else if (s.earliest === s.stopAge) out.push('Stopping at ' + s.stopAge + ', as planned, is the earliest ' + N.label(s.who) + ' could stop with the household at ' + lv + '.');
    else out.push('For the household to reach ' + lv + ' with no other change, ' + N.subj(s.who, 'would', 'would') + ' stop at ' + s.earliest + when + ' rather than ' + s.stopAge + ': the money lasts in ' + futuresOf(s.chance) + '.');
  }
  return out;
}

export function enoughHtml(view, res) {
  if (!res || !res.ok) return '<div class="alert alert-warning">' + esc(res && res.reason ? reasonWords(view, res.reason) : TOGETHER_WORDS.failed) + '</div>';
  return '<div data-testid="hhTogetherEnoughText">' + enoughWords(view, res).map((s) => p(s)).join('') + '</div><p class="hint" style="margin:4px 0 0;">' + esc(TOGETHER_WORDS.enoughNote) + '</p>';
}

const button = (label, handler, testid) => '<button type="button" class="risk-btn" style="margin-top:10px;" data-testid="' + testid + '" data-on-click="' + handler + '">' + esc(label) + '</button>';

/**
 * The whole section. `kept`: { figures, changes, enough } — each a worker result kept while the page is open, or null;
 * `canTogether`: false when a plan draws by a way the household run does not read (no "What would change it" then).
 */
export function sectionHtml(view, kept = {}) {
  const W = TOGETHER_WORDS;
  const both = view.people.a.saving && view.people.b.saving;
  const k = kept || {};
  const canTogether = view.people.a.way === 'pots-and-valves' && view.people.b.way === 'pots-and-valves';
  return '<div class="settings-section" id="hhTogetherSection" data-testid="hhTogether">'
    + '<div class="section-title">' + esc(W.title) + '</div>'
    + '<p style="font-size:13px;margin:0;">' + esc(both ? W.bothSaving : W.oneSaving) + ' ' + esc(W.pressed) + '</p>'
    + yearsTableHtml(view)
    + button(W.work, 'workSavingTogether()', 'hhTogetherWork')
    + '<div id="hhTogetherFigures" style="margin-top:8px;" aria-live="polite">' + (k.figures ? figuresHtml(view, k.figures) : '') + '</div>'
    + (canTogether
      ? button(W.changes, 'workSavingTogetherChanges()', 'hhTogetherChanges')
        + '<div id="hhTogetherChangesOut" style="margin-top:8px;" aria-live="polite">' + (k.changes ? changesHtml(view, k.changes) : '') + '</div>'
        + button(W.enough, 'workSavingTogetherEnough()', 'hhTogetherEnough')
        + '<div id="hhTogetherEnoughOut" style="margin-top:8px;" aria-live="polite">' + (k.enough ? enoughHtml(view, k.enough) : '') + '</div>'
      : '')
    + '</div>';
}

/** "Working it out… (2 of 5)" */
export const workingHtml = (pr) => '<div class="loading" role="status"><div class="spinner"></div>' + esc(TOGETHER_WORDS.working + (pr && pr.n ? ' (' + Math.min(pr.n, (pr.i || 0) + 1) + ' of ' + pr.n + ')' : '')) + '</div>';

/** The Saving tab's line (see the header). */
export function savingTabLineHtml() {
  return '<p class="hint" data-testid="ac.together" style="margin:10px 0 0;">' + esc(TOGETHER_WORDS.savingTab) + ' <button type="button" class="risk-btn" style="padding:2px 10px;" data-testid="ac.together.open" data-on-click="openSavingTogether()">' + esc(TOGETHER_WORDS.savingTabButton) + '</button></p>';
}

/**
 * The four numbers on the page (7.16.0): the words and the HTML of the Saving tab's block and of every quick question's
 * answer. Pure: strings only, from the `fourNumbers` job's result (src/answers/plan/fourNumbers.js). Every answer is one
 * sentence a person can act on, its range beside it, and the assumptions under it; then what would change it.
 *
 *   ASK_WORDS                       the five questions, as the person asks them
 *   LEVEL_WORDS                     Careful, Balanced, Bold with the futures in 20 each one asks for
 *   answerWords(answer)             → { lead, range: string[], assumed: string[] }: the answer in words
 *   leverWords(lever, answer)       → one line of "What matters most"
 *   answerHtml(answer, levers)      → the answer block (levers: null while they are worked out)
 *   numbersFormHtml(saved, o)       → the boxes, the five choices and "Work it out" (prefix `o.prefix` for ids)
 *   answerText(answer, levers)      → the answer as plain text (Copy as text)
 */
import { in20 } from '../answers/plan/fourNumbers.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pounds = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
/** A pot to the nearest £1,000 (to £100 under £10,000): a range is never said to the pound. */
const potWords = (v) => { const a = Math.abs(+v || 0); const step = a < 10000 ? 100 : 1000; return '£' + (Math.round(a / step) * step).toLocaleString('en-GB'); };
const pct = (w) => (isNum(w) ? Math.round(w * 1000) / 10 + '%' : '');

export const ASK_WORDS = Object.freeze({
  payIn: 'How much must I pay in?',
  stop: 'When can I stop?',
  spend: 'What could I spend?',
  lasts: 'How long would it last?',
  chance: 'What are my chances?'
});
export const ASK_ORDER = Object.freeze(['payIn', 'stop', 'spend', 'lasts', 'chance']);
export const LEVEL_WORDS = Object.freeze({
  careful: { name: 'Careful', need: 19 },
  balanced: { name: 'Balanced', need: 18 },
  bold: { name: 'Bold', need: 14 }
});
export const LEVER_WORDS = Object.freeze({
  oneMoreYear: 'One more year of work',
  payMore: '£100 a month more paid in',
  lowerCharges: 'Charges half a point lower',
  spendLess: '10% less spending',
  statePensionLater: 'State Pension a year later'
});

/** "18 futures of 20" from a chance (never rounded up past a level). */
export const futuresWords = (w) => (!isNum(w) ? 'not worked out' : in20(w) === 0 ? 'fewer than 1 future of 20' : in20(w) + (in20(w) === 1 ? ' future' : ' futures') + ' of 20');
const levelPhrase = (level) => { const L = LEVEL_WORDS[level] || LEVEL_WORDS.balanced; return L.name + ' (' + L.need + ' futures of 20)'; };

/** The numbers an answer was worked on, in a short phrase: "stopping at 60, spending £2,000 a month to 95". */
function setPhrase(n, { stop = true, spend = true, payIn = true } = {}) {
  const parts = [];
  if (stop && isNum(n.stopAge)) parts.push((n.stopAge <= n.ageNow ? 'stopping now' : 'stopping at ' + n.stopAge));
  // (a plan whose spending changes later: the amount it starts at, the later amounts in proportion)
  if (spend && isNum(n.spend)) parts.push('spending ' + pounds(n.spend) + ' a month' + (n.steps ? ' at first' + (isNum(n.endAge) ? ' (later amounts in proportion, to ' + n.endAge + ')' : ' (later amounts in proportion)') : isNum(n.endAge) ? ' to ' + n.endAge : ''));
  else if (isNum(n.endAge)) parts.push('to ' + n.endAge);
  if (payIn && isNum(n.payIn) && !(isNum(n.stopAge) && n.stopAge <= n.ageNow)) parts.push('paying in ' + pounds(n.payIn) + ' a month');
  return parts.join(', ');
}
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * "Your number" (7.16.0): the pension that would be enough when you stop, at the three levels, in plain terms: so many
 * times a year's spending, and the starting rate that is (a year's spending ÷ the pot). With your State Pension counted
 * from its age; without it beside, when worked out (one person's plan). [] when B did not run (stopped already).
 */
export function yourNumberWords(a) {
  const b = (a && a.b) || {};
  const n = (a && a.numbers) || {};
  const P = b.pots;
  if (!P || !isNum(P[a.level]) || !(P[a.level] > 0) || !(n.spend > 0)) return [];
  const yearly = n.spend * 12;
  // plain terms: so many times a year's spending, and the starting rate that is (a year's spending ÷ the pot) — said of the
  // pot that pays it all (without a State Pension), where the two say what they seem to
  const plain = (pot) => Math.round(pot / yearly) + (n.steps ? ' times your first year\'s spending' : ' times a year\'s spending') + ', a starting rate of ' + Math.round((yearly / pot) * 1000) / 10 + '% a year';
  const W = a.withoutStatePension && a.withoutStatePension.pots;
  const here = P[a.level];
  const others = LEVELS_ORDER.filter((k) => k !== a.level && isNum(P[k])).map((k) => potWords(P[k]) + ' at ' + LEVEL_WORDS[k].name);
  const head = 'To spend ' + pounds(n.spend) + ' a month' + (n.steps ? ' at first (your later amounts in proportion)' : '') + ' from ' + n.stopAge + (isNum(n.endAge) ? ' to ' + n.endAge : '') + ', your pension when you stop would need to be about ' + potWords(here) + ' at ' + LEVEL_WORDS[a.level].name;
  if (W && isNum(W[a.level])) {
    return [head + (others.length ? ' (' + others.join(', ') + ')' : '') + ', with your State Pension paying its part from its age.',
      'Without a State Pension it would be about ' + potWords(W[a.level]) + ': ' + plain(W[a.level]) + '.'];
  }
  return [head + ': ' + plain(here) + '.' + (others.length ? ' ' + cap(others.join(', ')) + '.' : ''), 'That counts any State Pension from its age.'];
}
const LEVELS_ORDER = ['careful', 'balanced', 'bold'];

/** The answer in words: the lead sentence, the range beside it, the assumptions under it. */
export function answerWords(a) {
  if (!a) return { lead: '', range: [], assumed: [] };
  const n = a.numbers || {};
  const b = a.b || {};
  const lv = levelPhrase(a.level);
  let lead = '';
  if (a.status === 'invalid') lead = 'These figures cannot be worked out as they stand: check the ages and amounts.';
  else if (a.ask === 'payIn') {
    if (!a.payIn) lead = 'Paying in alone does not get there at ' + lv + ': even the most we try (£10,000 a month) falls short. A later stop or less spending can.';
    else if (a.payIn.anyway) lead = 'What comes in anyway covers it: ' + cap(setPhrase(n, { payIn: false })) + ' lasts at ' + lv + ' with nothing more paid in.';
    else {
      lead = 'You can get there by paying in ' + pounds(a.payIn.total) + ' a month: ' + setPhrase(n, { payIn: false }) + ', at ' + lv + '.';
      if (a.payIn.savingsIn > 0) lead += ' That is ' + pounds(a.payIn.pension) + ' into your pension and ' + pounds(a.payIn.savingsIn) + ' into ISAs and savings.';
      if (isNum(a.payIn.takeHome) && a.payIn.takeHome > 0 && a.payIn.takeHome < a.payIn.pension) lead += ' Of the pension part, about ' + pounds(a.payIn.takeHome) + ' comes from your take-home pay; tax relief and your employer add the rest.';
    }
  } else if (a.ask === 'stop') {
    lead = a.stop && isNum(a.stop.age)
      ? 'You can stop at ' + a.stop.age + ' in ' + futuresWords(a.stop.chance) + ', ' + setPhrase(n, { stop: false }) + '.'
      : 'No age up to 75 reaches ' + lv + ' with these figures. Paying in more or spending less can bring one in.';
  } else if (a.ask === 'spend') {
    lead = a.spend && a.spend.monthly > 0
      ? 'You could spend ' + pounds(a.spend.monthly) + ' a month after tax' + (n.steps ? ' at first, with your later amounts kept in proportion' : '') + ', ' + setPhrase(n, { spend: false }) + ', at ' + lv + '.'
      : 'At ' + lv + ' these figures leave nothing to spend from your own pots: what comes in anyway is what there is.';
  } else if (a.ask === 'lasts') {
    const L = a.lasts || {};
    const what = cap(setPhrase(n)) + ': ';
    if (L.none) lead = what + 'the money lasted to ' + (L.endAge || n.endAge) + ' in every future we tried.';
    else if (isNum(L.typical) && L.worstLasts) lead = what + 'even in the poorest 1 in 10 futures it lasts' + (isNum(L.endAge || n.endAge) ? ' to ' + (L.endAge || n.endAge) : ' as long as the plan runs') + '; the few futures that run short run out at about ' + L.typical + ' (the middle of them).';
    else if (isNum(L.typical) && isNum(L.worst)) lead = what + 'in the poorest 1 in 10 futures the money runs out by ' + L.worst + '; of all the futures that run short, the middle one runs out at ' + L.typical + '.';
    else if (isNum(L.worst)) lead = what + 'in the worst 1 in 10 futures the money runs out at ' + L.worst + '.';
    else lead = what + 'when it runs out was not worked out.';
  } else {
    lead = cap(setPhrase(n)) + ': the money lasts in ' + futuresWords(b.chance) + '.';
  }
  const range = [];
  const chanceText = (w) => pct(w) + ' of the futures we tried (' + futuresWords(w) + '), counted by how long people live';
  const asks = LEVEL_WORDS[a.level].name + ' asks for ' + LEVEL_WORDS[a.level].need + ' of 20.';
  if (isNum(b.chance) && a.ask === 'payIn') range.push('Paying in ' + pounds(n.payIn) + ' a month, as now, it lasts in ' + chanceText(b.chance) + '. ' + asks);
  else if (isNum(b.chance) && a.ask === 'spend') range.push('Spending ' + pounds(n.spend) + ' a month' + (n.steps ? ' at first' : '') + ', as your figures say now, it lasts in ' + chanceText(b.chance) + '. ' + asks);
  else if (isNum(b.chance) && a.ask !== 'stop') range.push('The chance at these figures: ' + chanceText(b.chance) + '. ' + asks);
  if (a.ask === 'stop' && a.stop && isNum(a.stop.chance)) range.push('At ' + a.stop.age + ' the chance is ' + pct(a.stop.chance) + ', counted by how long people live.');
  const stoppedNow = isNum(n.stopAge) && isNum(n.ageNow) && n.stopAge <= n.ageNow;
  const pots = stoppedNow ? null : a.ask === 'payIn' && a.payIn && b.potAtStopNeeded ? b.potAtStopNeeded : b.potAtStop;
  if (pots && isNum(pots.middling)) range.push((a.ask === 'payIn' && pots === b.potAtStopNeeded ? 'Paying in ' + pounds(a.payIn.total) + ' a month, your pension when you stop' : 'Your pots when you stop') + ': about ' + potWords(pots.middling) + ' in a middling future, ' + potWords(pots.careful) + ' in a poor one (1 in 10) and ' + potWords(pots.good) + ' in a good one.');
  const assumed = ['Today\'s money, after tax. 1,000 futures from past markets, the same ones every time you ask.'];
  for (const t of (b.assumed || []).slice(0, 4)) assumed.push(t);
  return { lead, range, assumed };
}

/** One line of "What matters most": the change, the chance after it, and the ask's own figure where there is one. */
export function leverWords(l, a) {
  const name = LEVER_WORDS[l.id] || l.id;
  if (l.failed) return name + ': not worked out, as this plan\'s settings cannot take that change as they stand.';
  const at = l.id === 'oneMoreYear' && l.numbers && isNum(l.numbers.stopAge) ? ' (stopping at ' + l.numbers.stopAge + ')' : '';
  const moved = isNum(l.delta) ? (Math.abs(l.delta) < 0.0005 ? 'no change' : (l.delta > 0 ? 'up ' : 'down ') + Math.round(Math.abs(l.delta) * 1000) / 10 + (Math.round(Math.abs(l.delta) * 1000) / 10 === 1 ? ' point' : ' points')) : '';
  let figure = '';
  if (a && a.ask === 'payIn' && isNum(l.figure)) figure = '; the pension pay-in that gets there: ' + pounds(l.figure) + ' a month';
  if (a && a.ask === 'spend' && isNum(l.figure)) figure = '; you could spend ' + pounds(l.figure) + ' a month';
  if (a && a.ask === 'lasts' && l.figure) figure = l.figure.none ? '; it lasts in every future' : isNum(l.figure.worst) && !l.figure.worstLasts ? '; the worst 1 in 10 runs out at ' + l.figure.worst : '';
  return name + at + ': ' + futuresWords(l.chance) + (moved ? ' (' + moved + ')' : '') + figure + '.';
}

/** "One more year makes it 19." — the follow-on sentence, when one more year moves the futures in 20. */
export function oneMoreYearWords(a, levers) {
  const l = Array.isArray(levers) ? levers.find((x) => x.id === 'oneMoreYear') : null;
  const base = a && isNum(a.leversBase) ? a.leversBase : a && a.ask === 'stop' ? a.stop && a.stop.chance : a && a.b ? a.b.chance : null;
  if (!l || !isNum(base) || !isNum(l.chance) || !a || (a.ask !== 'chance' && a.ask !== 'stop')) return '';   // the chance's own asks: a worked pay-in or amount sits at the level already
  return in20(l.chance) > in20(base) ? 'One more year makes it ' + in20(l.chance) + '.' : '';
}

/** "Working out what each change would do… (2 of 5)": the list's own progress, so the page never looks stuck. */
export const leversWorkingWords = (pr) => 'Working out what each change would do…' + (pr && isNum(pr.i) && isNum(pr.n) && pr.n > 0 ? ' (' + Math.min(pr.n, pr.i + 1) + ' of ' + pr.n + ')' : '');

/**
 * When no change on its own moves the answer (or it stays under 1 future of 20 before and after), the list says
 * nothing a person can use: one sentence instead, pointing at the two asks that do answer it. '' when the list says something.
 */
export function nothingMovesWords(a, levers, { quick = false } = {}) {
  if (!a || !Array.isArray(levers) || !levers.length) return '';
  const worked = levers.filter((l) => !l.failed && isNum(l.chance));
  if (!worked.length) return '';
  const base = a && isNum(a.leversBase) ? a.leversBase : a.ask === 'stop' ? a.stop && a.stop.chance : a.b ? a.b.chance : null;
  const still = worked.every((l) => isNum(l.delta) && Math.abs(l.delta) < 0.0005);
  const under = isNum(base) && in20(base) === 0 && worked.every((l) => in20(l.chance) === 0);
  if (!still && !under) return '';
  const two = quick ? '"How much should I be paying in?" and "When can I stop?"' : '"How much must I pay in?" and "When can I stop?"';
  return 'None of these changes on its own gets there. ' + two + (quick ? ', the quick questions below,' : '') + ' work out what would.';
}

export function answerHtml(a, levers = null, { prefix = 'fn', useButton = false, openPlan = false, quick = false, progress = null, leversFailed = false } = {}) {
  if (!a) return '';
  const w = answerWords(a);
  const more = oneMoreYearWords(a, levers);
  let html = '<div class="fn-answer" data-testid="' + prefix + 'Answer">'
    + '<p class="fn-lead" style="font-size:16px;font-weight:600;margin:0 0 6px;" data-testid="' + prefix + 'Lead">' + esc(w.lead) + (more ? ' ' + esc(more) : '') + '</p>'
    + w.range.map((r) => '<p class="hint" style="margin:2px 0;">' + esc(r) + '</p>').join('');
  if (a.ask === 'stop' && a.stop && Array.isArray(a.stop.rows) && a.stop.rows.length && isNum(a.stop.age)) {
    const rows = a.stop.rows.filter((r) => r.age >= a.stop.age - 3 && r.age <= a.stop.age + 4);
    // (a plan whose spending changes later: the ages' amount is the first one alone, not the shape, so it is left out)
    const spendCol = !(a.numbers && a.numbers.steps);
    if (rows.length) {
      html += '<div style="overflow-x:auto;margin-top:6px;"><table class="rv-table" data-testid="' + prefix + 'Ages"><thead><tr><th>Stop at</th><th>Chance</th>' + (spendCol ? '<th>£ a month you could spend</th>' : '') + '</tr></thead><tbody>'
        + rows.map((r) => '<tr' + (r.age === a.stop.age ? ' style="font-weight:700"' : '') + '><td>' + r.age + (r.age === a.stop.age ? ' (the answer)' : '') + '</td><td>' + esc(isNum(r.chance) ? futuresWords(r.chance) : '') + '</td>' + (spendCol ? '<td>' + (isNum(r.monthly) ? pounds(r.monthly) : '') + '</td>' : '') + '</tr>').join('')
        + '</tbody></table></div><p class="hint" style="margin:2px 0;">Each age as "When could I retire?" works it out; the answer above is checked again on the same figures as every other answer here.</p>';
    }
  }
  const yn = yourNumberWords(a);
  if (yn.length) html += '<div class="fn-number" style="margin-top:10px;" data-testid="' + prefix + 'Number"><div class="section-title" style="font-size:14px;">Your number</div>' + yn.map((t) => '<p class="hint" style="margin:2px 0;">' + esc(t) + '</p>').join('') + '</div>';
  html += '<details style="margin-top:6px;"><summary class="hint">What this assumes</summary><ul class="hint" style="margin:4px 0 0 18px;padding:0;">' + w.assumed.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul></details>';
  html += '<div class="fn-levers" style="margin-top:10px;" data-testid="' + prefix + 'Levers"><div class="section-title" style="font-size:14px;">What matters most</div>';
  const none = nothingMovesWords(a, levers, { quick });
  if (levers === null) html += '<p class="hint" role="status" id="' + prefix + 'LeversStatus">' + esc(leversWorkingWords(progress)) + '</p>';
  else if (leversFailed) html += '<p class="hint">What each change would do could not be worked out on this plan\'s figures: its settings cannot take those changes as they stand.</p>';
  else if (!levers.length) html += '<p class="hint">' + (a.status === 'ok' ? 'Nothing to compare for these figures.' : 'Nothing to compare until there is an answer: try a later stop, more paid in or less spending.') + '</p>';
  else if (none) html += '<p class="hint" data-testid="' + prefix + 'NothingMoves">' + esc(none) + '</p>';
  else html += '<p class="hint" style="margin:0 0 4px;">The same answer after each change on its own, the biggest move first. Nothing here is saved.</p><ol style="margin:0 0 0 18px;padding:0;font-size:13px;line-height:1.6;">' + levers.map((l) => '<li>' + esc(leverWords(l, a)) + '</li>').join('') + '</ol>';
  html += '</div>';
  if (useButton) html += '<div class="row-flex" style="margin-top:10px;"><button type="button" data-testid="' + prefix + 'Use" data-on-click="useFourNumbers()">Use these in my plan</button><span class="hint" id="' + prefix + 'UseNote"></span></div>';
  if (openPlan) html += '<div class="row-flex" style="margin-top:10px;"><button type="button" data-testid="' + prefix + 'Open" id="' + prefix + 'Open">Open my plan</button><span class="hint">Makes a plan from these figures, the only thing here that does.</span></div>';
  return html + '</div>';
}

// ---- What if… (7.16.0) ------------------------------------------------------------------------------------------------

export const WHAT_IF_WORDS = Object.freeze({
  stopPayingIn: { button: 'Stop paying in now', head: 'If you stopped paying in now (yours, your employer\'s and into savings):' },
  payHalf: { button: 'Pay in half', head: 'If you paid in half as much (every part of it):' },
  oneMoreYear: { button: 'One more year', head: 'If you stopped a year later:' },
  statePensionLater: { button: 'State Pension a year later', head: 'If your State Pension started a year later:' },
  lumpNow: { button: 'A lump sum now', head: (r) => 'If you put ' + pounds(r.amount) + ' of your own into your pension now (it lands as ' + pounds(Math.round(r.amount * 1.25)) + ' with basic-rate tax added back):' },
  partTime: { button: 'Part-time after you stop', head: (r, n) => 'If you stopped full-time at ' + n.stopAge + ', then earned ' + pounds(r.yearly) + ' a year part-time (before tax) for ' + r.years + (r.years === 1 ? ' year' : ' years') + ':' }
});

/** The what-if buttons and their boxes, under an answer on the Saving tab. One press each; nothing saved. */
export function whatIfsHtml({ prefix = 'fn' } = {}) {
  const b = (id, extra = '') => '<button type="button" class="secondary" data-testid="' + prefix + 'WhatIf-' + id + '" data-on-click="whatIfFourNumbers(\'' + id + '\')">' + esc(WHAT_IF_WORDS[id].button) + '</button>' + extra;
  const box = (id, label, w = 110) => '<label class="hint" style="display:inline-flex;flex-direction:column;gap:2px;">' + esc(label) + '<input type="number" inputmode="numeric" id="' + prefix + id + '" data-testid="' + prefix + id + '" style="width:' + w + 'px;"></label>';
  return '<div class="fn-whatifs" style="margin-top:12px;" data-testid="' + prefix + 'WhatIfs"><div class="section-title" style="font-size:14px;">What if…</div>'
    + '<p class="hint" style="margin:0 0 6px;">The same answer on changed figures, one press each. Nothing here is saved.</p>'
    + '<div class="row-flex" style="flex-wrap:wrap;gap:8px;align-items:flex-end;">' + b('stopPayingIn') + b('payHalf') + b('oneMoreYear') + '</div>'
    + '<div class="row-flex" style="flex-wrap:wrap;gap:8px;align-items:flex-end;margin-top:8px;">' + box('WiLump', 'Lump sum (£)') + b('lumpNow') + '</div>'
    + '<div class="row-flex" style="flex-wrap:wrap;gap:8px;align-items:flex-end;margin-top:8px;">' + box('WiPtYearly', 'Part-time pay a year (£)') + box('WiPtYears', 'For how many years', 90) + b('partTime') + '</div>'
    + '<div id="' + prefix + 'WhatIfResult" style="margin-top:8px;" aria-live="polite"></div></div>';
}

/** One what-if's answer: its heading, the sentence and its range (no "what matters most", no write). */
export function whatIfResultHtml(r, { prefix = 'fn' } = {}) {
  if (!r) return '';
  if (r.status === 'notNow') return '<p class="hint">You have stopped already on these figures, so this does not apply.</p>';
  if (r.status === 'invalid' || !r.answer) return '<p class="hint">Type the amounts in the boxes beside it first.</p>';
  const W = WHAT_IF_WORDS[r.whatIf];
  const head = typeof W.head === 'function' ? W.head(r, r.answer.numbers || {}) : W.head;
  const w = answerWords(r.answer);
  return '<div class="fn-whatif-answer" data-testid="' + prefix + 'WhatIfAnswer" style="border-left:3px solid var(--accent);padding-left:10px;">'
    + '<p class="hint" style="margin:0 0 2px;font-weight:600;">' + esc(head) + '</p>'
    + '<p style="margin:0 0 4px;">' + esc(w.lead) + '</p>' + w.range.map((t) => '<p class="hint" style="margin:2px 0;">' + esc(t) + '</p>').join('') + '</div>';
}

/** What the answers here leave out (7.16.0), said on the page. */
export const NOT_MODELLED = 'Not counted here: Lifetime ISAs, carrying forward unused pension allowance from earlier years, and higher-rate relief claimed back through a tax return (the answers count what lands in your pension).';

/** The answer as plain text: the sentence, its range, what each change does. */
export function answerText(a, levers = null) {
  const w = answerWords(a);
  const more = oneMoreYearWords(a, levers);
  const lines = [ASK_WORDS[a.ask], w.lead + (more ? ' ' + more : ''), ...w.range];
  if (Array.isArray(levers) && levers.length) { lines.push('', 'What matters most:'); levers.forEach((l, i) => lines.push((i + 1) + '. ' + leverWords(l, a))); }
  lines.push('', ...w.assumed);
  return lines.join('\n');
}

/**
 * The boxes: stop at, spend a month, until age, pay in a month, how sure; the five choices; "Work it out". `saved` is
 * numbersOf's; `o.ask` the choice pressed; `o.prefix` the ids' prefix; `o.onWork` the handler's name.
 */
export function numbersFormHtml(saved, { prefix = 'fn', ask = 'chance', onWork = 'workFourNumbers()' } = {}) {
  const s = saved || {};
  const box = (id, label, value, attrs = '') => '<label class="hint" style="display:flex;flex-direction:column;gap:2px;min-width:120px;">' + esc(label)
    + '<input type="number" inputmode="numeric" id="' + prefix + id + '" data-testid="' + prefix + id + '" value="' + esc(isNum(value) ? Math.round(value * 100) / 100 : '') + '" style="width:130px;"' + attrs + '></label>';
  const lv = ['careful', 'balanced', 'bold'].map((k) => '<option value="' + k + '"' + ((s.level || 'balanced') === k ? ' selected' : '') + '>' + LEVEL_WORDS[k].name + ' (' + LEVEL_WORDS[k].need + ' of 20)</option>').join('');
  return '<div class="row-flex" style="flex-wrap:wrap;gap:10px;">'
    + box('StopAge', 'Stop at age', s.stopAge, ' min="18" max="75"')
    + box('Spend', 'Spend a month after tax (£)', s.spend, ' min="1" step="50"')
    + box('EndAge', 'Until age', s.endAge, ' min="75" max="105"')
    + box('PayIn', 'Pay in a month (£)', s.payIn, ' min="0" step="50"')
    + '<label class="hint" style="display:flex;flex-direction:column;gap:2px;">How sure<select id="' + prefix + 'Level" data-testid="' + prefix + 'Level">' + lv + '</select></label>'
    + '</div>'
    + '<p class="hint" style="margin:4px 0 0;">Pay in counts what lands in your pensions each month (yours with tax relief, and your employer\'s) and what goes into ISAs and savings. A change goes on your own pension payments; your employer\'s part stays as it is.</p>'
    + '<fieldset style="border:0;padding:0;margin:10px 0 0;"><legend class="hint" style="margin-bottom:4px;">Work out</legend><div class="row-flex" style="flex-wrap:wrap;gap:6px 14px;">'
    + ASK_ORDER.map((k) => '<label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;"><input type="radio" name="' + prefix + 'Ask" value="' + k + '" data-testid="' + prefix + 'Ask-' + k + '" style="width:auto;"' + (k === ask ? ' checked' : '') + '>' + esc(ASK_WORDS[k]) + '</label>').join('')
    + '</div></fieldset>'
    + '<div class="row-flex" style="margin-top:10px;"><button type="button" data-testid="' + prefix + 'Work" data-on-click="' + esc(onWork) + '">Work it out</button></div>';
}

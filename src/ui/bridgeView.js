/**
 * The bridge years drawn (7.17.0), from services/Bridge.js bridgeOfTimeline: each stretch before the State Pension with
 * what it needs and who pays; for the years the pension is still closed, what is on course to be outside it, the gap or
 * the surplus, and — still saving — how much a month more into ISAs or savings would close it; then the ways to cover
 * it, each with the plan's chance, none chosen (bridgeWaysHtml). Pure: HTML strings. Facts only: "you can", never
 * "you should".
 */
import { futuresWords } from './fourNumbersView.js';
import { stretchWords } from './lifeTimelineView.js';
import { rulesAsWords } from '../services/BeforeStop.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const gbp = (v) => '£' + Math.round(Math.abs(+v || 0)).toLocaleString('en-GB');
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const pct = (w) => (isNum(w) ? Math.round(w * 1000) / 10 + '%' : '');

/** Said once on the page (no product named). */
export const EIGHT_YEARS = 'Money needed within about eight years is commonly held in cash or index-linked gilts rather than shares, so a fall in markets just before it is spent does not cut it.';
/** The rule the closed years rest on, with the tax year it is true for. */
export const RELIEF_FACT = 'As the rules stand in 2026/27, money paid into a pension gets tax relief but cannot be taken before the pension opens; money paid into an ISA gets no relief going in, and can be taken at any age without tax.';
/** (7.32.0) The fact as read on `now`: in a later tax year the rules are said as they stood (BeforeStop.rulesAsWords). */
export const reliefFactAt = (now) => RELIEF_FACT.replace('As the rules stand in 2026/27', rulesAsWords(now));

/** The words of the closed years' figures (each sentence states its own numbers). */
export function bridgeNeedWords(B) {
  const N = B && B.need;
  if (!N) return [];
  const out = [];
  const gross = B.stretches.filter((st) => st.closed).reduce((t, st) => t + st.needAll, 0);
  out.push('To pay those years until your pension opens' + (isNum(B.openAge) ? ' at ' + B.openAge : '') + ', your plan needs ' + gbp(N.need) + ' in all from ISAs and savings, in today\'s money' + (gross > N.need + 1 ? ' (less than the ' + gbp(gross) + ' before tax above, as money taken from an ISA is not taxed)' : '') + '.');
  if (B.byLife) {
    out.push('On course to be in ISAs and savings when you stop, as your plan\'s saving has it: ' + gbp(N.have.middling) + ' in a middling case, ' + gbp(N.have.poor) + ' in a poor one (1 future in 10 does worse).');
    out.push(N.gap.middling > 0
      ? 'That leaves ISAs and savings short by ' + gbp(N.gap.middling) + ' in the middling case and ' + gbp(N.gap.poor) + ' in the poor one.'
      : N.gap.poor > 0 ? 'That is enough in the middling case (' + gbp(N.surplus.middling) + ' over), and short by ' + gbp(N.gap.poor) + ' in the poor one.'
        : 'That is enough in both: ' + gbp(N.surplus.poor) + ' over in the poor case, ' + gbp(N.surplus.middling) + ' in the middling one.');
    const m = N.monthly;
    const now = N.payIn.pension + N.payIn.outside;
    if (m && (N.gap.poor > 0 || N.gap.middling > 0)) {
      const of = now > 0 ? ' Of the ' + gbp(now) + ' a month going in now, ' + gbp(N.payIn.pension) + ' goes into your pension and ' + gbp(N.payIn.outside) + ' outside it.' : '';
      if (m.poor === null) out.push('No amount a month up to the saving test\'s limit would close the gap in 9 futures out of 10 before you stop.' + of);
      else out.push('About ' + gbp(m.poor) + ' a month more into ISAs or savings from now would close it in 9 futures out of 10' + (isNum(m.middling) && m.middling !== m.poor ? ', ' + gbp(m.middling) + ' in half of them' : '') + '.' + ownWords(N.payIn, m.poor) + of);
    }
  } else {
    out.push('In ISAs and savings at the start, as your plan has it: ' + gbp(N.have.middling) + '. ' + (N.gap.middling > 0 ? 'That leaves ISAs and savings short by ' + gbp(N.gap.middling) + ', so your plan cuts some of those years\' income.' : 'That is enough, with ' + gbp(N.surplus.middling) + ' over.'));
  }
  return out;
}

/**
 * Where the extra a month could come from: the part of the pension's pay-in that is the person's own (never the employer's)
 * covers it, part of it, or none; said only when the person's own pay-in is known.
 */
export function ownWords(payIn, monthly) {
  const own = payIn && payIn.own != null ? +payIn.own : null;
  if (own == null || !(monthly > 0)) return '';
  if (own >= monthly) return ' You pay ' + gbp(own) + ' a month into your pension from your own pay, so that money could come out of it.';
  if (own > 0) return ' You pay ' + gbp(own) + ' a month into your pension from your own pay: that could cover ' + gbp(own) + ' of it, and the rest would be new money.';
  return payIn.pension > 0 ? ' None of what goes into your pension comes from your own pay, so it would be new money.' : ' It would be new money.';
}

/** The section: the stretches before the State Pension, the closed years' figures, the facts, and the ways (saving plans). */
export function bridgeHtml(B, T, { now = new Date() } = {}) {
  if (!B) return '';
  let h = '<div class="settings-section" id="mvBridge" data-testid="bridgeYears"><div class="section-title">The years before your State Pension</div>';
  if (B.none) {
    h += '<p class="hint">' + esc(isNum(B.spAge) && isNum(B.stopAge) && B.stopAge >= B.spAge ? 'Your plan has no years to pay before your State Pension: it has started by the time you stop.' : 'Your plan has no years to pay before your State Pension starts.') + '</p></div>';
    return h;
  }
  h += '<p class="hint">The years ' + (B.saving ? 'from when you stop' : 'from today') + ' to when your State Pension starts: what they need, and who pays. Before tax unless said, today\'s money, as your plan stands.</p>';
  h += '<ul style="margin:0 0 8px 20px;padding:0;">' + B.stretches.map((st) => '<li>' + esc(stretchWords(st, T.stretches.indexOf(st), T)) + '</li>').join('') + '</ul>';
  const words = bridgeNeedWords(B);
  if (words.length) h += words.map((t) => '<p style="margin:4px 0;">' + esc(t) + '</p>').join('');
  if (B.need) h += '<p class="hint">' + esc(reliefFactAt(now)) + '</p>';
  h += '<p class="hint">' + esc(EIGHT_YEARS) + '</p>';
  if (B.saving && B.need) {
    h += '<div style="margin-top:10px;" data-testid="bridgeWays"><div class="section-title" style="font-size:14px;">Ways to cover these years</div>'
      + '<p class="hint" style="margin:0 0 6px;">Each tried on your plan as it is, with only that one thing changed: the chance your whole plan lasts, counted by how long people live. None is chosen and nothing is saved.</p>'
      + '<div class="row-flex" style="flex-wrap:wrap;gap:8px;align-items:flex-end;">'
      + '<label class="hint" style="display:inline-flex;flex-direction:column;gap:2px;">Part-time pay a year, before tax (£), for the years until your pension opens<input type="number" inputmode="numeric" id="bwPartTime" data-testid="bwPartTime" style="width:140px;"></label>'
      + '<button type="button" class="secondary" data-testid="bwTry" data-on-click="tryBridgeWays()">Try the ways</button></div>'
      + '<div id="bwResult" style="margin-top:8px;" aria-live="polite"></div></div>';
  } else if (!B.saving) {
    h += '<p class="hint">The choices that move these figures, each with what it does to your plan, are on the Review.</p>';
  }
  return h + '</div>';
}

/** One way's words. */
export function wayWords(id, r, B, typed = {}) {
  const head = {
    asPlanned: 'Your plan as it stands',
    oneMoreYear: 'Stopping a year later' + (isNum(B.stopAge) ? ', at ' + (B.stopAge + 1) : ''),
    partTime: 'Earning ' + gbp(typed.partTime) + ' a year part-time (before tax) for ' + (B.bridgeYears === 1 ? 'one year' : B.bridgeYears + ' years') + ' after you stop',
    spendLessUntilOpen: 'Spending less until your pension opens: each year\'s income 10% lower before tax' + (isNum(B.openAge) ? ' until ' + B.openAge : '') + ', then as planned',
    statePensionLater: 'Your State Pension starting a year later than your plan says (the same amount)'
  }[id] || id;
  if (!r || r.failed) return head + ': could not be worked out on this plan.';
  if (r.none) return head + ': your plan has no State Pension to move.';
  return head + ': ' + futuresWords(r.chance) + ' (' + pct(r.chance) + ').';
}

/** The ways' answers: one line each, in order, none marked. */
export function bridgeWaysHtml(rows, B, typed = {}) {
  if (!Array.isArray(rows) || !rows.length) return '';
  const missing = !(typed.partTime > 0) ? '<p class="hint" style="margin:4px 0 0;">Type a part-time pay a year above to try part-time work until your pension opens too.</p>' : '';
  return '<ul data-testid="bwRows" style="margin:0 0 0 20px;padding:0;">' + rows.map((x) => '<li data-way="' + esc(x.id) + '">' + esc(wayWords(x.id, x, B, typed)) + '</li>').join('') + '</ul>' + missing;
}

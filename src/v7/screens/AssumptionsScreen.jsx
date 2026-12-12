/**
 * "Assumptions and data" (research/v7/road-to-7.md step 11b, the ledger's strat.assumptions): the planner's Strategies →
 * Assumptions & data page in the preview — where every figure comes from, section by section, from the facts the effect
 * loads (effects/assumptions.js → services/AssumptionsFacts.js, the same tables the engines use). Draws only: no figure is
 * worked out here. Linked from the foot of every page.
 */
import { fill } from '../components/index.js';
import { assumptionsView } from '../state/select.js';
import { ASSUMPTIONS as W } from '../copy/assumptions.js';

const pc = (v, d = 1) => (Number.isFinite(+v) ? (+v * 100).toFixed(d) : '—');
const whole = (n) => String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** '2026-05-15' → '15 May 2026'. */
const dayWords = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : '—'; };

/** One row of a section: the name, the figure, the note. */
function Row({ id, row, slots }) {
  return (
    <div class="assump-row" data-row={id}>
      <div class="assump-name">{row.name}</div>
      <div class="assump-value">{fill(row.value, slots)}</div>
      {row.note && <div class="note assump-note">{fill(row.note, slots)}</div>}
    </div>
  );
}

function Section({ id, title, children, open = false }) {
  return (
    <details class="assump-section" data-section={id} data-testid={`assumptions.${id}`} open={open}>
      <summary><h2>{title}</h2></summary>
      <div class="assump-rows">{children}</div>
    </details>
  );
}

export function AssumptionsScreen(state) {
  const V = assumptionsView(state);
  const F = V.facts;
  const S = W.sections;
  let body = null;
  if (F) {
    const sh = F.shares, pr = F.prices, fu = F.futures, cu = F.cuts, t = F.tax, l = F.ladder;
    const shares = { from: sh.from, to: sh.to, years: sh.years, adjustment: String(sh.adjustment), nominal: pc(sh.nominal, 2), real: pc(sh.real, 2), worstYear: sh.worstYear, worst: pc(sh.worst), bestYear: sh.bestYear, best: pc(sh.best), charges: String(F.charges) };
    const prices = { from: sh.from, to: sh.to, mean: pc(pr.mean, 2), monthByMonth: pc(pr.monthByMonth, 0) };
    const futures = { runs: whole(fu.runs), blockYears: String(fu.blockYears), from: sh.from, to: sh.to };
    const cuts = { mult: String(cu.mult), months: String(cu.months), buffer: '£' + whole(cu.buffer) };
    // 7.15.0: the ladder's one yield and its date, as the full view's page says them (src/ui/ladderScheduleView.js assumptionsLadderRows)
    const ladder = { real: pc(l.realYield) + '%', cash: pc(l.cashYield) + '%', asOf: dayWords(l.asOf), source: l.source || '', last: String(l.lastLinkerYear || '') };
    const tax = { pa: whole(t.pa), brl: whole(t.brl), hrl: whole(t.hrl), taper: whole(t.taper) };
    const lf = F.life || {};
    const t20 = (k) => String(Math.round(((lf.levels && lf.levels[k]) || 0) * 20));
    const life = { region: lf.region || '', edition: lf.edition || '', published: dayWords(lf.published), planTo: String(Math.round(1 / (lf.planToShare || 0.1))),
      weight: String(Math.round(1 / (lf.weightShare || 0.02))), careful: t20('careful'), balanced: t20('balanced'), bold: t20('bold') };
    body = (
      <div class="assump" data-testid="assumptions.page">
        <p class="note" data-testid="assumptions.versions">{fill(W.versions, { app: F.app, engine: F.engine })}</p>
        {F.life && F.life.weighted && (
          <Section id="life" title={S.life.title}>
            {['source', 'ages', 'notSaid', 'twoFigures'].map((k) => <Row key={k} id={'life.' + k} row={S.life[k]} slots={life} />)}
          </Section>
        )}
        <Section id="shares" title={S.shares.title} open>
          {['series', 'adjustment', 'result', 'ladders', 'notModelled', 'charges'].map((k) => <Row key={k} id={'shares.' + k} row={S.shares[k]} slots={shares} />)}
        </Section>
        <Section id="prices" title={S.prices.title}>
          {['series', 'futures', 'monthByMonth', 'gilts'].map((k) => <Row key={k} id={'prices.' + k} row={S.prices[k]} slots={prices} />)}
        </Section>
        <Section id="futures" title={S.futures.title}>
          {['oneTest', 'history', 'calibration', 'named'].map((k) => <Row key={k} id={'futures.' + k} row={S.futures[k]} slots={futures} />)}
        </Section>
        <Section id="pots" title={S.pots.title}>
          {['bonds', 'cash', 'isa', 'cuts'].map((k) => <Row key={k} id={'pots.' + k} row={S.pots[k]} slots={cuts} />)}
        </Section>
        <Section id="gilts" title={S.gilts.title}>
          {['real', 'fixed', 'costs', 'saved', 'nothing'].map((k) => <Row key={k} id={'gilts.' + k} row={S.gilts[k]} slots={ladder} />)}
        </Section>
        <Section id="tax" title={S.tax.title}>
          {['bands', 'access', 'taxable', 'notModelled'].map((k) => <Row key={k} id={'tax.' + k} row={S.tax[k]} slots={tax} />)}
        </Section>
        <Section id="limits" title={S.limits.title}>
          <ul class="plan-lines">{S.limits.items.map((s, i) => <li key={i} class="plan-line">{s}</li>)}</ul>
        </Section>
        <p class="note" data-testid="assumptions.source">{fill(W.source, { repo: W.repo })}</p>
      </div>
    );
  }
  return {
    question: null,
    rail: false,
    full: false,
    content: (
      <>
        <h1 tabIndex={-1} data-testid="assumptions.title">{W.title}</h1>
        <p class="lead">{W.lead}</p>
        <p class="note" data-testid="assumptions.words">{W.words}</p>
        {!F && !V.failed && <p class="lead" role="status" data-testid="assumptions.opening">{W.opening}</p>}
        {!F && V.failed && <p class="notice" role="alert" data-testid="assumptions.failed">{W.failed}</p>}
        {body}
      </>
    )
  };
}

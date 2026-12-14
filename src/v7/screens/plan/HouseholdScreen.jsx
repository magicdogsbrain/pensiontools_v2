/**
 * "Your household" (research/v7/road-to-7.md step 9; your-plan.md 6; v6-usability-audit.md 2.10): the household rail step made
 * real. The partner's plan linked either way (link, unlink, open); the pooled verdict first — both plans through the one
 * test, each as it is and drawing together, the household lasting when one pot pays for the other — then each plan alone;
 * "Who draws what" with the couple's take-home as its baseline, the need box, the limit (the usual: the smaller pension kept until
 * its State Pension starts) and the fast split's line (household-draw-split.md 9), "Use this split" (copies when a plan is locked)
 * and "Keep things as they are"; the survivor
 * and care questions in ages, try-only; one budget for the household with "Keeping money separate?"; and the budget's
 * who-pays. Draws only: everything is the reading's (state/select.js planHouseholdView: answers/plan/household.js through the
 * plan source) and the runs' status is the state's (effects/household.js). No figure is worked out here. The writes are the one
 * write file's (effects/planWrite.js: link, split, dismiss, budgetShare, and the step's save for who pays).
 */
import { PlanRail, changeAction, EditField, UndoToast, fill, Button, LinkButton, RunRing, Held } from '../../components/index.js';
import { LOCK_DATE } from '../../components/facts.js';
import { HOUSEHOLD_CHANCE } from '../../../reading/sentenceMarks.js';
import { fillMarked, markIn } from '../../components/PlanFigures.jsx';
import { householdSlotMarks, householdRowFact, HOUSEHOLD_LEAD_FINDS, householdWhyWords } from '../../../reading/sentenceMarks.js';
import { TABLES } from '../../../reading/facts.js';
import { planView, planHouseholdView } from '../../state/select.js';
import { href } from '../../router/routes.js';
import { PLAN } from '../../copy/plan.js';
import { HOUSEHOLD as W } from '../../copy/household.js';
import { WAY } from '../../copy/way.js';

/** The not-set words for what is missing (7.12.0): the income, the pot, or both. */
const notSetWords = (P, missing) => (missing === 'income' ? P.notSetIncome : missing === 'pot' ? P.notSetPot : P.notSet);

const w = PLAN.page;
const keepFocus = { onMouseDown: (e) => e.preventDefault() };
const seconds = (ms) => (Math.round((ms || 0) / 100) / 10).toFixed(1);
const T = 'plan.household';

function Head({ view }) {
  return (
    <div class="plan-head">
      <p class="plan-kicker">{w.title} <span class="plan-name">‘{view.name}’</span></p>
      <p class="plan-stage-line" data-testid="plan.stageLine">{view.line ? fill(PLAN.stageLines[view.line.id], view.line.slots) : ''}{view.lockedOn ? <> {fillMarked(w.lockedOn, { date: view.lockedOn }, LOCK_DATE)}</> : ''}</p>
      {view.readonly && <p class="notice" role="status" data-testid="plan.readonly">{w.shownAsSaved}</p>}
      {view.source === 'window' && <p class="note" data-testid="plan.windowWarning">{w.windowWarning}</p>}
    </div>
  );
}

/** A confirm step on the page (never a browser dialog). */
function Confirm({ id, title, body, lines = null, yes, no, onYes, onNo }) {
  return (
    <div class="notice lock-confirm" role="region" aria-label={title} data-testid={id}>
      <h3>{title}</h3>
      <p>{body}</p>
      {lines && <ul class="plan-lines">{lines.map((l, i) => <li key={i} class="plan-line">{l}</li>)}</ul>}
      <div class="actions-row">
        <Button testid={`${id}.yes`} kind="primary" onClick={onYes} {...keepFocus}>{yes}</Button>
        <Button testid={`${id}.no`} kind="quiet" onClick={onNo} {...keepFocus}>{no}</Button>
      </div>
    </div>
  );
}

/** The partner's plan (6): linked either way, with Open and Unlink; or the other plans here to link. */
function Partner({ V, dispatch, planId }) {
  const P = W.partner;
  const names = V.names;
  const pick = (what) => dispatch({ type: 'household/pick', what });
  if (V.partner) {
    const p = V.partner;
    const line = p.line ? fill(PLAN.theirLines[p.line.id] || '', p.line.slots) : '';
    const by = p.linkedBy === 'both' ? P.linkedBoth : p.linkedBy === 'mine' ? fill(P.linkedMine, { name: p.name }) : fill(P.linkedTheirs, { name: p.name });
    return (
      <section class="plan-section" data-section="partner">
        <h2>{W.sections.partner}</h2>
        <p class="line" data-testid={`${T}.with`}>{fill(P.with, { name: p.name, line })}</p>
        <p class="note" data-testid={`${T}.linkedBy`}>{by}{p.locked ? ' ' + fill(W.locked.partner, { name: p.name }) : ''}</p>
        {!p.configured && <p class="notice" role="status" data-testid={`${T}.partnerNotSet`}>{fill(notSetWords(P, p.missing), { name: p.name })}</p>}
        <div class="actions-row">
          <LinkButton testid={`${T}.openPartner`} kind="plain" href={href.plan(p.id)}>{fill(P.open, { name: p.name })}</LinkButton>
          {V.editable && p.linkedBy !== 'theirs' && V.pick !== 'unlink' && <Button testid={`${T}.unlink`} kind="quiet" onClick={() => pick('unlink')} {...keepFocus}>{P.unlink}</Button>}
        </div>
        {V.pick === 'unlink' && <Confirm id={`${T}.unlinkConfirm`} title={P.unlink} body={fill(P.unlinkConfirm, { name: p.name })} yes={P.unlink} no={W.split.confirm.notNow}
          onYes={() => dispatch({ type: 'plan/linkPartner', planId, partnerId: null })} onNo={() => pick(null)} />}
      </section>
    );
  }
  const choice = V.fields.find((f) => f.path === 'link.choice');
  const chosen = choice && choice.shown ? V.candidates.find((c) => c.id === choice.shown) : null;
  return (
    <section class="plan-section" data-section="partner">
      <h2>{W.sections.partner}</h2>
      <p class="line" data-testid={`${T}.none`}>{V.missing ? fill(P.missing, { store: P.store[V.source] || 'account' }) : P.none}</p>
      {V.editable && V.candidates.length === 0 && <p class="note" data-testid={`${T}.noOthers`}>{P.noOthers}</p>}
      {V.editable && V.candidates.length > 0 && (
        <div class="field field-choice" data-field="link.choice">
          <label for={`${T}.link.choice`}>{P.chooseLabel}</label>
          <div class="box">
            <select id={`${T}.link.choice`} data-testid={`${T}.link.choice`} name={`${T}.link.choice`} value={choice ? choice.shown : ''} onChange={(e) => dispatch({ type: 'plan/edit', planId, path: 'link.choice', value: e.currentTarget.value })}>
              <option value="">{P.chooseNone}</option>
              {V.candidates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div class="actions-row">
            <Button testid={`${T}.link`} kind="primary" disabled={!chosen} onClick={() => { if (chosen) dispatch({ type: 'plan/linkPartner', planId, partnerId: chosen.id }); }} {...keepFocus}>{chosen ? fill(P.link, { name: chosen.name }) : P.choose}</Button>
          </div>
        </div>
      )}
      {!V.editable && !V.closed && <p class="note">{W.readonly}</p>}
      {V.missing && V.editable && <p class="note">{fill(P.linkConfirm, { name: names.b })}</p>}
    </section>
  );
}

/** The year-by-year tables (the planner's two), behind one button. */
function Detail({ V, dispatch }) {
  const D = W.detail;
  if (!V.verdict) return null;
  const toggle = () => dispatch({ type: 'ui/toggle', id: 'hhDetail' });
  const waiting = V.timeline.filter((r) => r.beforeStatePension).pop();
  return (
    <section class="plan-section" data-section="detail">
      <div class="actions-row"><Button testid={`${T}.detail`} kind="quiet" onClick={toggle} {...keepFocus} aria-expanded={V.detailOpen ? 'true' : 'false'}>{V.detailOpen ? D.close : D.open}</Button></div>
      {V.detailOpen && (
        <>
          <h3>{D.timeline.title}</h3>
          {waiting && <p class="note" data-testid={`${T}.waitingNote`}>{fill(D.timeline.waiting, { year: waiting.year })}</p>}
          <div class="table-wrap">
            <table class="way-table" data-testid={`${T}.timeline`} data-fact-table={TABLES.HOUSEHOLD_YEARS}>
              <thead><tr><th>{D.timeline.columns.year}</th><th>{D.timeline.columns.ages}</th><th>{D.timeline.columns.draw}</th><th>{fillMarked(D.timeline.columns.a, { name: V.names.a }, householdSlotMarks('column', { name: V.names.a }, V.names.a))}</th><th>{fillMarked(D.timeline.columns.b, { name: V.names.b }, householdSlotMarks('column', { name: V.names.b }, V.names.a))}</th><th>{D.timeline.columns.sp}</th><th>{D.timeline.columns.other}</th></tr></thead>
              {/* the rows shown are the one reader's (household.js householdYearsOf `shown`; step F6), as the full view draws them */}
              <tbody>{V.timeline.filter((r) => r.shown !== false).map((r) => (
                <tr key={r.year} data-year={r.year}><td>{r.year}</td><td>{r.ages}</td><td data-row={r.year} data-col="draw">{r.draw}</td><td data-row={r.year} data-col="a">{r.workingA ? D.timeline.working : r.beforeA ? D.timeline.before : r.endedA ? D.timeline.ended : r.monthsA ? fill(D.timeline.months, { need: r.needA, months: r.monthsA, s: r.monthsA === '1' ? '' : 's' }) : r.needA}</td><td data-row={r.year} data-col="b">{r.workingB ? D.timeline.working : r.beforeB ? D.timeline.before : r.endedB ? D.timeline.ended : r.monthsB ? fill(D.timeline.months, { need: r.needB, months: r.monthsB, s: r.monthsB === '1' ? '' : 's' }) : r.needB}</td><td data-row={r.year} data-col="sp">{r.sp}</td><td data-row={r.year} data-col="other">{r.other}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <p class="note">{D.timeline.note}</p>
          <h3>{D.left.title}</h3>
          <p class="note">{D.left.lead}</p>
          <div class="table-wrap">
            <table class="way-table" data-testid={`${T}.left`} data-fact-table={TABLES.HOUSEHOLD_LEFT}>
              <thead><tr><th>{D.left.columns.year}</th><th>{D.left.columns.p10}</th><th>{D.left.columns.p50}</th><th>{D.left.columns.p90}</th></tr></thead>
              <tbody>{V.left.map((f) => <tr key={f.year}><td>{f.year}</td><td data-row={f.year} data-col="p10">{f.p10}</td><td data-row={f.year} data-col="p50">{f.p50}</td><td data-row={f.year} data-col="p90">{f.p90}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * (7.20.0) What the two of you need: one figure for the household, kept once for the pair. Shown before any check: where it
 * starts from (the shared budget, or what the two plans as written pay), the box, and "Keep" / "Clear" — which write the figure
 * kept and nothing else.
 */
function Need({ V, dispatch, planId, F }) {
  const N = W.need;
  const n = V.need;
  if (!n) return null;
  const start = n.from === 'budget' || (n.budget && n.typed == null) ? fill(N.budget, { budget: n.budget })
    : n.written ? fill(N.written, { written: n.written, year: n.year }) : N.writtenNone;
  return (
    <section class="plan-section" data-section="need" data-testid={`${T}.need`} data-from={n.from}>
      <h2>{W.sections.need}</h2>
      <p class="note">{N.lead}</p>
      <p class="line" data-testid={`${T}.need.start`}>{start}</p>
      {n.kept && <p class="line" data-testid={`${T}.need.kept`}>{fill(N.kept, { need: n.kept })}</p>}
      {V.editable && F('need.amount')}
      {n.dirty && n.typed && <p class="note" data-testid={`${T}.need.typed`}>{fill(N.typed, { need: n.typed })}</p>}
      {V.editable && (n.canKeep || n.canClear) && (
        <div class="actions-row">
          {n.canKeep && <Button testid={`${T}.need.keep`} kind="primary" onClick={() => dispatch({ type: 'plan/keepNeed', planId, keep: true })} {...keepFocus}>{fill(N.keep, { need: n.typed })}</Button>}
          {n.canClear && <Button testid={`${T}.need.clear`} kind="quiet" onClick={() => dispatch({ type: 'plan/keepNeed', planId, keep: false })} {...keepFocus}>{N.clear}</Button>}
        </div>
      )}
      <p class="note">{N.years} {N.changesNone}</p>
    </section>
  );
}

/** The pooled verdict first (2.10), each plan alone second. */
function Verdict({ V, dispatch }) {
  const C = W.verdict;
  const run = () => dispatch({ type: 'household/run', key: V.runKey, limit: V.run.limit, need: V.run.need });
  if (!V.partner || !V.runKey) return null;
  const v = V.verdict;
  // the working spinner (7.3.0): the ring shows at least a moment and the verdict waits for it
  return <Held busy={V.status === 'working'}>{(held) => {
  const status = held ? 'working' : V.status;
  return (
    <section class="plan-section" data-section="verdict" data-status={status} data-testid={`${T}.verdict`}>
      <h2>{W.sections.verdict}</h2>
      {!V.partner.configured && <p class="note">{fill(notSetWords(W.partner, V.partner.missing), { name: V.partner.name })}</p>}
      {(status === 'idle' || status === 'done' || status === 'failed') && V.partner.configured && (
        <div class="actions-row"><Button testid={`${T}.check`} kind={V.status === 'idle' ? 'primary' : 'quiet'} onClick={run} {...keepFocus}>{V.status === 'idle' ? C.button : V.stale ? C.rerun : C.again}</Button></div>
      )}
      {status === 'working' && (
        <div class="working" role="status" data-testid={`${T}.working`}>
          <p class="working-title">{C.working}</p>
          <RunRing progress={V.progress} unit="tests" label={C.progress} />
        </div>
      )}
      {status === 'failed' && <div class="notice" role="alert" data-testid={`${T}.failed`}><p>{V.reason === 'noWorker' ? C.noWorker : C.failed}</p></div>}
      {status === 'done' && V.unaffordable && <div class="notice" role="alert" data-testid={`${T}.unaffordable`}><p>{V.unaffordable.kind === 'partnerNotSet' ? fill(notSetWords(W.partner, V.unaffordable.missing), { name: V.unaffordable.which }) : fill(C.unaffordable, { name: V.unaffordable.which, reason: V.unaffordable.reason ? fill(C.reasonWas, { reason: V.unaffordable.reason }) : '' })}</p></div>}
      {status === 'done' && v && (
        <div class="lever-result" data-testid={`${T}.result`} data-head={v.head}>
          <p class="figure" data-testid={`${T}.headline`}>{C.head[v.head]}. {fillMarked(C.headline, { words: v.words }, HOUSEHOLD_CHANCE)}</p>
          {/* the names of this plan and the figures marked as the full view marks them (household.js householdSlotMarks; step F6) */}
          {v.tested && <p class="note" data-testid={`${T}.tested`}>{fillMarked(C[v.tested.key], v.tested, householdSlotMarks('tested', v.tested, V.names.a))}</p>}
          {V.startsSlots ? <p class="note" data-testid={`${T}.starts`}>{fillMarked(C.starts[V.startsSlots.key], V.startsSlots, householdSlotMarks('starts', V.startsSlots, V.names.a))}</p> : V.starts && <p class="note" data-testid={`${T}.starts`}>{V.starts}</p>}
          {v.pooled && <p class="note" data-testid={`${T}.pooled`}>{C.pooled}</p>}
          {v.covered.map((x) => <p class="note" key={x.side} data-testid={`${T}.covered`} data-side={x.side}>{fillMarked(C[x.key], x, householdSlotMarks('covered', x, V.names.a))}</p>)}
          <div class="table-wrap">
            <table class="way-table household-rows" data-testid={`${T}.rows`}>
              <tbody>{v.rows.map((r) => (
                <tr key={r.id} data-row={r.id} data-pct={r.pct}><th scope="row">{fillMarked(r.to && C.rowsTo[r.id] ? C.rowsTo[r.id] : C.rows[r.id], { name: r.name || '', age: r.to || '' }, householdSlotMarks('row', { name: r.name || '' }, V.names.a))}</th><td>{r.id === 'household' ? fill(C.cellHousehold, { words: r.words }) : fillMarked(C.cell.replace('{pct}%', '{pct}'), { words: r.words, pct: r.pct + '%' }, { pct: householdRowFact(r.id) })}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <p class="note" data-testid={`${T}.counts`}>{C.counts[v.counts]}{v.need ? ' ' + fill(C.counts.need, { need: v.need }) : ''}</p>
          {(() => { const ws = { wayA: WAY.names[V.sids.a] || V.sids.a, wayB: WAY.names[V.sids.b] || V.sids.b, a: V.names.a, b: V.names.b }; return <p class="note">{fillMarked(C.ways, ws, householdSlotMarks('ways', ws, V.names.a))}{v.shifted ? ' ' + C.shifted : ''}</p>; })()}
          <p class="note">{C.same}</p>
          {v.weak && <p class="note" data-testid={`${T}.whatToDo`}>{fill(C.whatToDo, v.weak)}</p>}
          {V.stale && <p class="working-note" data-testid={`${T}.stale`}>{C.stale}</p>}
          <p class="plan-source" data-testid={`${T}.ran`}>{V.ms != null ? fill(C.ran, { runs: V.runs, s: V.runs === '1' ? '' : 's', ms: seconds(V.ms) }) : fill(C.ranUntimed, { runs: V.runs, s: V.runs === '1' ? '' : 's' })}</p>
        </div>
      )}
    </section>
  );
  }}</Held>;
}

/**
 * Who draws what (household-draw-split.md 4 and 9): the baseline, the headline, the table, what the smaller pension's figure is
 * made of, the fast split's line and button, the need box and the limit, the choices.
 */
function Split({ V, dispatch, planId, F }) {
  const S = W.split;
  const s = V.split;
  if (!V.verdict || !s) return null;
  const pick = (what) => dispatch({ type: 'household/pick', what });
  const kept = V.kept;
  const rerun = () => dispatch({ type: 'household/run', key: V.runKey, limit: V.run.limit, need: V.run.need });
  // "Draw it faster" (9.2): the limit box set to no limit, and the two plans checked again with it
  const faster = () => { dispatch({ type: 'plan/edit', planId, path: 'limit.kind', value: 'fast' }); dispatch({ type: 'household/run', key: V.runKey, limit: { kind: 'none' }, need: V.run.need }); };
  // when nothing would move either way under any limit, the limit choice is not shown (7.12.0): no limit changes the answer
  const limitShown = s.applies || !!s.fast || !s.limitDefaulted;
  const limitBoxes = (
    <div class="plan-section" data-section="limit">
      {limitShown && <h3>{fill(S.limit.title, { small: s.smallerName })}</h3>}
      {limitShown && <p class="note">{fill(S.limit.lead, { small: s.smallerName })}</p>}
      {limitShown && F('limit.kind', { nested: { untilAge: F('limit.age'), keepAtLeast: F('limit.amount') } })}
      {V.stale && <div class="actions-row"><Button testid={`${T}.rerun`} kind="primary" onClick={rerun} {...keepFocus}>{W.verdict.rerun}</Button></div>}
    </div>
  );
  const baseline = s.baseline && <p class="line" data-testid={`${T}.split.baseline`}>{fill(s.baseline.typed ? S.baselineTyped : S.baseline, { net: s.baseline.net, written: s.baseline.written, year: s.baseline.year })}</p>;
  // the fast split's line (9.2) from the count alone, with its button; what it does by the State Pension age counts the years after the pension is empty (9.5)
  const fastNotice = s.fast && (
    <div class="notice" data-testid={`${T}.split.fast`}>
      <p>{fill(s.fast.goneAt ? S.fast : S.fastNoAge, { small: s.smallerName, more: s.fast.more, until: fill(S.fastUntil[s.fast.until.kind], { amount: s.fast.until.amount }), untilAge: s.untilAge, age: s.fast.goneAt })}</p>
      {V.editable && <div class="actions-row"><Button testid={`${T}.fast`} kind="plain" onClick={faster} {...keepFocus}>{S.fastButton}</Button></div>}
    </div>
  );
  if (kept) {
    return (
      <section class="plan-section" data-section="split" data-testid={`${T}.split`}>
        <h2>{W.sections.split}</h2>
        <div class="notice" role="status" data-testid={`${T}.kept`}>
          <p>{fill(S.kept, { a: kept.names.a, b: kept.names.b, where: S.keptWhere[kept.where] || kept.where })}</p>
          <div class="actions-row"><LinkButton testid={`${T}.openCopy.a`} href={href.plan(kept.ids.a)}>{fill(S.openCopy, { name: kept.names.a })}</LinkButton><LinkButton testid={`${T}.openCopy.b`} href={href.plan(kept.ids.b)}>{fill(S.openCopy, { name: kept.names.b })}</LinkButton></div>
        </div>
      </section>
    );
  }
  if (!s.applies) {
    return (
      <section class="plan-section" data-section="split" data-testid={`${T}.split`} data-applies="0" data-limit-kind={s.limitKind}>
        <h2>{W.sections.split}</h2>
        {s.baseline && s.baseline.typed ? baseline : null}
        <p class="note" data-testid={`${T}.split.none`}>{fill(S[s.noneWords.id], s.noneWords.slots)}</p>
        {fastNotice}
        {V.editable && limitBoxes}
      </section>
    );
  }
  if (s.dismissed) {
    return (
      <section class="plan-section" data-section="split" data-testid={`${T}.split`} data-applies="1" data-dismissed="1">
        <h2>{W.sections.split}</h2>
        <p class="note" data-testid={`${T}.split.dismissed`}>{S.dismissed}</p>
        {V.editable && <div class="actions-row"><Button testid={`${T}.showAgain`} kind="quiet" onClick={() => dispatch({ type: 'plan/keepAsIs', planId, dismiss: false })} {...keepFocus}>{S.showAgain}</Button></div>}
      </section>
    );
  }
  const stepWords = (k) => s.steps[k].map((x) => fill(S.steps.step, x)).join(', ');
  const copies = s.mode === 'copies';
  return (
    <section class="plan-section" data-section="split" data-testid={`${T}.split`} data-applies="1" data-mode={s.mode} data-limit-kind={s.limitKind}>
      <h2>{W.sections.split}</h2>
      {baseline}
      {s.headline && <p class="figure" data-testid={`${T}.split.headline`}>{fill(S[s.headline.key], s.headline)}</p>}
      {s.why && <p class="note" data-testid={`${T}.split.why`}>{householdWhyWords(s.why, S)}</p>}
      <p class="note" data-testid={`${T}.split.cost`}>{s.cost ? fill(s.cost.isCost ? S.cost : S.costNone, { small: s.smallerName, together: s.cost.together, own: s.cost.own, untilAge: s.untilAge }) : fill(S.costShort, { small: s.smallerName })}</p>
      <div class="table-wrap">
        <table class="way-table" data-testid={`${T}.split.table`}>
          <thead><tr><th>{S.columns.what}</th><th>{s.typed ? fill(S.columns.ownAt, { need: s.need }) : S.columns.own}</th><th>{S.columns.together}</th></tr></thead>
          <tbody>
            <tr data-row="taxYear"><th scope="row">{fill(S.rows.taxYear, { year: s.tax.firstYear ? s.tax.firstYear.year : '' })}</th><td>{s.tax.firstYear ? s.tax.firstYear.own : '—'}</td><td>{s.tax.firstYear ? s.tax.firstYear.together : '—'}</td></tr>
            <tr data-row="taxUntil"><th scope="row">{S.rows.taxUntil}</th><td>{s.yearsTotal ? s.yearsTotal.taxOwn : '—'}</td><td>{s.yearsTotal ? s.yearsTotal.taxTogether : '—'}</td></tr>
            <tr data-row="potA"><th scope="row">{fill(S.rows.potA, { name: V.names.a, ages: s.ages })}</th><td>{s.own ? s.own.a : '…'}</td><td>{s.together ? s.together.a : '…'}</td></tr>
            <tr data-row="potB"><th scope="row">{fill(S.rows.potB, { name: V.names.b, ages: s.ages })}</th><td>{s.own ? s.own.b : '…'}</td><td>{s.together ? s.together.b : '…'}</td></tr>
            <tr data-row="lasts"><th scope="row">{S.rows.lasts}</th><td>{s.own ? s.own.lasts : '…'}</td><td>{s.together ? s.together.lasts : '…'}</td></tr>
            <tr data-row="left"><th scope="row">{fill(S.rows.left, { name: V.names.a })}</th><td>{s.own ? s.own.left : '…'}</td><td>{s.together ? s.together.left : '…'}</td></tr>
          </tbody>
        </table>
      </div>
      <SplitYears s={s} V={V} />
      {s.madeOf && <p class="line" data-testid={`${T}.split.madeOf`}>{fill(s.madeOf.none ? S.madeOfNone : S.madeOf, { small: s.smallerName, pays: s.madeOf.pays, own: s.madeOf.own, moved: s.madeOf.moved })}{s.madeOf.stops ? ' ' + fill(S.madeOfStops, { big: s.biggerName, stops: s.madeOf.stops }) : ''}</p>}
      <p class="note" data-testid={`${T}.split.closing`}>{s.betterOff ? fill(S.closing, { small: s.smallerName, amount: s.betterOff.amount, better: s.betterOff.better ? S.better.yes : S.better.no }) : fill(S.closingShort, { small: s.smallerName })} <strong>{S.choice}</strong></p>
      {fastNotice}
      {s.note2028 && <p class="notice" data-testid={`${T}.split.note2028`}>{s.note2028}</p>}
      {s.ladderNote && <p class="note" data-testid={`${T}.split.ladderNote`}>{s.ladderNote}</p>}
      <h3>{S.steps.title}</h3>
      <ul class="plan-lines" data-testid={`${T}.split.steps`}>
        <li class="plan-line" data-line="split.a">{fill(S.steps.one, { name: V.names.a, steps: stepWords('a') })}</li>
        <li class="plan-line" data-line="split.b">{fill(S.steps.one, { name: V.names.b, steps: stepWords('b') })}</li>
      </ul>
      <p class="plan-source">{S.figures}</p>
      {V.editable && limitBoxes}
      {V.editable && V.pick !== 'split' && (
        <div class="actions-row">
          {(!copies || V.copyRoom) && <Button testid={`${T}.use`} kind="primary" onClick={() => pick('split')} {...keepFocus}>{copies ? S.useCopies : S.use}</Button>}
          <Button testid={`${T}.keepAsIs`} kind="quiet" onClick={() => dispatch({ type: 'plan/keepAsIs', planId, dismiss: true })} {...keepFocus}>{S.keep}</Button>
        </div>
      )}
      {copies && <p class="note" data-testid={`${T}.split.lockedNote`}>{fill(S.lockedNote, { names: s.lockedNames.join(' and '), is: s.lockedNames.length > 1 ? S.areTwo : S.isOne })}{V.copyRoom ? '' : ' ' + W.problems.full}</p>}
      {V.editable && V.pick === 'split' && (
        <Confirm id={`${T}.useConfirm`} title={S.confirm.title} body={copies ? S.confirm.copies : S.confirm.write}
          lines={V.changes.map((c) => fill(c.changed ? S.confirm.change : S.confirm.unchanged, c))}
          yes={copies ? S.confirm.yesCopies : S.confirm.yes} no={S.confirm.notNow}
          onYes={() => dispatch({ type: 'plan/useSplit', planId })} onNo={() => pick(null)} />
      )}
    </section>
  );
}

/** (7.21.0) A row's year cell (household.js splitYearCell says the same for the full view): a folded run, or a part year said as a whole one. */
const splitYearCell = (r, Y) => (r.folded ? fill(Y.folded, { from: r.year, to: r.to, n: r.count })
  : r.part && r.part.length ? fill(Y.part, { year: r.year }) + r.part.map((x) => fill(Y.partOne, x)).join('') : r.year);

/**
 * (7.20.0) Who draws what, year by year: what each draws from the pension and ISA before tax and pays in tax, each pair "each for
 * their own plan → as a couple", the household's tax both ways and the tax saved; the last row is each column's sum (the
 * headline's figure).
 */
function SplitYears({ s, V }) {
  const Y = W.split.years;
  if (!s.years || !s.years.length) return null;
  const P = (x) => (x.same ? x.own : fill(Y.pair, x));
  const own = s.typed ? Y.ownShortAt : Y.ownShort;
  return (
    <>
      <h3>{Y.title}</h3>
      <p class="note">{fill(Y.lead, { own: s.typed ? Y.leadOwnAt : Y.leadOwn })}</p>
      <div class="table-wrap">
        <table class="way-table" data-testid={`${T}.split.years`}>
          <thead><tr><th>{Y.columns.year}</th><th>{Y.columns.ages}</th><th>{fill(Y.columns.drawA, { name: V.names.a })}</th><th>{fill(Y.columns.drawB, { name: V.names.b })}</th><th>{fill(Y.columns.taxA, { name: V.names.a })}</th><th>{fill(Y.columns.taxB, { name: V.names.b })}</th><th>{fill(Y.columns.taxOwn, { own })}</th><th>{Y.columns.taxTogether}</th><th>{Y.columns.saving}</th></tr></thead>
          <tbody>
            {s.years.map((r) => (
              <tr key={r.year} data-year={r.year} data-count={r.folded ? String(r.count) : undefined}><td>{splitYearCell(r, Y)}</td><td>{r.ages}</td>
                <td data-col="drawA">{r.activeA ? P(r.drawA) : Y.notDrawing}</td><td data-col="drawB">{r.activeB ? P(r.drawB) : Y.notDrawing}</td>
                <td data-col="taxA">{P(r.taxA)}</td><td data-col="taxB">{P(r.taxB)}</td>
                <td data-col="taxOwn">{r.taxOwn}</td><td data-col="taxTogether">{r.taxTogether}</td><td data-col="saving">{r.saving}</td></tr>
            ))}
            {s.yearsTotal && <tr data-year="total"><th scope="row">{Y.total}</th><td></td><td data-col="drawA">{P(s.yearsTotal.drawA)}</td><td data-col="drawB">{P(s.yearsTotal.drawB)}</td><td data-col="taxA">{P(s.yearsTotal.taxA)}</td><td data-col="taxB">{P(s.yearsTotal.taxB)}</td><td data-col="taxOwn">{s.yearsTotal.taxOwn}</td><td data-col="taxTogether">{s.yearsTotal.taxTogether}</td><td data-col="saving">{s.yearsTotal.saving}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** The survivor and care questions in ages (2.10): the boxes, "Try it", the result. */
function Question({ what, V, dispatch, F }) {
  const Q = W[what];
  const q = V[what];
  const boxes = what === 'survivor' ? V.run.survivor : V.run.care;
  const base = `${T}.${what}`;
  const ask = () => { if (boxes) dispatch({ type: 'household/' + what, key: V.runKey, boxes }); };
  const close = () => dispatch({ type: 'household/close', what });
  const paths = what === 'survivor' ? ['survivor.who', 'survivor.atAge', 'survivor.spendPct', 'survivor.dbPct', 'survivor.spPassed'] : ['care.who', 'care.fromAge', 'care.years', 'care.cost'];
  if (!V.partner || !V.runKey) return null;
  const r = q.result;
  const stale = q.status === 'done' && JSON.stringify(q.boxes) !== JSON.stringify(boxes);
  return (
    <section class="plan-section" data-section={what} data-status={q.status} data-testid={base}>
      <h2>{W.sections[what]}</h2>
      <p class="note">{markIn(Q.lead, HOUSEHOLD_LEAD_FINDS[what])}</p>
      {paths.map((p) => F(p, { slots: { a: V.names.a, b: V.names.b } }))}
      {(q.status === 'off' || q.status === 'done' || q.status === 'failed') && V.partner.configured && <div class="actions-row"><Button testid={`${base}.button`} kind={q.status === 'off' ? 'primary' : 'quiet'} disabled={!boxes} onClick={ask} {...keepFocus}>{q.status === 'off' ? Q.button : Q.again}</Button></div>}
      {q.status === 'working' && <p class="working-note" role="status" data-testid={`${base}.working`}>{Q.working}</p>}
      {q.status === 'failed' && <div class="notice" role="alert" data-testid={`${base}.failed`}><p>{q.reason === 'noWorker' ? Q.noWorker : Q.failed}</p><div class="actions-row"><Button testid={`${base}.close`} kind="quiet" onClick={close}>{Q.close}</Button></div></div>}
      {q.status === 'done' && r && (
        <div class="lever-result" data-testid={`${base}.result`} data-head={r.affordable ? r.head : ''}>
          {what === 'survivor' && <SurvivorResult r={r} Q={Q} base={base} />}
          {what === 'care' && !r.affordable && <p class="figure">{fill(Q.cannot, { reason: r.reason })}</p>}
          {what === 'care' && r.affordable && (
            <>
              <p class="figure" data-testid={`${base}.headline`}>{fill(Q.headline, { name: r.name, fromAge: r.fromAge, years: r.years, s: r.years === '1' ? '' : 's', cost: r.cost, total: r.total, withWords: r.withWords, withoutWords: r.withoutWords })}</p>
              <p class="note" data-line="care.both">{(r.pooled ? Q.pooled + ' ' : '') + fill(Q.both, { bothWith: r.bothWith, bothWithout: r.bothWithout })}</p>
              <p class="note">{fill(Q.note, { totalGross: r.totalGross })}</p>
            </>
          )}
          {stale && <p class="working-note" data-testid={`${base}.stale`}>{Q.stale}</p>}
          <p class="plan-source" data-testid={`${base}.ran`}>{q.ms != null ? fill(Q.ran, { runs: r.runs || '3', ms: seconds(q.ms) }) : fill(Q.ranUntimed, { runs: r.runs || '3' })}</p>
          <div class="actions-row"><Button testid={`${base}.close`} kind="quiet" onClick={close}>{Q.close}</Button></div>
        </div>
      )}
    </section>
  );
}

/**
 * (7.21.0) The survivor's result, counted future by future (household.js survivorResultView; the full view's
 * householdView.survivorResultHtml says the same): the headline beside the household's chance with both alive, the futures
 * that fall short and when, what passes on, what the one who is left has and lives on a year, and a death every five years.
 */
function SurvivorResult({ r, Q, base }) {
  if (!r.affordable) return <p class="figure">{fill(Q.unaffordable, { deceased: r.deceased, reason: r.reason ? fill(W.verdict.reasonWas, { reason: r.reason }) : '' })}</p>;
  if (r.before) return <p class="figure" data-testid={`${base}.headline`}>{fill(Q.before, r)}</p>;
  if (r.cannot) return <p class="figure" data-testid={`${base}.headline`}>{fill(Q.cannot, r)}</p>;
  const Y = Q.years, D = Q.deaths;
  const cellWords = (c) => (c.kind === 'cell' ? fill(D.cell, c) : c.kind === 'before' ? fill(D.before, c) : fill(D.cannot, c));
  return (
    <>
      <p class="figure" data-testid={`${base}.headline`}>{fill(r.weighted ? Q.headlineWeighted : Q.headline, r)}</p>
      <p class="line" data-line="survivor.short">{r.short ? fill(Q.short, { ...r.short, n: r.n, survivor: r.survivor }) : fill(Q.shortNone, { n: r.n, survivor: r.survivor, toAge: r.toAge })}</p>
      <p class="line" data-line="survivor.inherit">{fill(r.inherit.one ? Q.inheritOne : Q.inherit, { ...r.inherit, deceased: r.deceased, survivor: r.survivor })}</p>
      <p class="line">{fill(Q.hasTitle, { survivor: r.survivor })}</p>
      <ul class="plan-lines" data-testid={`${base}.has`}>
        <li class="plan-line" data-line="survivor.savings">{fill(Q.rows.savings, { survivor: r.survivor })}</li>
        {r.has && r.has.pension && <li class="plan-line" data-line="survivor.pension">{fill(Q.rows.pension, { deceased: r.deceased, ...r.has.pension })}</li>}
        {r.has && r.has.statePension && <li class="plan-line" data-line="survivor.statePension">{fill(r.has.statePension.paid ? Q.rows.statePensionPaid : Q.rows.statePension, { survivor: r.survivor, ...r.has.statePension })}</li>}
        {r.has && r.has.passed && <li class="plan-line" data-line="survivor.passed">{fill(Q.rows.passed, { deceased: r.deceased, amount: r.has.passed })}</li>}
      </ul>
      {r.spending && <p class="line" data-line="survivor.spend">{fill(r.spending.need ? Q.rows.spendNeed : Q.rows.spend, { survivor: r.survivor, ...r.spending })}</p>}
      {r.years.length > 0 && (
        <div class="table-wrap">
          <table class="way-table" data-testid={`${base}.years`}>
            <caption>{fill(Y.title, { survivor: r.survivor })}</caption>
            <thead><tr>{['year', 'age', 'statePension', 'finalSalary', 'other', 'fromPots', 'total'].map((k) => <th key={k} scope="col">{fill(Y.cols[k], { survivor: r.survivor })}</th>)}</tr></thead>
            <tbody>{r.years.map((x) => <tr key={x.year} data-tightest={x.tightest ? 'yes' : undefined}><td>{x.tightest ? fill(Y.tightest, { year: x.year }) : x.year}</td><td>{x.age}</td><td>{x.statePension}</td><td>{x.finalSalary}</td><td>{x.other}</td><td>{x.fromPots}</td><td>{x.total}</td></tr>)}</tbody>
          </table>
          <p class="note">{r.stands ? Y.lead : Y.leadFirst}</p>
        </div>
      )}
      {r.table.length > 0 && (
        <>
          <h3>{D.title}</h3>
          <p class="note">{fill(D.lead, { n: r.n })}</p>
          <div class="table-wrap">
            <table class="way-table" data-testid={`${base}.deaths`}>
              <thead><tr><th scope="col">{D.cols.when}</th><th scope="col">{fill(D.cols.a, { a: r.deceasedA || '' })}</th><th scope="col">{fill(D.cols.b, { b: r.deceasedB || '' })}</th></tr></thead>
              <tbody>{r.table.map((t) => <tr key={t.years} data-years={t.years}><td>{fill(D.inYears, t)}</td><td data-head={t.a.head}>{cellWords(t.a)}</td><td data-head={t.b.head}>{cellWords(t.b)}</td></tr>)}</tbody>
            </table>
          </div>
        </>
      )}
      <p class="note">{fill(Q.note, { deceased: r.deceased, survivor: r.survivor, n: r.n })}</p>
    </>
  );
}

/**
 * (7.21.0) "After you both" (household.js estateView; the full view's householdView.estateSectionHtml says the same): the boxes
 * (kept only on "Keep these figures"), what is typically left, the sum to leave, a rough inheritance tax figure at the second
 * death, what it leaves out, the rules and their date.
 */
function Estate({ V, dispatch, planId, F }) {
  const E = W.estate;
  const e = V.estate;
  if (!e) return null;
  return (
    <section class="plan-section" data-section="estate" data-testid={`${T}.estate`}>
      <h2>{W.sections.estate}</h2>
      <p class="note">{fill(E.lead, { date: e.ruleDate })}</p>
      {V.editable && <>{F('estate.married')}{F('estate.home')}{F('estate.homeToChildren')}{F('estate.other')}{F('estate.sumToLeave')}{F('estate.atAge', { words: { ...W.fields['estate.atAge'], label: fill(W.fields['estate.atAge'].label, V.names) } })}</>}
      {e.kept && !e.dirty && <p class="line" data-testid={`${T}.estate.kept`}>{E.kept}</p>}
      {e.dirty && <p class="note" data-testid={`${T}.estate.typed`}>{E.typed}</p>}
      {V.editable && (e.canKeep || e.canClear) && (
        <div class="actions-row">
          {e.canKeep && <Button testid={`${T}.estate.keep`} kind="primary" onClick={() => dispatch({ type: 'plan/keepEstate', planId, keep: true })} {...keepFocus}>{E.keep}</Button>}
          {e.canClear && <Button testid={`${T}.estate.clear`} kind="quiet" onClick={() => dispatch({ type: 'plan/keepEstate', planId, keep: false })} {...keepFocus}>{E.clear}</Button>}
        </div>
      )}
      {!e.ran ? <p class="note" data-testid={`${T}.estate.notRun`}>{E.notRun}</p> : (
        <>
          <h3>{E.leftTitle}</h3>
          <p class="note">{E.leftLead}</p>
          <div class="table-wrap">
            <table class="way-table" data-testid={`${T}.estate.left`}>
              <thead><tr>{['year', 'ages', 'low', 'middle', 'high'].map((k) => <th key={k} scope="col">{E.cols[k]}</th>)}</tr></thead>
              <tbody>{e.left.map((x) => <tr key={x.year}><td>{x.atEnd ? fill(E.atEnd, x) : x.year}</td><td>{x.ageA ?? E.ended} / {x.ageB ?? E.ended}</td><td>{x.low}</td><td>{x.middle}</td><td>{x.high}</td></tr>)}</tbody>
            </table>
          </div>
          {e.sum && <p class="line" data-testid={`${T}.estate.sum`}>{fill(E.sum, e.sum)}</p>}
          <h3>{E.taxTitle}</h3>
          <div class="table-wrap">
            <table class="way-table" data-testid={`${T}.estate.tax`}>
              <thead><tr>{['when', 'estateBad', 'taxBad', 'estateMiddle', 'taxMiddle', 'estateGood', 'taxGood'].map((k) => <th key={k} scope="col">{E.taxCols[k]}</th>)}</tr></thead>
              <tbody>{e.rows.map((x) => <tr key={x.year}><td>{fill(E.when, x)}</td><td>{x.bad.estate}</td><td>{x.bad.tax}</td><td>{x.middle.estate}</td><td>{x.middle.tax}</td><td>{x.good.estate}</td><td>{x.good.tax}</td></tr>)}</tbody>
            </table>
          </div>
          {e.notes.map((k) => <p class="note" key={k} data-line={`estate.${k}`}>{E[k]}</p>)}
        </>
      )}
      <p class="note">{E.leftOutTitle}</p>
      <ul class="plan-lines" data-testid={`${T}.estate.leftOut`}>{e.leftOut.map((k) => <li class="plan-line" key={k}>{E.leftOut[k]}</li>)}</ul>
      <p class="note">{E.rules}</p>
      <p class="note" style={{ overflowWrap: 'anywhere' }} data-testid={`${T}.estate.sources`}>{fill(E.sources, { date: e.ruleDate })} {e.sources.join(' ')}</p>
    </section>
  );
}

/** One budget for the household (decision 5): which plan's budget it is, and the choice. */
function Budget({ V, dispatch, planId }) {
  const B = W.budget;
  if (!V.partner) return null;
  const pick = (what) => dispatch({ type: 'household/pick', what });
  const name = V.partner.name;
  const line = V.budget.from === V.partner.id ? fill(B.theirs, { name }) : V.budget.to ? fill(B.mine, { name }) : B.none;
  const separate = V.budget.from === V.partner.id || V.budget.to;
  return (
    <section class="plan-section" data-section="budget" data-testid={`${T}.budget`} data-shared={separate ? '1' : '0'}>
      <h2>{W.sections.budget}</h2>
      <p class="note">{fill(B.lead, { name })}</p>
      <p class="line" data-testid={`${T}.budget.line`}>{line}</p>
      {V.editable && V.pick !== 'share' && V.pick !== 'separate' && (
        <div class="actions-row">
          {!separate && <Button testid={`${T}.budget.share`} kind="plain" onClick={() => pick('share')} {...keepFocus}>{fill(B.share, { name })}</Button>}
          {separate && <Button testid={`${T}.budget.separate`} kind="plain" onClick={() => pick('separate')} {...keepFocus}>{V.budget.from === V.partner.id ? B.separateMine : fill(B.separateTheirs, { name })}</Button>}
        </div>
      )}
      {V.editable && (V.pick === 'share' || V.pick === 'separate') && (
        <Confirm id={`${T}.budgetConfirm`} title={W.sections.budget} body={fill(V.pick === 'share' ? B.confirm.share : B.confirm.separate, { name })} yes={B.confirm.yes} no={B.confirm.notNow}
          onYes={() => dispatch({ type: 'plan/shareBudget', planId, share: V.pick === 'share' })} onNo={() => pick(null)} />
      )}
    </section>
  );
}

/** The budget's who-pays (ledger budget.who-pays): me, partner or shared, and my share — each line's own too. */
function WhoPays({ V, dispatch, planId, F }) {
  const P = W.whoPays;
  const toggle = () => dispatch({ type: 'ui/toggle', id: 'hhWhoPays' });
  const card = (c) => {
    const idPb = `${T}.budget.${c.kind}.${c.id}.paidBy`, idSh = `${T}.budget.${c.kind}.${c.id}.mySharePct`;
    const pathPb = `budget.${c.kind}.${c.id}.paidBy`, pathSh = `budget.${c.kind}.${c.id}.mySharePct`;
    const err = c.shareError ? (P.errors.lineShare[c.shareError] || c.shareError) : null;
    return (
      <fieldset class="income-card" key={c.kind + c.id} data-card={`${c.kind}.${c.id}`}>
        <legend>{c.label || c.id}</legend>
        <div class="field field-choice" data-field={pathPb}>
          <label for={idPb}>{P.fields.paidBy.label}</label>
          <div class="box">
            <select id={idPb} data-testid={idPb} name={idPb} value={c.shown.paidBy} onChange={(e) => dispatch({ type: 'plan/edit', planId, path: pathPb, value: e.currentTarget.value })}>
              {['me', 'partner', 'shared'].map((o) => <option key={o} value={o}>{P.fields.paidBy.options[o]}</option>)}
            </select>
          </div>
        </div>
        {c.shown.paidBy === 'shared' && (
          <div class={`field field-count${err ? ' has-error' : ''}`} data-field={pathSh}>
            <label for={idSh}>{P.fields.lineShare.label}</label>
            <div class="box"><input type="text" inputmode="numeric" autocomplete="off" id={idSh} data-testid={idSh} name={idSh} value={c.shown.mySharePct} aria-invalid={err ? 'true' : undefined} onInput={(e) => dispatch({ type: 'plan/edit', planId, path: pathSh, value: e.currentTarget.value })} onBlur={() => dispatch({ type: 'plan/touch', planId, path: pathSh })} /></div>
            {err && <p class="error" data-error-for={idSh}>{err}</p>}
          </div>
        )}
      </fieldset>
    );
  };
  const shared = V.whoPays.shared;
  return (
    <section class="plan-section" data-section="whoPays" data-testid={`${T}.whoPays`}>
      <h2>{W.sections.whoPays}</h2>
      <div class="actions-row"><Button testid={`${T}.whoPays.open`} kind="quiet" onClick={toggle} {...keepFocus} aria-expanded={V.whoPaysOpen ? 'true' : 'false'}>{V.whoPaysOpen ? P.close : P.open}</Button></div>
      {V.whoPaysOpen && (
        <>
          <p class="note">{P.lead}</p>
          {V.whoPays.readsShared && <p class="note" data-testid={`${T}.whoPays.readsShared`}>{fill(P.readsShared, { name: V.whoPays.holderName })}</p>}
          {F('budget.shared', { words: P.fields.shared, errors: P.errors.shared, nested: { yes: F('budget.mySharePct', { words: P.fields.mySharePct, errors: P.errors.mySharePct }) } })}
          {shared && (
            <>
              <h3>{P.lines}</h3>
              {V.whoPays.lines.length ? V.whoPays.lines.map(card) : <p class="note">{P.noLines}</p>}
              {V.whoPays.oneOffs.length > 0 && <><h3>{P.oneOffs}</h3>{V.whoPays.oneOffs.map(card)}</>}
            </>
          )}
          <div class="actions-row about-actions">
            <Button testid={`${T}.whoPays.save`} kind="primary" type="submit" disabled={!!V.saving} {...keepFocus}>{V.saving && V.saving.kind === 'save' ? W.saving : P.save}</Button>
            <Button testid={`${T}.whoPays.cancel`} kind="quiet" onClick={() => dispatch({ type: 'plan/cancel', planId })} {...keepFocus}>{P.cancel}</Button>
          </div>
        </>
      )}
    </section>
  );
}

const toastText = (toast, names) => {
  if (toast.kind === 'undone') return W.toast.undone;
  if (toast.kind === 'unchanged') return W.toast.unchanged;
  const line = toast.line;
  if (line && W.toast[line.id]) return fill(W.toast[line.id], { ...names, ...(line.slots || {}) });
  return W.toast.savedShort;
};

export function HouseholdScreen(state, dispatch) {
  const view = planView(state);
  const V = planHouseholdView(state);
  const list = view.found ? null : (state.plans ? state.plans.status : 'none');
  if (!view.found || !V.found) {
    const waiting = list === 'none' || list === 'checking' || list === 'reading' || (view.found && !V.found);
    return {
      question: null, rail: false, full: false,
      content: (
        <>
          <h1 tabIndex={-1}>{W.title}</h1>
          {waiting ? <p class="lead" role="status" data-testid="plan.opening">{PLAN.list.opening}</p>
            : state.session.kind === 'nobody' && (!state.plans || !state.plans.list.length) ? <p class="lead" data-testid="plan.signIn">{PLAN.list.signIn} <a href={href.plans()}>{PLAN.list.toPlans}</a></p>
              : <p class="lead" data-testid="plan.unknown">{PLAN.list.unknown} <a href={href.plans()}>{PLAN.list.toPlans}</a></p>}
        </>
      )
    };
  }
  const planId = V.id;
  const onChange = (place, id = view.id, month = null) => dispatch(changeAction(id, place, href.plan(view.id, 'household'), month));
  const rail = <PlanRail view={view} state={state} dispatch={dispatch} onChange={onChange} />;
  const back = href.plan(view.id, 'plan');
  const field = (path) => V.fields.find((f) => f.path === path);
  const F = (path, more = {}) => <EditField step="household" f={field(path)} words={more.words || W.fields[path]} errors={more.errors || W.errors[path]} source={null} planId={planId} dispatch={dispatch} {...more} />;
  const problem = V.problem ? fill(W.problems[V.problem] || W.problems.failed, { store: W.partner.store[V.source] || 'account' }) : null;
  const onSubmit = (e) => { e.preventDefault(); dispatch({ type: 'plan/save', planId }); };
  return {
    question: null, rail, full: false,
    content: (
      <>
        <Head view={view} />
        <h1 tabIndex={-1} data-testid="plan.step.household">{W.title}</h1>
        <p class="lead">{W.lead}</p>
        {V.locked && <p class="note" data-testid={`${T}.locked`}>{W.locked.lead}</p>}
        {V.readonly && <p class="notice" role="status" data-testid={`${T}.readonly`}>{W.readonly}</p>}
        {/* a closed plan (6.56.0): its household is read, not changed — its partner's plan pairs with its successor */}
        {V.closed && <p class="notice" role="status" data-testid={`${T}.closed`}>{V.closed.next ? fill(w.closedStep, { name: V.closed.next.name }) : w.closedStepAlone}{V.closed.next && <> <LinkButton testid={`${T}.closed.open`} kind="quiet" href={href.plan(V.closed.next.id)}>{fill(PLAN.buttons.openNext, { name: V.closed.next.name })}</LinkButton></>}</p>}
        {V.partner && !V.runKey && !V.readonly && <p class="notice" role="status" data-testid={`${T}.notRun`}>{W.notRun}</p>}
        <form class="ask about-form income-form" noValidate onSubmit={onSubmit} data-region="plan-household" data-editable={V.editable ? '1' : '0'}>
          <Partner V={V} dispatch={dispatch} planId={planId} />
          <Need V={V} dispatch={dispatch} planId={planId} F={F} />
          <Verdict V={V} dispatch={dispatch} />
          <Detail V={V} dispatch={dispatch} />
          <Split V={V} dispatch={dispatch} planId={planId} F={F} />
          <Question what="survivor" V={V} dispatch={dispatch} F={F} />
          <Question what="care" V={V} dispatch={dispatch} F={F} />
          <Estate V={V} dispatch={dispatch} planId={planId} F={F} />
          <Budget V={V} dispatch={dispatch} planId={planId} />
          {V.editable && <WhoPays V={V} dispatch={dispatch} planId={planId} F={F} />}
          {problem && <p class="notice" role="alert" data-testid={`${T}.problem`} data-problem={V.problem}>{problem}</p>}
        </form>
        <div class="actions-row"><LinkButton testid={`${T}.back`} kind="quiet" href={back}>{W.buttons.back}</LinkButton></div>
        <UndoToast prefix={T} toast={V.toast} text={V.toast ? toastText(V.toast, V.names) : ''} words={W.buttons}
          onUndo={() => dispatch({ type: 'plan/undo', planId })} onClose={() => dispatch({ type: 'plan/toastClose' })} />
      </>
    )
  };
}

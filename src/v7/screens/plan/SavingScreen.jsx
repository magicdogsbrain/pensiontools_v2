/**
 * "What you pay in" on a saved plan (research/v7/road-to-7.md step 11b): the saving rail step made real — the planner's
 * Accumulation page in V7. The boxes (what you pay in, your employer's part, into ISAs and savings, the yearly rise, how tax
 * relief is given and your salary, the pot today) with Save, Cancel and the Undo toast; "How tax relief works, and your
 * salary" as a closed block with the person's own figures; what the pot could be by the stop (the one model: a bad case, the
 * middle and a good case, step F1); the rule warnings; "Record this month's pot" (one write, nothing deleted). First of all, "Are you paying in enough?" (release step R2): question B's own answer on the plan's
 * figures, run in the worker (effects/saver.js). Draws only: everything is the reading's (state/select.js planSavingView:
 * answers/plan/saving.js through the plan source) or the run's. No figure is worked out here.
 */
import { PlanRail, changeAction, EditField, UndoToast, fill, Button, LinkButton, Sentence } from '../../components/index.js';
import { LOCK_DATE } from '../../components/facts.js';
import { ADVICE_SHORT } from '../../copy/common.js';
import { planView, planSavingView } from '../../state/select.js';
import { href } from '../../router/routes.js';
import { PLAN } from '../../copy/plan.js';
import { SAVING as W } from '../../copy/saving.js';
import { fillMarked } from '../../components/PlanFigures.jsx';
import { slotFactsOf } from '../../components/facts.js';
import { Fact } from '../../../reading/Mark.jsx';
import { SAVER_MARKS, saverSlotsOf } from '../../../reading/sentenceMarks.js';
import { HOME } from '../../copy/home.js';

/** A way of drawing named inside a sentence ("your plan draws by full gilt ladder"): its name, the first letter small. */
const wayWords = (id) => { const n = String(PLAN.strategies[id] || id || ''); return n.charAt(0).toLowerCase() + n.slice(1); };

const w = PLAN.page;
const keepFocus = { onMouseDown: (e) => e.preventDefault() };
const T = 'plan.saving';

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

/** "How tax relief works, and your salary": a closed block with the person's own figures (save.relief). */
function Relief({ V, open, dispatch }) {
  return (
    <section class="plan-section saving-relief" data-section="relief" data-testid={`${T}.relief`}>
      <h3>{W.sections.relief}</h3>
      <div class="actions-row"><Button testid={`${T}.relief.open`} kind="quiet" aria-expanded={open ? 'true' : 'false'} aria-controls={open ? `${T}.relief.box` : undefined} onClick={() => dispatch({ type: 'ui/toggle', id: 'savingRelief' })} {...keepFocus}>{open ? w.close : W.sections.relief}</Button></div>
      {open && (
        <div id={`${T}.relief.box`} data-testid={`${T}.relief.box`}>
          <p class="note">{W.relief.lead}</p>
          <ul class="plan-lines">{V.relief.map((l, i) => <li key={i} class="plan-line" data-line={l.id}>{fill(W.relief[l.id] || '', l.slots)}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

const VERDICT_BANDS = ['yes', 'close', 'no'];

/**
 * "Are you paying in enough?" (research/saving-enough-and-check-in.md 2, 3, 4.4; release step R2): question B's own answer
 * on the plan's figures, in B's own sentences — the verdict and how far from the aim, then what would be enough — with the
 * words around it: the aim in the plan's own unit, how what goes in is read, where the pot came from. Draws only: the run
 * is the worker's (effects/saver.js), the reading the plan source's.
 */
function Verdict({ V, planId, dispatch }) {
  const t = W.verdict;
  const v = V.verdict;
  if (!v || (!v.ok && (v.why === 'readonly' || v.why === 'notSaving'))) return null;
  const head = <h2 id="saving-verdict-title">{t.title}</h2>;
  if (!v.ok) {
    return (
      <section class="block plan-section saving-verdict" data-section="verdict" data-testid={`${T}.verdict`} data-why={v.why} aria-labelledby="saving-verdict-title">
        {head}
        {v.why === 'noAim'
          ? <p class="note" data-testid={`${T}.verdict.noAim`}>{t.noAim} <a href={href.plan(planId, 'spend')}>{t.noAimLink}</a></p>
          : <p class="note" data-testid={`${T}.verdict.invalid`}>{t.invalid} <a href={href.plan(planId, 'about')}>{t.aboutLink}</a></p>}
      </section>
    );
  }
  const run = V.run || { status: 'working', result: null };
  const result = run.result;
  const n = v.notes || {};
  const s = (result && result.sentences) || {};
  const band = result && result.verdict && result.verdict.band;
  const hasVerdict = !!(s.verdictHead && s.verdictLine && VERDICT_BANDS.includes(band));
  const riseText = n.rise ? fill(n.rise.pct === '0' ? t.rise.none : t.rise[n.rise.path], { pct: n.rise.pct }) : null;
  const status = run.status === 'final' ? 'final' : run.status === 'failed' ? 'failed' : 'working';
  // B refused the plan's figures (a rule between them, such as the end age before the stop): said plainly, nothing drawn
  const refused = !!result && result.status === 'invalid';
  return (
    <section class="block plan-section saving-verdict" data-section="verdict" data-testid={`${T}.verdict`} data-status={status} data-verdict={band || undefined} aria-labelledby="saving-verdict-title" aria-busy={status === 'working' ? 'true' : undefined}>
      {head}
      {v.ifSaved && <p class="notice" role="status" data-testid={`${T}.verdict.ifSaved`}>{t.ifSaved}</p>}
      <p class="note">{t.lead}</p>
      {/* the aim as the income reading says the plan's first step (step F2): one figure in both views, marked */}
      {n.aimYearly && <p class="note" data-testid={`${T}.verdict.aim`}>{fillMarked(t.aim, n, slotFactsOf('saving.verdict.aim'))}</p>}
      {/* a couple's plan is read on its own until two plans are read together (release step R5): said, so the answer is
          never taken for the household's */}
      {n.couple && <p class="note" data-testid={`${T}.verdict.couple`}>{t.couple}</p>}
      {/* a plan that draws by another way: the verdict is worked out as if drawn from pots (7.10.0), and says so */}
      {n.way && <p class="note" data-testid={`${T}.verdict.way`} data-way={n.way}>{fill(t.way, { way: wayWords(n.way) })}</p>}
      {status === 'failed' && (
        <div class="notice" role="alert" data-testid={`${T}.verdict.failed`}>
          <p>{run.reason === 'noWorker' ? t.noWorker : t.failed}</p>
          {run.reason !== 'noWorker' && <div class="actions-row"><Button testid={`${T}.verdict.retry`} kind="plain" onClick={() => dispatch({ type: 'saver/retry' })}>{t.retry}</Button></div>}
        </div>
      )}
      {status === 'working' && <p class="working-note" role="status" data-testid={`${T}.verdict.working`}>{t.working}</p>}
      {result && hasVerdict && (
        <div class="answer-region" data-region="answer" data-answer={status}>
          <div class="headline" data-headline="verdict">
            <div class={`band verdict is-${band}`} data-verdict={band}>
              <Fact id="saver.verdict"><Sentence s={s.verdictHead} source={result} class="figure" marks={SAVER_MARKS.head} /></Fact>
            </div>
            <Sentence s={s.verdictLine} source={result} class="line" data-sentence="verdict" marks={SAVER_MARKS.line} />
          {s.verdictEnough && <Sentence s={s.verdictEnough} source={result} class="line enough-now" data-sentence="verdict-enough" marks={SAVER_MARKS.lineEnough} />}
            {/* (7.26.1) a way that buys its income, whose middle pot at the stop cannot buy it: the home's one line */}
            {V.middleNoBuy && <p class="line" data-line="middleNoBuy" data-testid={`${T}.verdict.middleNoBuy`}>{fill(HOME.saver.lines.middleNoBuy, V.middleNoBuy.slots)}</p>}
            {/* (ruling Z4) what goes in now as a share of pay: the home's line, from the one reading (saverBlock.js payInSharesOf) */}
            {V.shares && V.shares.now && <p class="line" data-line="nowShare" data-testid={`${T}.verdict.nowShare`}>{fillMarked(HOME.saver.lines.nowShare, V.shares.now.slots, saverSlotsOf('nowShare'))}</p>}
            {s.verdictFour && <Sentence s={s.verdictFour} source={result} class="four" data-testid={`${T}.verdict.four`} />}
            {s.income && <Sentence s={s.income} source={result} class="income" data-testid={`${T}.verdict.income`} marks={SAVER_MARKS.income} />}
            {s.atAim && <Sentence s={s.atAim} source={result} class="bad" />}
          </div>
          {s.enoughHead && (
            <div class="enough" data-enough={result.enough ? result.enough.how : undefined}>
              <h3><Sentence s={s.enoughHead} source={result} as="span" marks={SAVER_MARKS.enoughHead} /></h3>
              {V.shares && V.shares.enough && <p class="line" data-line="enoughShare" data-testid={`${T}.verdict.enoughShare`}>{fillMarked(HOME.saver.lines.enoughShare, V.shares.enough.slots, saverSlotsOf('enoughShare'))}</p>}
              {s.enoughLine && <Sentence s={s.enoughLine} source={result} class="enough-line" data-testid={`${T}.enough.line`} />}
              {s.enoughFour && <Sentence s={s.enoughFour} source={result} class="enough-four" />}
              {s.enoughPaused && <Sentence s={s.enoughPaused} source={result} class="note" />}
              {s.enoughMatch && <Sentence s={s.enoughMatch} source={result} class="note" />}
            </div>
          )}
        </div>
      )}
      {refused && <p class="note" data-testid={`${T}.verdict.invalid`}>{t.invalid} <a href={href.plan(planId, 'about')}>{t.aboutLink}</a></p>}
      {result && !hasVerdict && !refused && (
        <div class="answer-region" data-region="answer" data-answer={status}>
          {s.head && <Sentence s={s.head} source={result} class="figure" />}
          {s.line && <Sentence s={s.line} source={result} class="line" />}
          {s.bad && <Sentence s={s.bad} source={result} class="bad" />}
        </div>
      )}
      {n.share && <p class="note" data-testid={`${T}.verdict.share`}>{fill(t.share, n.share)}</p>}
      {riseText && <p class="note" data-testid={`${T}.verdict.rise`}>{riseText}</p>}
      <p class="note">{t.draws} <a href={href.plan(planId, 'lasts')}>{t.drawsLink}</a></p>
      <p class="advice">{ADVICE_SHORT}</p>
    </section>
  );
}

/** What the pot could be by the stop (step F1: the one model, the saving lives every test uses, src/reading/atStop.js). */
function Pot({ V }) {
  const P = W.pot;
  if (!V.ages.known) return <p class="notice" role="status" data-testid={`${T}.pot.noAges`}>{W.agesNone}</p>;
  if (!V.ages.stillSaving) return <p class="note" data-testid={`${T}.pot.stopped`}>{W.stopped}</p>;
  return (
    <section class="plan-section saving-pot" data-section="pot" data-testid={`${T}.pot`}>
      <h3>{W.sections.pot}</h3>
      <p class="note">{P.lead}</p>
      {V.atStop && <p class="note" data-testid={`${T}.pot.atStop`}>{fillMarked(V.atStop.locked ? P.atStopLocked : P.atStop, V.atStop, slotFactsOf('saving.atStop'))}</p>}
      <p class="note" data-testid={`${T}.pot.potNow`} data-from={V.potNow.line.id}>{fillMarked(P.potNow[V.potNow.line.id] || '', V.potNow.line.slots, slotFactsOf('saving.potNow'))}</p>
      {V.rows.length > 0 && (
        <div class="table-wrap">
          <table class="way-table saving-table" data-testid={`${T}.pot.table`}>
            <thead><tr><th scope="col">{P.columns.age}</th><th scope="col">{P.columns.low}</th><th scope="col">{P.columns.mid}</th><th scope="col">{P.columns.high}</th><th scope="col">{P.columns.paidIn}</th>{V.isaLine && <th scope="col">{P.columns.isa}</th>}</tr></thead>
            <tbody>
              {V.rows.map((r) => (
                <tr key={r.age} data-age={r.age} class={r.last ? 'is-last' : undefined} data-low={r.raw.low} data-mid={r.raw.mid} data-high={r.raw.high}>
                  <th scope="row">{r.age}</th><td>{r.low}</td><td>{r.mid}</td><td>{r.high}</td><td>{r.paidIn}</td>{V.isaLine && <td>{r.isa}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p class="note" data-testid={`${T}.pot.charges`}>{V.rates.charges ? fill(P.charges, V.rates) : P.chargesNone}</p>
      {V.isaLine && <p class="note" data-testid={`${T}.pot.isa`}>{fill(P.isa[V.isaHow] || P.isa.before, { isaMonthly: V.isaMonthly })}</p>}
      {V.warnings.length > 0 && <ul class="plan-lines" data-testid={`${T}.pot.warnings`}>{V.warnings.map((id) => <li key={id} class="plan-line notice" data-warning={id}>{P.warnings[id]}</li>)}</ul>}
    </section>
  );
}

/** "Record this month's pot" (save.pot-record): the boxes and "Record it"; the records, newest first. */
function Records({ V, planId, dispatch, F }) {
  const R = W.records;
  return (
    <section class="plan-section saving-records" data-section="records" data-testid={`${T}.records`} data-count={V.recordsCount}>
      <h3>{W.sections.records}</h3>
      <p class="note">{R.lead}</p>
      {/* a saving plan whose change-over is still to come (research/plan-start.md §2 J): its first month is later */}
      {V.notYet && <p class="note" data-testid={`${T}.notYet`}>{fill(W.notYet, V.notYet)}</p>}
      {V.editable && (
        <div class="saving-record-boxes">
          {F('record.month')}
          {F('record.pension')}
          {F('record.isa')}
          {F('record.gia')}
          <div class="actions-row">
            <Button testid={`${T}.record`} kind="plain" onClick={() => dispatch({ type: 'plan/record', planId })} disabled={!!V.saving} {...keepFocus}>{R.button}</Button>
            {V.recordProblem && <span class="error" data-testid={`${T}.record.problem`}>{W.errors['record.pension'][V.recordProblem] || W.errors['record.month'][V.recordProblem] || W.problems.problems}</span>}
          </div>
        </div>
      )}
      {V.records.length === 0 && <p class="note" data-testid={`${T}.records.none`}>{R.none}</p>}
      {V.records.length > 0 && (
        <div class="table-wrap">
          <table class="way-table saving-table" data-testid={`${T}.records.table`}>
            <thead><tr><th scope="col">{R.columns.month}</th><th scope="col">{R.columns.pension}</th><th scope="col">{R.columns.isa}</th><th scope="col">{R.columns.gia}</th><th scope="col">{R.columns.total}</th></tr></thead>
            <tbody>{V.records.map((r) => <tr key={r.date} data-month={r.date}><th scope="row">{r.month}</th><td>{r.pension}</td><td>{r.isa == null ? '—' : r.isa}</td><td>{r.gia}</td><td>{r.total}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {V.recordsCount > 36 && <p class="note">{fill(R.more, { n: String(V.recordsCount), s: 's' })}</p>}
    </section>
  );
}

/**
 * "What you want" (7.12.0): the amount to spend a month after tax and the age you stop, the first thing on the page, saved
 * with what goes in by the one Save. A locked plan says them, and how they change.
 */
function Want({ V, planId, dispatch, leave }) {
  const t = W.want;
  const wv = V.want;
  if (!wv) return null;
  return (
    <section class="income-section saving-want" data-section="want" data-testid={`${T}.want`} data-locked={wv.locked ? '1' : '0'}>
      <h2>{t.title}</h2>
      {wv.locked || !V.editable ? (
        <p class="note" data-testid={`${T}.want.said`}>{fill(t.locked, wv.saved)}</p>
      ) : (
        <>
          <p class="note">{t.lead}</p>
          {wv.fields.map((f) => <EditField key={f.path} step="saving" f={f} words={t.fields[f.path]} errors={t.errors[f.path]} source={null} planId={planId} dispatch={dispatch} onLeave={leave} />)}
          {wv.stepAge && <p class="note" data-testid={`${T}.want.inForce`}>{fill(t.inForce, { age: wv.stepAge })}</p>}
          {wv.laterAge && !wv.stepAge && <p class="note" data-testid={`${T}.want.later`}>{fill(t.later, { age: wv.laterAge })}</p>}
        </>
      )}
    </section>
  );
}

const toastText = (toast) => {
  if (toast.kind === 'undone') return W.toast.undone;
  if (toast.kind === 'unchanged') return W.toast.unchanged;
  const line = toast.line;
  if (line && W.toast[line.id]) return fill(W.toast[line.id], line.slots || {});
  return W.toast.savedShort;
};

export function SavingScreen(state, dispatch) {
  const view = planView(state);
  const V = planSavingView(state);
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
  const onChange = (place, id = view.id, month = null) => dispatch(changeAction(id, place, href.plan(view.id, 'saving'), month));
  const rail = <PlanRail view={view} state={state} dispatch={dispatch} onChange={onChange} />;
  const back = href.plan(view.id, 'plan');
  const step = view.steps.find((s) => s.id === 'saving') || null;
  const field = (path) => V.fields.find((f) => f.path === path);
  const sourceText = V.savedAt ? fill(W.source.saved, { date: V.savedAt }) : W.source.savedUndated;
  // (7.12.0, lead decisions 1 and 9) a box left with a change ready to save is saved then — the same one write as Save, so the
  // plan's name, the rail, the stop line and the pot table follow at once, and nothing typed is lost on leaving the page. A
  // month being recorded is its own press ("Record it"), never saved by leaving a box.
  // (whether it is ready is the write's to judge, on the boxes as they are then — this page's drawing may be a moment behind)
  const leave = () => { if (V.editable) dispatch({ type: 'plan/save', planId, auto: true }); };
  const F = (path, more = {}) => <EditField step="saving" f={field(path)} words={W.fields[path]} errors={W.errors[path]} source={null} planId={planId} dispatch={dispatch} {...(path.startsWith('record.') ? {} : { onLeave: leave })} {...more} />;
  const problem = V.problem ? (W.problems[V.problem] || W.problems.failed) : null;
  const onSubmit = (e) => {
    e.preventDefault();
    const root = e.currentTarget;
    dispatch({ type: 'plan/save', planId });
    const firstPath = Object.keys(V.errors).find((p) => !p.startsWith('record.'));
    if (!firstPath) return;
    const el = root.querySelector(`[id="plan.saving.${firstPath}"]`) || root.querySelector(`[name="plan.saving.${firstPath}"]:checked`) || root.querySelector(`[name="plan.saving.${firstPath}"]`);
    if (el) el.focus();
  };
  const onCancel = () => dispatch({ type: 'plan/cancel', planId });
  return {
    question: null, rail, full: false,
    content: (
      <>
        <Head view={view} />
        <h1 tabIndex={-1} data-testid="plan.step.saving">{W.title}</h1>
        {step && !step.listed && <p class="note" data-testid="plan.notListed">{w.notListed}</p>}
        <p class="lead">{W.lead}</p>
        {V.ages.line && <p class="note" data-testid={`${T}.ages`}>{fillMarked(W.ages[V.ages.line.id], V.ages.line.slots, slotFactsOf('saving.' + V.ages.line.id))}</p>}
        {V.locked && <p class="note" data-testid={`${T}.notFrozen`}>{W.notFrozen}</p>}
        {/* money taken from a pension flexibly, carried from a plan drawn on and closed (research/plan-start.md §2 J) */}
        {V.allowance && <p class="notice" data-testid={`${T}.allowance`} data-over={V.allowance.over ? '1' : '0'}>{fill(W.allowance, V.allowance)}{V.allowance.over ? ' ' + fill(W.allowanceOver, V.allowance) : ''}</p>}
        {V.readonly && <p class="notice" role="status" data-testid={`${T}.readonly`}>{W.readonly}</p>}
        <form class="ask about-form income-form saving-form" noValidate onSubmit={onSubmit} data-region="plan-saving" data-editable={V.editable ? '1' : '0'}>
          <Want V={V} planId={planId} dispatch={dispatch} leave={leave} />
          <Verdict V={V} planId={planId} dispatch={dispatch} />
          {V.editable ? (
            <section class="income-section" data-section="payIn">
              <h2>{W.sections.payIn}</h2>
              <p class="plan-source" data-testid={`${T}.source`}>{sourceText}</p>
              {F('netMonthly')}
              {F('employerMonthly')}
              {F('isaMonthly')}
              {F('escalationPct')}
              {F('schemeType')}
              {F('salary')}
              {F('potNow')}
              {problem && <p class="notice" role="alert" data-testid={`${T}.problem`} data-problem={V.problem}>{problem}</p>}
              <div class="actions-row about-actions">
                <Button testid={`${T}.save`} kind="primary" type="submit" disabled={!!V.saving} {...keepFocus}>{V.saving && V.saving.kind === 'save' ? W.saving : W.buttons.save}</Button>
                <Button testid={`${T}.cancel`} kind="quiet" onClick={onCancel} {...keepFocus}>{W.buttons.cancel}</Button>
              </div>
            </section>
          ) : (
            <section class="income-section" data-section="payIn">
              <h2>{W.sections.payIn}</h2>
              <ul class="plan-lines">
                {['netMonthly', 'employerMonthly', 'isaMonthly', 'escalationPct', 'salary', 'potNow'].map((p) => { const f = field(p); return f && f.saved ? <li key={p} class="plan-line" data-line={'saving.' + p}>{W.fields[p].label}: {f.saved}</li> : null; })}
                <li class="plan-line" data-line="saving.schemeType">{W.fields.schemeType.label}: {W.fields.schemeType.options[V.scheme]}</li>
              </ul>
            </section>
          )}
          <Relief V={V} open={state.ui.open.includes('savingRelief')} dispatch={dispatch} />
          <Pot V={V} />
          <Records V={V} planId={planId} dispatch={dispatch} F={F} />
          {/* the full view says the same answer (7.12.0, src/ui/saverAnswerUi.js): a quiet link to it */}
          <section class="plan-section" data-section="onCourse">
            <h3>{W.sections.onCourse}</h3>
            <p class="note">{W.onCourse.lead}</p>
            {!V.readonly && <div class="actions-row"><Button testid={`${T}.onCourse`} kind="quiet" onClick={() => onChange('onCourse')}>{W.onCourse.button}</Button></div>}
          </section>
        </form>
        <div class="actions-row">
          <LinkButton testid={`${T}.back`} kind="quiet" href={back}>{W.buttons.back}</LinkButton>
        </div>
        <UndoToast prefix={T} toast={V.toast} text={V.toast ? toastText(V.toast) : ''} words={W.buttons}
          onUndo={() => dispatch({ type: 'plan/undo', planId })} onClose={() => dispatch({ type: 'plan/toastClose' })} />
      </>
    )
  };
}

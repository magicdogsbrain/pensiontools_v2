/**
 * "Bring your plans up to date" (7.25.0) in the simple view: the same page as the full view's (src/ui/upToDatePage.js), from
 * the same reading (storage/upToDate.js upToDateOf, read by the plan source) and the same words
 * (copy/upToDate.js). App draws it in place of whatever the address names while it is shown (select.js
 * upToDateView): there is no way round it. Draws only; the plan write effect does both controls.
 */
import { Button } from '../components/index.js';
import { upToDateView } from '../state/select.js';
import { UP_TO_DATE as W, whyOf } from '../copy/upToDate.js';

const T = 'upToDate';

export function UpToDateScreen(state, dispatch) {
  const v = upToDateView(state) || { plans: [], ui: {} };
  const ui = v.ui || {};
  const busy = !!ui.busy;
  const press = <Button testid={`${T}.press`} kind="primary" onClick={() => { if (!busy) dispatch({ type: 'upToDate/press' }); }} aria-disabled={busy ? 'true' : undefined}>{busy ? W.pressing : W.press}</Button>;
  if (ui.result) {
    const failed = ui.result.failed;
    const anyDone = (ui.count || 0) > 0;   // plans brought up to date by the press
    return {
      question: null, rail: false, full: false,
      content: (
        <section data-testid={T} data-up-to-date="result">
          <h1 tabIndex={-1}>{W.title}</h1>
          {!failed.length && <p class="lead" data-testid={`${T}.done`} role="status">{W.done(ui.count || 1)}</p>}
          {failed.length > 0 && anyDone && <p class="lead" data-testid={`${T}.done`} role="status">{W.partDone}</p>}
          {failed.length > 0 && (
            <>
              <h2>{W.cannotHead}</h2>
              <ul data-testid={`${T}.failed`}>{failed.map((f) => <li key={f.id}>{W.cannot(f.name, whyOf(f.problem))}</li>)}</ul>
            </>
          )}
          <p>{ui.result.done ? <Button testid={`${T}.carryOn`} kind="primary" onClick={() => dispatch({ type: 'upToDate/carryOn' })}>{W.carryOn}</Button> : press}</p>
        </section>
      )
    };
  }
  const ready = v.plans.filter((p) => !p.problem), failed = v.plans.filter((p) => p.problem);
  return {
    question: null, rail: false, full: false,
    content: (
      <section data-testid={T}>
        <h1 tabIndex={-1}>{W.title}</h1>
        <p class="lead">{W.lead(ready.length)}</p>
        <p>{W.why}</p>
        <p><strong>{W.noMove}</strong></p>
        {ready.map((p) => (
          <div key={p.id} data-testid={`${T}.plan`} data-plan-id={p.id}>
            <h2>{W.writesFor(p.name)}</h2>
            {p.lines.length ? <ul>{p.lines.map((l, i) => <li key={i}>{l}</li>)}</ul> : <p>{W.nothingFor}</p>}
          </div>
        ))}
        {failed.length > 0 && (
          <>
            <h2>{W.cannotHead}</h2>
            <ul data-testid={`${T}.failed`}>{failed.map((p) => <li key={p.id}>{W.cannot(p.name, W.whyRead)}</li>)}</ul>
          </>
        )}
        <p>{W.until}</p>
        <p class="note">{W.downloadNote}</p>
        <p><Button testid={`${T}.download`} onClick={() => dispatch({ type: 'upToDate/download' })}>{W.download}</Button></p>
        {ui.downloaded && <p class="note" role="status" data-testid={`${T}.downloaded`}>{W.downloaded(ui.downloaded)}</p>}
        {ui.downloadFailed && <p role="alert">{W.downloadFailed}</p>}
        {ui.readFailed && <p role="alert">{W.readFailed}</p>}
        <p>{press}</p>
      </section>
    )
  };
}

/**
 * Small words in a plan's last year, and for a plan with no years left (the note list, C):
 *   - "pays in full for all 1 years": one helper for a run's whole years (fromHereView.allYearsWords), "the 1 year" for one;
 *   - Try a strategy: a plan with no years left fills its years box with none (it filled 0) and says its one sentence; no years
 *     in the box, on any plan, runs nothing (src/ui/tryBoxes.js tryNothingWords);
 *   - From here: no years in the box runs nothing (it ran one year);
 *   - Try the bad years: a plan with no years left says "nothing to try" once, with no rows, and tries no other row.
 * Made-up Pat (tests/helpers/patEnded.js) and Alex.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { allYearsWords, yearsPaidWords } from '../src/ui/fromHereView.js';
import { lastsSentenceOf } from '../src/ui/reviewView.js';
import { tryNothingWords, tryYearsFillOf, NO_YEARS_WORDS } from '../src/ui/tryBoxes.js';
import { installStressPanel, resetStressPanelMemory, endedOf } from '../src/ui/stressPanelUi.js';
import { stressKeyOf, stressPanelView } from '../src/answers/plan/stressPanel.js';
import { STRESS } from '../src/v7/copy/stressPanel.js';
import { patEndedPlan } from './helpers/patEnded.js';

describe('a run\'s whole years, said once', () => {
  it('"all 20 years", and one year as one', () => {
    expect(allYearsWords(20)).toBe('all 20 years');
    expect(allYearsWords(1)).toBe('the 1 year');
    expect(yearsPaidWords({ years: 1, short: 0 })).toBe('the 1 year');
    expect(yearsPaidWords({ years: 1, short: 1, yearsPaid: 0.5, yearsPaidExact: 0.5 })).toBe('0.5 of the 1 year');
  });
  it('the Review\'s one-future sentence with one year left', () => {
    const rv = { lasts: { futures: 1, years: 1, endAge: 94, short: 0, timing: null }, onHeld: false };
    expect(lastsSentenceOf(rv)).toBe('From today\'s figures the plan pays in full for the 1 year, to age 94.');
    expect(lastsSentenceOf({ ...rv, lasts: { ...rv.lasts, years: 20 } })).toBe('From today\'s figures the plan pays in full for all 20 years, to age 94.');
  });
  it('no page builds "for all N years" by hand', () => {
    for (const f of ['src/ui/reviewView.js', 'src/ui/fromHereView.js', 'src/ui/heldAtLockView.js']) expect(readFileSync(f, 'utf8'), f).not.toMatch(/in full for all ' \+/);
  });
});

describe('Try a strategy and From here with no years', () => {
  const ended = { ended: true, words: 'Your plan runs to age 90, and its last tax year, 2025/26, is behind you: it has no years left, so there is nothing left to test.', box: { years: 0 } };
  const drawing = { ended: false, box: { years: 12 } };
  it('a plan with no years left: its one sentence, and the years box filled with none (never 0)', () => {
    expect(tryNothingWords(ended, 0)).toBe(ended.words);
    expect(tryNothingWords(ended, 5)).toBe(ended.words);
    expect(tryYearsFillOf(ended, 30)).toBe('');
  });
  it('no years in the box: nothing is run, on any plan', () => {
    expect(tryNothingWords(drawing, 0)).toBe(NO_YEARS_WORDS);
    expect(tryNothingWords(null, 0)).toBe(NO_YEARS_WORDS);
    expect(tryNothingWords(drawing, 12)).toBe(null);
    expect(tryNothingWords(null, 30)).toBe(null);
    expect(tryYearsFillOf(drawing, 30)).toBe(12);
    expect(tryYearsFillOf(null, 30)).toBe(30);
    expect(NO_YEARS_WORDS).not.toMatch(/should|must|please/i);
  });
  it('the shell asks the one helper before it runs, and From here runs nothing with no years (it ran one)', () => {
    const html = readFileSync('index.html', 'utf8');
    expect(html).toMatch(/const miss = tryNothingWords\(window\._tryToday, readTryBoxes\(\)\.years\) \|\| missingWords\(/);
    expect(html).toMatch(/document\.getElementById\('tryYears'\)\.value = tryYearsFillOf\(window\._tryToday, s\.duration\);/);
    const fh = readFileSync('src/ui/fromHereUi.js', 'utf8');
    expect(fh).toMatch(/if \(!\(Math\.round\(val\('fhYears'\)\) >= 1\)\) \{ out\.innerHTML = b\.T && b\.T\.ended \? '' : '<div class="alert alert-info" data-fh-no-years="1">' \+ esc\(NO_YEARS_WORDS\) \+ '<\/div>'; return; \}/);
  });
});

describe('Try the bad years on a plan with no years left', () => {
  const TODAY = '2026-12-11';
  beforeEach(() => resetStressPanelMemory());
  it('the Run button is not offered: the one sentence stands in its place, once, and pressing runs nothing', async () => {
    // (7.44.0) her age given on 1 June 2026 (90, a birthday in May): 64 in 2000/01, the first year's age the plan saved
    const plan = patEndedPlan({ currentAgeAsOf: '2026-06-01' });
    let stored = JSON.parse(JSON.stringify(plan));
    document.body.innerHTML = '<span id="stressPanelTitle">x</span><p id="stressPanelLead">x</p><button id="stressPanelRun">x</button><div id="stressPanelRows"></div>';
    const asked = [];
    const w = { document };
    installStressPanel(w, {
      scenario: async () => JSON.parse(JSON.stringify(stored)), persist: async () => {}, toast: () => {}, named: async () => {},
      run: async (type, payload) => { asked.push(payload.row); return { id: payload.row, key: stressKeyOf(payload.plan, payload.today), na: 'ended', runs: 0, basis: { today: TODAY } }; },
      canRun: () => true, today: () => TODAY
    });
    await w.drawStressPanel();
    const T = endedOf(plan, TODAY);
    expect(T && T.words).toBe('Your plan runs to age 90, and its last tax year, 2025/26, is behind you: it has no years left, so there is nothing left to test.');
    const btn = document.getElementById('stressPanelRun');
    expect(btn.hidden).toBe(true);
    expect(btn.disabled).toBe(true);
    const box = document.getElementById('stressPanelRows');
    expect(box.querySelectorAll('#stressEnded').length).toBe(1);
    expect(box.querySelector('#stressEnded').textContent).toBe(T.words);
    await w.runStressPanel();
    expect(asked).toEqual([]);
    expect(box.querySelectorAll('.stress-row').length).toBe(0);
    expect(box.textContent.split(T.words).length - 1).toBe(1);
    // the row's own answer, where a run is asked for all the same (the worker's 'ended'), still says it once with no rows
    const v = stressPanelView(plan, { asPlanned: { id: 'asPlanned', key: stressKeyOf(plan, TODAY), na: 'ended' } }, { today: TODAY });
    expect(v.ended).toEqual({ id: 'na.ended' });
    expect(v.rows).toEqual([]);
  });
  it('a plan with years left is offered the button', async () => {
    const plan = patEndedPlan({ years: 27 });
    expect(endedOf(plan, TODAY)).toBeNull();
  });
});

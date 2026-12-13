/**
 * "Your household", once checked, says what the check starts from (7.12.0): each plan's pension and ISA at its own start,
 * and their sum, beside the verdict — so a change of stop age shows where it moves the check. The named state
 * household-ran (fictional), its reading refreshed as the plan source does.
 */
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { h, render } from 'preact';
import { App } from '../../../src/v7/App.jsx';
import { visibleText } from '../render/checkScreen.js';
import { reduce } from '../../../src/v7/state/reduce.js';
import { initialState } from '../../../src/v7/state/initial.js';
import { A } from '../../../src/v7/state/actions.js';
import { viewFor } from '../../../src/v7/effects/planSource.js';

const load = (name) => JSON.parse(readFileSync(join(process.cwd(), 'tests/v7/states/plan', `${name}.json`), 'utf8'));
const money = (s) => Number(String(s).replace(/[£,]/g, ''));

describe('the household check says what it starts from', () => {
  it('household-ran: "The check starts from £T in pensions and ISAs: £a in ‘A’ …, and £b in ‘B’ …", with T = a + b', () => {
    const stored = load('household-ran');
    let state = reduce(initialState({ today: stored.env.today, build: 'test' }), { type: A.STATE_REPLACE, state: stored });
    state = reduce(state, { type: A.PLANS_VIEW, view: viewFor(state) });
    const root = document.createElement('div'); root.id = 'app';
    render(h(App, { state, dispatch: () => {} }), root);
    const line = root.querySelector('[data-testid="plan.household.starts"]');
    expect(line).not.toBe(null);
    // (7.20.0) one plan here starts later (the saver's pots are at its stop): two dates, so the two are said apart, never added up
    const m = /^The check starts from (£[\d,]+) in pensions and ISAs in ‘.+?’ now, and (£[\d,]+) in ‘.+?’ from the month work stops: two dates, so the two are not added up\.$/.exec(visibleText(line).trim());
    expect(m).not.toBe(null);
    expect(visibleText(line)).not.toMatch(new RegExp('£' + (money(m[1]) + money(m[2])).toLocaleString('en-GB')));
  });
});

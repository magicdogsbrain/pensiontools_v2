/**
 * (7.36.0, not-fixed item 4) Settings' Save with "Your forecast" (or "The full amount") chosen: a Save that changes nothing
 * changes nothing. On the base a plan with no date saved whose yearly State Pension figure is not its weekly one × 52 (the
 * plan counts the yearly one, and Settings' yearly box shows it) had its yearly figure rewritten as weekly × 52 by a Save
 * that touched nothing, so the plan's test counted another figure. Now what the yearly box shows is what is saved and
 * counted. Every person and figure is made up (Kim).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { spKindForSave } from '../src/ui/spKindBox.js';
import { spYearlyBoxValue, stressFormSpSettingsOf } from '../src/ui/stressFormSp.js';
import { spYearlyOf } from '../src/services/StatePensionStart.js';

const KIM = { currentAge: 62, currentAgeAsOf: '2026-05-01', spStartDate: null, spWeeklyAmount: 200, statePension: 11000.5, firstTaxYear: 2026, shapeAgeNow: 62 };
const saveOf = (s, kind, weeklyBox, yearlyBox) => ({ ...s, ...spKindForSave(kind, weeklyBox, s, yearlyBox) });

describe('a Save that changes nothing', () => {
  it('Kim, no date, £200 a week and £11,000.50 a year saved: the box shows £11,001, the Save keeps £11,000.50, the plan counts it', () => {
    expect(spYearlyOf(KIM)).toMatchObject({ yearly: 11000.5, differs: true });
    const box = spYearlyBoxValue(200, KIM);
    expect(box).toBe(11001);
    const after = saveOf(KIM, 'forecast', '200', String(box));
    expect(after.statePension).toBe(11000.5);
    expect(spYearlyOf(after).yearly).toBe(spYearlyOf(KIM).yearly);
  });
  it('the weekly box changed (the yearly box follows it): weekly × 52, as always', () => {
    expect(saveOf(KIM, 'forecast', '210', '10920').statePension).toBe(10920);
  });
  it('the yearly box typed: what it shows', () => {
    expect(saveOf(KIM, 'forecast', '200', '10400').statePension).toBe(10400);
    expect(saveOf(KIM, 'forecast', '200', '10800').statePension).toBe(10800);
  });
  it('a weekly figure that makes the yearly one, or no yearly box given (a fact change): weekly × 52, as always', () => {
    const same = { ...KIM, statePension: 10400 };
    expect(saveOf(same, 'forecast', '200', '10400').statePension).toBe(10400);
    expect(saveOf(KIM, 'forecast', '200').statePension).toBe(10400);
  });
  it('the Stress form reads the State Pension as Save writes it', () => {
    const boxes = { ssSpKind: 'forecast', ssSpWeeklyAmount: '200', ssSpAnnualAmount: '11001', ssSpStartDate: '', shapeAgeNow: '62' };
    const doc = { getElementById: (id) => (id in boxes ? { value: boxes[id] } : null) };
    const s = stressFormSpSettingsOf(doc, { _ssTiming: { settings: KIM, firstTaxYear: 2026 } });
    expect(s.statePension).toBe(11000.5);
  });
  it('Settings\' Save hands the page\'s boxes over by id: the yearly box is read', () => {
    const boxes = { ssSpAnnualAmount: '11001' };
    expect(spKindForSave('forecast', '200', KIM, (id) => boxes[id]).statePension).toBe(11000.5);
    expect(readFileSync('index.html', 'utf8')).toContain("spKindForSave(document.getElementById('ssSpKind')?.value, document.getElementById('ssSpWeeklyAmount').value, _curSS, (id) => document.getElementById(id)?.value)");
  });
});

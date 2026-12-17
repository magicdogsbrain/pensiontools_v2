/**
 * (F1d) The Stress form's State Pension, read by the State Pension's one reader (services/StatePensionStart.js), so the form's
 * floor of income that comes anyway and the age its gilts are bought to count it as the plan's test does: one with no date
 * saved from its day, its first tax year's share in the year it starts.
 *
 *   stressFormSpSettingsOf(doc, win)            the plan's settings as the form holds them now: the saved settings (the
 *                                               person's age, the day it was recorded, an age typed) with the form's State
 *                                               Pension (as Save writes it: spKindForSave), start age, first tax year, other
 *                                               income, final-salary pension and income streams
 *   spBridgeAgeDefaultOf(doc, win, now)         the age "Gilts to State Pension" buys to when none was chosen: the plan's own
 *                                               State Pension age, as the run reads it (bridgeAgeDefaultOf)
 *   formGuaranteedAtYear(doc, win, y, now)      guaranteed gross income in plan year y (answers/plan/spend.js
 *                                               guaranteedAtYear): the income shape is total income, so a step never sensibly
 *                                               falls below it
 */
import { spKindForSave } from './spKindBox.js';
import { spPlanYearsOf, bridgeAgeDefaultOf, spYearlyOf } from '../services/StatePensionStart.js';
import { guaranteedAtYear } from '../answers/plan/spend.js';

export function stressFormSpSettingsOf(doc, win) {
  const box = (id) => doc.getElementById(id);
  const g = (id) => +box(id)?.value || 0;
  const base = (win._ssTiming && win._ssTiming.settings) || {};
  return {
    ...base, ...spKindForSave(box('ssSpKind')?.value, box('ssSpWeeklyAmount')?.value, base, (id) => box(id)?.value), spStartDate: box('ssSpStartDate')?.value || null,
    shapeAgeNow: g('shapeAgeNow') || 57, firstTaxYear: win._ssTiming?.firstTaxYear || base.firstTaxYear,
    other: g('ssOther'), dbAmount: g('ssDbAmount'), dbStartYear: g('ssDbStartYear'), extraIncomes: win._ssExtraIncomes || []
  };
}

export function spBridgeAgeDefaultOf(doc, win, now) {
  const s = stressFormSpSettingsOf(doc, win);
  let sp = null; try { sp = spPlanYearsOf(s, now); } catch (e) { sp = null; }
  return bridgeAgeDefaultOf({ startAge: s.shapeAgeNow, spStartYear: sp && sp.annual > 0 && !sp.paidNow ? sp.startYear : null, durationYears: +doc.getElementById('ssDuration')?.value || 35 });
}

export function formGuaranteedAtYear(doc, win, y, now) {
  const s = stressFormSpSettingsOf(doc, win);
  try { return guaranteedAtYear(s, { firstTaxYear: s.firstTaxYear }, s.shapeAgeNow, y, now); } catch (e) { return +s.other || 0; }
}

/**
 * (known list 4) The yearly State Pension box as Settings opens it: the yearly figure the plan counts (spYearlyOf) when a yearly
 * figure saved with no date is not the weekly one × 52 (the line under the boxes says that one is counted), else weekly × 52.
 * '' when there is none.
 */
export function spYearlyBoxValue(weekly, settings = null) {
  const one = settings ? spYearlyOf(settings) : null;
  if (one && one.differs && one.yearly > 0) return Math.round(one.yearly);
  const w = parseFloat(weekly) || 0;
  return w > 0 ? Math.round(w * 52) : '';
}

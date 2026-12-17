/**
 * The full view's "Your State Pension" choice (step F2, lead4.md D2): the same four answers as the simple view's money that
 * comes in anyway (answers/plan/income.js spKind) — the full amount, a forecast, none, or left as assumed — read and written
 * the same way, so "none" is none in both views and a cleared box never leaves a hidden yearly figure running.
 *
 *   spKindOfSettings(s)                 'full' | 'forecast' | 'none' | 'assumed' from the plan's settings (income.js spView's rule)
 *   spKindForSave(kind, weeklyText, s, yearlyText)  the keys a save writes for the choice (income.js incomePatch's keys and
 *                                       values); with the yearly box's text (Settings), the yearly figure is what that box
 *                                       shows: a yearly figure saved that the weekly one does not make, shown in the box and
 *                                       left alone, is kept as it was (7.36.0: a Save that changes nothing changes nothing);
 *                                       `yearlyText` may be a reader of the page's boxes by id
 *   FULL_SP_WEEKLY                      the full new State Pension a week (rules.js), what "The full amount" writes
 */
import { RULES } from '../answers/shared/rules.js';

export const FULL_SP_WEEKLY = RULES.fullStatePensionWeekly;
const r2 = (v) => Math.round(v * 100) / 100;
const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);

/**
 * (7.36.0) The yearly figure a save writes beside a weekly one: the weekly × 52, as always, when the yearly box (whole pounds,
 * the box the weekly one fills) says that or is not given; else what the box shows: the yearly figure saved, to the penny,
 * when the box shows it rounded (Settings opened it so and nothing was typed), or the box's own figure.
 */
function yearlyShown(weekly, s, yearlyText) {
  const fromWeek = r2(weekly * 52);
  // the box's text, or a reader of the page's boxes by id (Settings: the yearly box is ssSpAnnualAmount)
  const box = num(typeof yearlyText === 'function' ? yearlyText('ssSpAnnualAmount') : yearlyText);
  if (box == null || !(box > 0) || Math.abs(Math.round(fromWeek) - Math.round(box)) < 1) return fromWeek;
  const saved = num(s && s.statePension);
  return saved != null && saved > 0 && Math.round(saved) === Math.round(box) ? saved : r2(box);
}

export function spKindOfSettings(s) {
  const wk = num(s && s.spWeeklyAmount) || 0;
  if (wk > 0) return Math.abs(wk - FULL_SP_WEEKLY) < 0.005 ? 'full' : 'forecast';
  return (num(s && s.statePension) || 0) > 0 ? 'assumed' : 'none';
}

export function spKindForSave(kind, weeklyText, s = {}, yearlyText = null) {
  if (kind === 'none') return { spWeeklyAmount: 0, statePension: 0 };
  if (kind === 'full') return { spWeeklyAmount: FULL_SP_WEEKLY, statePension: yearlyShown(FULL_SP_WEEKLY, s, yearlyText) };
  const wk = num(weeklyText) || 0;
  if (kind === 'forecast' && wk > 0) return { spWeeklyAmount: wk, statePension: yearlyShown(wk, s, yearlyText) };
  // left as assumed (or a forecast with no figure yet): nothing of the assumption is written as if typed
  return { spWeeklyAmount: wk, statePension: num(s && s.statePension) ?? undefined };
}

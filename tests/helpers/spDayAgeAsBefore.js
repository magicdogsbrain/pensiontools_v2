/**
 * (7.36.0, not-fixed item 3) A saved State Pension date is said with the age on that day ("65 and 8 months"), where the code
 * before said the age reached in its tax year ("66"), or for a day gone the whole years on it. Words only: no figure moved.
 * The identity tests written on the code before read a plan's readings with the old words put back by this rule, so every
 * other reading of every plan is still held byte for byte, and a plan whose words moved is held to everything else.
 *
 *   spDayAgeAsBefore(plan, now) → (value) => value   every string in `value` with the day's age said as before; a run's or a
 *                                                      reading's `spAgeWords` / `words` that is the day's age left out
 *   spDayAgeMoves(plan, now)    → true when the plan holds a saved date whose age on the day is said otherwise than before
 */
import { statePensionOf } from '../../src/reading/statePension.js';
import { effectiveStressSettings } from '../../src/services/PlanReading.js';
import { ageOnDate } from '../../src/services/PlanTiming.js';

const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function wordsOf(plan, now) {
  let sp = null; try { sp = statePensionOf(plan, { now }); } catch { sp = null; }
  if (!sp || !sp.startDate || !sp.startAgeWords || sp.startAge == null || sp.startAgeWords === String(sp.startAge)) return null;
  let s = null; try { s = effectiveStressSettings(plan, { now }); } catch { s = null; }
  const day = new Date(sp.startDate + 'T12:00:00');
  const was = s ? ageOnDate(s, day, now) : null;
  return { W: sp.startAgeWords, A: String(sp.startAge), was: was != null ? String(was) : String(sp.startAge) };
}

export function spDayAgeMoves(plan, now) { return !!wordsOf(plan, now); }

export function spDayAgeAsBefore(plan, now) {
  const w = wordsOf(plan, now);
  if (!w) return (v) => v;
  const W = escRe(w.W);
  const fix = (t) => t
    .replace(new RegExp('(paid since )' + W + '(?= \\()', 'g'), '$1' + w.was)
    .replace(new RegExp('(starts at |from age |from age <[^>]*>|from age \\{\\w+\\})' + W + '(?!\\d)', 'g'), '$1' + w.A)
    .replace(new RegExp('>' + W + '<', 'g'), '>' + w.A + '<');
  const walk = (v) => {
    if (typeof v === 'string') return fix(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out = {};
      for (const [k, x] of Object.entries(v)) {
        if ((k === 'spAgeWords' || k === 'words') && x === w.W) continue;
        out[k] = walk(x);
      }
      return out;
    }
    return v;
  };
  return walk;
}

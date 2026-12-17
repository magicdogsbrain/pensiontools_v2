/**
 * The one-clock rule (7.36.0): no file but the State Pension's hub works out when a State Pension starts, an age from its
 * date, or the share of its first year. The hub is src/services/StatePensionStart.js (the reader) with its date arithmetic in
 * src/utils/StatePensionUtils.js; the law's own table stays in src/answers/shared/household.js (statePensionAge), which only
 * the hub and the household's expansion call. Every other file reads the hub (spStartOf, spPlanYearsOf, spInPlanYear,
 * spFirstShareFrom, spOnAgeGrid, spLawOf, spStartMonthOf, spTaxYearFirstRatio, spPartYearMonthsOf) or a run's own reading of
 * it (PaidYear.spIn). Engines that apply a start year and a share handed to them (SimulationEngine, fastEngine, the
 * Decision tool's schedule) apply; they do not work one out.
 *
 * Counted over src/ and index.html, outside comments (tests/reading/staticRatchet.js withoutComments). Each pattern is the
 * shape of a copy that was deleted; a new copy of that shape fails here.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { withoutComments } from '../reading/staticRatchet.js';

const ROOT = process.cwd();
const HUB = new Set(['src/services/StatePensionStart.js', 'src/utils/StatePensionUtils.js']);
const LAW = 'src/answers/shared/household.js';

export const COPIES = Object.freeze({
  // the answers' whole-year roundings of an age with months
  wholeYearAge: /\bwholeStatePensionAge\b|\bstatePensionStartYears\b|\bstatePensionAgeOf\b/g,
  // a first year counted in whole months from April, or calendar days over 365
  monthsFromApril: /getMonth\(\)\s*-\s*3\b/g,
  daysOver365: /\bdaysInYear\b|\/\s*365\b/g,
  // a first year's share set to a whole year beside a start year worked out on the spot
  wholeFirstYear: /spFirstYearRatio\s*:\s*1\s*[,}]|spFirstYearRatio\s*=\s*1\s*;|out\.spFirstYearRatio\s*=\s*1\b/g,
  // the State Pension "on" from the year after its start year, whole: k > (p.spStartYear ?? Infinity)
  wholeYearOn: /spStartYear\s*\?\?\s*Infinity/g,
  // the tax year of a State Pension date worked out outside the hub
  spTaxYear: /(?:sp\w*|spDate)\.getMonth\(\)\s*>\s*3/g,
  // an age (in years) from the State Pension's date and today
  ageFromSpDate: /sp\w*\.getTime\(\)\s*-\s*now\.getTime\(\)/gi,
  // the law's table called outside the hub and the household's expansion
  lawTable: /\bstatePensionAge\s*\(/g,
  // a State Pension age with months rounded up to the next birthday for its day (the plan seed's old rule)
  roundedUpDay: /addYears\([^)]*sp\w*Age\b/gi,
  // a first-year share read by hand beside a start year (HouseholdDraw's old rule for years lived)
  shareByHand: /y\s*===\s*sp\.startYear\s*\?\s*sp\.annual\s*\*/g
});

function filesOf(rel) {
  const abs = join(ROOT, rel);
  if (statSync(abs).isFile()) return [rel];
  const out = [];
  for (const name of readdirSync(abs).sort()) {
    const p = join(rel, name);
    if (statSync(join(ROOT, p)).isDirectory()) out.push(...filesOf(p));
    else if (/\.(js|mjs|html)$/.test(name)) out.push(p);
  }
  return out;
}

/** { rule: [file:count] } of every copy outside the hub. */
export function copiesOutsideHub() {
  const found = Object.fromEntries(Object.keys(COPIES).map((k) => [k, []]));
  for (const f of [...filesOf('src'), 'index.html']) {
    if (HUB.has(f)) continue;
    const code = withoutComments(readFileSync(join(ROOT, f), 'utf8'));
    for (const [k, re] of Object.entries(COPIES)) {
      if (k === 'lawTable' && f === LAW) continue;
      const n = (code.match(re) || []).length;
      if (n) found[k].push(f + ': ' + n);
    }
  }
  return found;
}

describe('one clock: only the hub works out a State Pension start or a first year\'s share', () => {
  const found = copiesOutsideHub();
  it.each(Object.keys(COPIES))('%s: no copy outside the hub', (rule) => {
    expect(found[rule]).toEqual([]);
  });

  it('the rule sees a copy and ignores a comment', () => {
    const code = withoutComments("const r = 1 + (k > (p.spStartYear ?? Infinity) ? 1 : 0); // p.spStartYear ?? Infinity\nconst a = wholeStatePensionAge(b);");
    expect((code.match(COPIES.wholeYearOn) || []).length).toBe(1);
    expect((code.match(COPIES.wholeYearAge) || []).length).toBe(1);
    expect(('const x = { spFirstYearRatio: 1 };'.match(COPIES.wholeFirstYear) || []).length).toBe(1);
    expect(('const at = (spDate.getFullYear() - ty) * 12 + spDate.getMonth() - 3;'.match(COPIES.monthsFromApril) || []).length).toBe(1);
  });

  it('the hub itself holds the one count (its weeks to the year\'s last day over 52)', () => {
    const utils = withoutComments(readFileSync(join(ROOT, 'src/utils/StatePensionUtils.js'), 'utf8'));
    expect(utils).toMatch(/export function spWeeksPaidTo/);
    expect(utils).toMatch(/export function spShareOfYear/);
    expect((utils.match(/\/\s*7\b/g) || []).length).toBe(1);            // one count of days into weeks
  });
});

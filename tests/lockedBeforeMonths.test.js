/**
 * A plan locked before a pension opened by the month (7.39.0). Its stored plan document closed the whole tax year the birthday
 * falls in (its lock holds a tax year and no month); stored documents are never rewritten. Read today, nothing is blank: the
 * month of that year comes from the plan's own test and says the document was written under the earlier rule, the Review says
 * so once, and the release note has a line for such a plan. Alex is made up (tests/helpers/alexFromStop.js): 57 in September
 * 2031, so the earlier rule opened the pension in April 2032.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { alexStopLocked } from './helpers/alexFromStop.js';
import { planMonthOfYear } from '../src/reading/planMonth.js';
import { docEarlierOf } from '../src/services/Review.js';
import { lockWrittenEarlier, pensionLockOf } from '../src/services/PensionLock.js';
import { deriveTiming } from '../src/services/PlanTiming.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { RELEASES } from '../src/releases.js';

const NOW = new Date(2031, 10, 15, 12, 0, 0);

/** Alex's locked plan with its document as the earlier rule wrote it: 2031/32 closed throughout, the lock a tax year only. */
function lockedUnderEarlierRule() {
  const plan = JSON.parse(JSON.stringify(alexStopLocked()));
  const p = plan.planDocument.strategy.p;
  const L = p.pensionLock;
  expect(L.opensOn).toEqual({ year: 2031, month: 8 });
  delete L.opensOn; delete L.opensMonth; delete L.closedMonths; delete L.fullYears;
  L.opensTaxYear = 2032; L.years = 2032 - L.fromTaxYear;
  if (Array.isArray(L.months)) L.months = L.months.map((m, y) => (y < L.years ? Math.max(+m || 0, y === 0 ? +m || 12 : 12) : m));
  const row = plan.planDocument.timeline.find((r) => r && r.taxYear === '2031/32');
  expect(row).toBeTruthy();
  row.market = 0; row.contract = 0; delete row.closedPart;
  if (row.closedPaid == null) row.closedPaid = 0;
  return plan;
}

afterEach(() => { vi.useRealTimers(); });

describe('a plan locked before a pension opened by the month', () => {
  it('the one test of "written under the earlier rule": a lock with no month that opens later than the lock read today', () => {
    const now = { opensOn: { year: 2031, month: 8 }, opensTaxYear: 2031, opensMonth: 5 };
    expect(lockWrittenEarlier({ opensTaxYear: 2032 }, now)).toBe(true);
    expect(lockWrittenEarlier({ opensTaxYear: 2031 }, { ...now, opensMonth: 0 })).toBe(false);   // the same April: nothing to say
    expect(lockWrittenEarlier({ opensTaxYear: 2032, opensOn: { year: 2031, month: 8 } }, now)).toBe(false);   // written by the month
    expect(lockWrittenEarlier(null, now)).toBe(false);
    expect(lockWrittenEarlier({ opensTaxYear: 2032 }, null)).toBe(false);
  });

  it('the month of the tax year the birthday falls in is never blank, and says the document is the earlier one', () => {
    const plan = lockedUnderEarlierRule();
    const M = planMonthOfYear(plan, 2031, { now: NOW });
    expect(M).toBeTruthy();
    expect(M.monthly).toBeGreaterThan(0);
    expect(Number.isFinite(M.monthly)).toBe(true);
    expect(M.writtenBefore).toEqual({ opensTaxYear: 2032 });
  });

  it('the Review says so once, with the April the document goes by, and does not send anyone to lock again', () => {
    const plan = lockedUnderEarlierRule();
    const s = effectiveStressSettings(plan, { now: NOW });
    const D = docEarlierOf(plan, s, deriveTiming(s, NOW), NOW);
    expect(D).toBeTruthy();
    expect(D.docTaxYear).toBe(2032);
    expect(D.words).toContain('before April 2032');
    expect(D.words).not.toMatch(/lock the plan again/i);
    // a document written by the month has nothing to say
    const fresh = JSON.parse(JSON.stringify(alexStopLocked()));
    const sf = effectiveStressSettings(fresh, { now: NOW });
    expect(docEarlierOf(fresh, sf, deriveTiming(sf, NOW), NOW)).toBeNull();
  });

  it('the release note has a line for a plan that starts before the pension opens, and one more for a document of the earlier rule', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 18, 12, 0, 0));
    const note = RELEASES.find((r) => r.version === '7.39.0');
    const plan = lockedUnderEarlierRule();
    const lines = note.affects(plan);
    expect(lines.some((l) => l.includes('September 2031, the month you reach 57'))).toBe(true);
    expect(lines.some((l) => l.includes('before April 2032'))).toBe(true);
    // written by the month: the first line alone
    const fresh = note.affects(JSON.parse(JSON.stringify(alexStopLocked())));
    expect(fresh.some((l) => l.includes('September 2031'))).toBe(true);
    expect(fresh.some((l) => l.includes('before April'))).toBe(false);
    // a plan whose holder is at the age: nothing, and any shape is tolerated
    expect(note.affects({})).toEqual([]);
    expect(note.affects(null)).toEqual([]);
    expect(pensionLockOf({ currentAge: 60 }, { now: new Date() })).toBeNull();
  });
});

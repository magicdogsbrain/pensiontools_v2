/**
 * (7.36.0, one clock) The State Pension's first-year share as the code before counted it, for the identity tests written for
 * earlier releases: whole months from the month it starts to March (a start on 20 May: 11 of 12), where the one clock counts
 * its weeks to 5 April over 52 (the Decision tool's count: 321 days, 45.9 of 52 weeks). Those tests read every plan with the
 * old count put back, so every reading they hold still holds byte for byte apart from the share; the share itself, and every
 * reading it moves, is held to tests/oneClock.identity.test.js and tests/oneClock/spStart.test.js.
 *
 * In a test file:
 *   vi.mock('../src/utils/StatePensionUtils.js', async (orig) => (await import('./helpers/spShareAsBefore.js')).spShareAsBefore(await orig()));
 */

/** Whole months from `start`'s month to `lastDay`'s April (the month of 5 April), over twelve. */
function monthsShare(start, lastDay) {
  const s = start instanceof Date ? start : new Date(start), l = lastDay instanceof Date ? lastDay : new Date(lastDay);
  const m = (l.getFullYear() - s.getFullYear()) * 12 + l.getMonth() - s.getMonth();
  return Math.max(0, Math.min(12, m)) / 12;
}

function taxYearOf(d) { return d.getMonth() > 3 || (d.getMonth() === 3 && d.getDate() >= 6) ? d.getFullYear() : d.getFullYear() - 1; }

const oldRatio = (d) => monthsShare(d, new Date(taxYearOf(d) + 1, 3, 5));

/** The module with the share counted as before: `U` the module itself (vi.mock's importOriginal). */
export function spShareAsBefore(U) {
  return {
    ...U,
    spShareOfYear: monthsShare,
    spTaxYearFirstRatio(settings) {
      const d = settings && settings.spStartDate ? U.parseStatePensionDate(settings.spStartDate) : null;
      return d ? oldRatio(d) : null;
    },
    spPartYearMonthsOf(spStartDate, firstTaxYear, months) {
      if (!(months > 0 && months < 12) || !spStartDate || !(+firstTaxYear > 0)) return null;
      const d = spStartDate instanceof Date ? spStartDate : (() => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(spStartDate)); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; })();
      if (!d || !Number.isFinite(d.getTime())) return null;
      const at = (d.getFullYear() - +firstTaxYear) * 12 + d.getMonth() - 3;
      return Math.max(0, Math.min(months, 12 - Math.max(at, 12 - months)));
    },
    // the run's config: a plan with its first tax year, the whole months (a State Pension begun before it: a whole year);
    // one without, the calendar days to 31 December over 365
    spSimConfigFromSettings(settings, now) {
      const r = U.spSimConfigFromSettings(settings, now);
      const d = r && settings && settings.spStartDate ? U.parseStatePensionDate(settings.spStartDate) : null;
      if (!d) return r;
      if (+settings.firstTaxYear > 0) return { ...r, spFirstYearRatio: taxYearOf(d) < +settings.firstTaxYear ? 1 : oldRatio(d) };
      const dayOfYear = Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000);
      return { ...r, spFirstYearRatio: (365 - dayOfYear) / 365 };
    },
    spTaxYearConfigFromSettings(settings, now) {
      const r = U.spTaxYearConfigFromSettings(settings, now);
      const d = r && settings.spStartDate ? U.parseStatePensionDate(settings.spStartDate) : null;
      return d ? { ...r, spFirstYearRatio: oldRatio(d) } : r;
    }
  };
}

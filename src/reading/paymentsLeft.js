/**
 * The one reader of the payments still to come in a tax year, for a plan with records.
 *
 * A month is entered on Monthly Entry before its payment goes out, so this month's payment is one still to come. A record made
 * with "This month's payment has already been made" is dated a month on (its `paidAhead` mark): the month before it is paid,
 * and the payments still to come start at that record's month. Every page that counts the months or payments left in a tax year
 * (the gilt ladder card on Monthly Entry, the cash years it and Moving read, the test from today's figures) reads them here.
 *
 *   paidFromOf(records, today)        'YYYY-MM': the first month whose payment is still to come — today's month, or the month
 *                                     of the newest record marked paid ahead when it is dated after today's month
 *   paymentsLeftOf(Y, today, records) the months of tax year Y (6 April Y to 5 April Y+1) from that month to March: 12 before
 *                                     the year, 0 after it; 1 to 5 April count as March's (the year's last month)
 *   paidAheadOf(records, today)       the months before that month that the mark says are paid (no record of their own): [] or
 *                                     ['YYYY-MM']
 * No DOM, no store.
 */

const pad = (n) => String(n).padStart(2, '0');
const ymOfDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1);
const ymRe = /^(\d{4})-(\d{2})$/;
const addMonths = (ym, k) => { const m = ymRe.exec(ym); if (!m) return null; const t = +m[1] * 12 + (+m[2] - 1) + k; return Math.floor(t / 12) + '-' + pad((t % 12) + 1); };
const dayOf = (today) => (today instanceof Date ? today : new Date(String(today || '').slice(0, 10) + 'T12:00:00'));

/** Today's month as the payments count it: 1 to 5 April are the tax year before's last days, its March. */
function monthNowOf(today) {
  const d = dayOf(today);
  if (!Number.isFinite(d.getTime())) return null;
  if (d.getMonth() === 3 && d.getDate() < 6) return d.getFullYear() + '-03';
  return ymOfDate(d);
}

/** The newest record marked paid ahead and dated after today's month, as 'YYYY-MM'; null with none. */
function aheadMonthOf(records, now) {
  let best = null;
  for (const r of Array.isArray(records) ? records : []) {
    if (!r || r.paidAhead !== true) continue;
    const m = String(r.date || '').slice(0, 7);
    if (ymRe.test(m) && m > now && (!best || m > best)) best = m;
  }
  return best;
}

export function paidFromOf(records, today) {
  const now = monthNowOf(today);
  if (!now) return null;
  return aheadMonthOf(records, now) || now;
}

export function paidAheadOf(records, today) {
  const now = monthNowOf(today);
  const ahead = now ? aheadMonthOf(records, now) : null;
  return ahead ? [addMonths(ahead, -1)] : [];
}

export function paymentsLeftOf(Y, today, records = null) {
  const from = paidFromOf(records, today);
  if (!from) return 0;
  const first = (+Y) + '-04', last = (+Y + 1) + '-03';
  if (from > last) return 0;
  if (from < first) return 12;
  const m = ymRe.exec(from);
  return (+Y + 1) * 12 + 3 - (+m[1] * 12 + (+m[2])) + 1;
}

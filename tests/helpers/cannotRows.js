/**
 * Rows of the Review whose run gave no answer (a way that cannot be bought at that amount) say so in words since 7.29.0
 * ("Cannot be bought on these figures": src/ui/fromHereView.js cannotRowWords; pinned by tests/review.test.js and
 * tests/fromHere.test.js). A check that holds a page to an earlier release's digest puts back what that release printed in
 * those cells — the chance as 0 and its change — so the rest of the page is still held word for word.
 *
 *   cannotRowsAsBefore(root, rv)   `root`: the page's DOM; `rv`: the page's own state (window._reviewState())
 */
import { chanceText, changeText } from '../../src/ui/reviewView.js';
import { cannotRowWords } from '../../src/ui/fromHereView.js';

const WORDS = new Set([cannotRowWords('cost'), cannotRowWords('failed')]);

export function cannotRowsAsBefore(root, rv) {
  let n = 0;
  root.querySelectorAll('tr[data-rv-row]').forEach((tr) => {
    const td = tr.children[1];
    if (td && WORDS.has(td.textContent.trim())) { td.textContent = chanceText(rv, 0); n += 1; }
  });
  root.querySelectorAll('tr[data-rv-choice], tr[data-rv-hurt]').forEach((tr) => {
    const td = tr.children[1];
    if (!td || !WORDS.has(td.textContent.trim())) return;
    const id = tr.getAttribute('data-rv-choice') || tr.getAttribute('data-rv-hurt');
    const row = [...((rv && rv.choices) || []), ...((rv && rv.hurts) || [])].find((x) => x.id === id) || {};
    const ctx = row.group === 'saver' ? null : rv;   // the saver's rows are always percentages (reviewView.js rowsTable)
    td.textContent = chanceText(ctx, 0);
    if (tr.children[2]) tr.children[2].textContent = changeText(ctx, 0, row.base);
    n += 1;
  });
  return n;
}

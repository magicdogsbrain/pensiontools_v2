/**
 * 7.12.0 round 3 (walker 4) — the full view's ladder page and Settings say the same thing about when the rungs are bought.
 * For a saver three years from stopping, the ladder page said "Every year of your income plan is bought today" while Settings
 * said "the rungs are bought at retirement". The page now says what is true at any age: every year is bought up front, when
 * the plan starts. (Read from the page script itself; its words are not in a module.)
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
describe('when a ladder\'s rungs are bought, in the full view', () => {
  it('never "bought today" on the ladder page or its strategy intro', () => {
    expect(html).not.toContain('Every year of your income plan is bought today');
    expect(html).not.toContain('the steps you chose — is bought today');
    expect(html).toContain('Every year of your income plan is bought up front, when your plan starts.');
  });
  // 7.15.0: no order sheet (no gilt named, nothing to give an order for) and no share index followed, so the two checks that
  // were here — the sheet naming no platform, the index's fall said without a minus sign — have nothing left to read
  it('no order instructions and no index fall are printed any more', () => {
    expect(html).not.toContain('How to give the order');
    expect(html).not.toContain("% below its all-time high'");
  });
});

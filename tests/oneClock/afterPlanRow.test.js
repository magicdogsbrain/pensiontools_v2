/**
 * (7.36.0) The plan's last age: History's Plan vs actual shows no planned figure for a year after the plan's last. A plan of
 * 30 years has years 0 to 29; a month recorded in year 30 is said as taken, with "—" where the plan's figure would be.
 * Made-up records: Sam takes £2,000 and £2,200 a month from the pension.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterPlanRowHtml } from '../../src/ui/planStartUi.js';

const gbp = (n) => '£' + Math.round(n).toLocaleString('en-GB');
const cells = (html) => [...html.matchAll(/<td>(.*?)<\/td>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));

describe('a year after the plan\'s last, on Plan vs actual', () => {
  it('says what was taken and no planned figure', () => {
    const row = afterPlanRowHtml(30, [{ sipp: 2000 }, { sipp: 2200 }], gbp);
    const c = cells(row);
    expect(c[0]).toBe('Year 30 (2 mo; after your plan’s last year)');
    expect(c[1]).toBe('—');
    expect(c[2]).toBe('£2,100/mo');
    expect(c.slice(3)).toEqual(['—', '—', '—']);
  });

  it('History sends every year from the plan\'s length on to that row, never to the planned row', () => {
    const src = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    expect(src).toMatch(/planYears = \+\(\(ss && ss\.duration\) \|\| ds\.duration\) \|\| null;/);
    expect(src).toMatch(/if \(planYears > 0 && y >= planYears\) \{ rows \+= afterPlanRowHtml\(y, byYear\[y\], gbp\); continue; \}/);
  });
});

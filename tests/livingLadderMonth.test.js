/**
 * 7.18.0 (Living on it) changes nothing a locked plan's month pays: a made-up locked ladder plan with recorded months (the
 * corpus plan 13, Pat drawing since 2024 on a full index-linked gilt ladder) gives the same month's figures as before the
 * release. The figures below were taken from release 7.17.0's own code on the same plan, month and pots.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { monthInputsOf, decideMonth, recordOf } from '../src/services/MonthDecision.js';

const KEEP = ['sipp', 'isa', 'monthlyTax', 'monthlyNet', 'dEquity', 'dBond', 'dCash', 'source', 'strategyId', 'contract', 'strategySource', 'taxYear', 'yearNum', 'remainingMonths', 'taxPaidYTD', 'taxProjectedAnnual'];
const GOLDEN = {
  sipp: 2388.5, isa: 0, monthlyTax: 268.2, monthlyNet: 2120.3, dEquity: 1029.8938784629133, dBond: 1358.6061215370867, dCash: 0, source: 'Growth',
  strategyId: 'full-il-gilt', contract: true, strategySource: 'the cash years bucket', taxYear: '26/27', yearNum: 2, remainingMonths: 6,
  taxPaidYTD: 1877.3999999999999, taxProjectedAnnual: 3218.4
};

describe('a locked ladder plan\'s month is as it was before 7.18.0', () => {
  it('corpus 13, October 2026', () => {
    const raw = JSON.parse(readFileSync('tests/fixtures/plans/13-stopped-drawing-since.json', 'utf8'));
    const now = new Date(2026, 9, 15, 12);
    const plan = upgradeScenario(raw, { now }).scenario;
    const I = monthInputsOf(plan, { now });
    const r = recordOf(decideMonth(I, '2026-10', { equity: 66000, bond: 301000, cash: 57500 }), I.settings);
    const got = Object.fromEntries(KEEP.map((k) => [k, r[k] === undefined ? null : r[k]]));
    expect(got).toEqual(GOLDEN);
  });
});

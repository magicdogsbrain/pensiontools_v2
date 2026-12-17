/**
 * A plan that starts drawing starts from what you hold (7.26.0).
 *
 * The rule: what a person holds today is one reading, the newest dated figure they have given; every page that tests or prices
 * a plan that is not locked reads it and says where it came from and when; a lock writes it down.
 *
 * The life (made up from scratch): Alex typed a small pension pot when young (£40,000), kept a saving record of a growing
 * pension every year after (£412,000 and an ISA of £25,000 by November 2026), then stopped work and saved Settings with the
 * pots as first typed. Read on 12 December 2026 the plan starts from the November record everywhere: one figure.
 *
 * Covered: the one reader (HeldToday.heldTodayOf) and its tie order; the figure every reader takes (the Stress tester's
 * settings, the pension today and its box, Try, the Review, the Decision seed, the lock's run and document, lockFitOf, the
 * household's profile); the lock writing the pots down; the words; pots typed counting as held; unlock and lock again with
 * months recorded leaving every month under its own settings (PlanCommit.decisionSettingsChecksum); a ladder way priced on it.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { effectiveStressSettings } from '../src/services/PlanReading.js';
import { heldTodayOf, typedHeldPatch, typedHeldOf, seedSettingsOf } from '../src/services/HeldToday.js';
import { heldTiesOf, newestPart } from '../src/services/DrawingPot.js';
import { pensionToday, pensionBoxOf, isaToday } from '../src/reading/money.js';
import { sippTodayOf } from '../src/services/PotsAtRetirement.js';
import { tryStartOf } from '../src/answers/plan/lasts.js';
import { runForDocument } from '../src/answers/plan/lastsRun.js';
import { lockPatch, unlockPatch, applyPatch } from '../src/answers/plan/lock.js';
import { lockFitOf } from '../src/services/PlanCommit.js';
import { LOCK_AS_READ_WRITES } from '../src/answers/plan/schema.js';
import { decisionSettingsAsRead } from '../src/services/DraftDecision.js';
import { decisionSettingsChecksum } from '../src/services/PlanCommit.js';
import { personProfile } from '../src/services/HouseholdDraw.js';
import { reviewBaseOf } from '../src/services/Review.js';
import { figuresLead } from '../src/ui/reviewView.js';
import { reviewRunsOf } from '../src/ui/periodRuns.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf, enginePlanOf } from '../src/reading/gather.js';
import { startSummaryHtml } from '../src/ui/startingPotsWords.js';
import { planDocumentHtml } from '../src/ui/components/PlanDocumentView.js';
import { potsFromWords, pricedOnWords } from '../src/reading/potsFrom.js';
import { potsPatch, savedPots } from '../src/answers/plan/pots.js';
import { withoutPotsAsOf } from '../src/services/PlanFromToday.js';
import { getStressSettings } from '../src/storage/StressRepository.js';
import { setEquityOverride } from '../src/services/EquityIndex.js';
import { stressTestStrategy } from '../src/strategies/stressTest.js';
import { headlineChanceOf } from '../src/services/FutureTiming.js';

const EQUITY = JSON.parse(readFileSync(join(process.cwd(), 'tests', 'fixtures', 'plans', 'market', 'equity.json'), 'utf8'));
const NOW = new Date(2026, 11, 12, 12);
const TODAY = '2026-12-12';
const text = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&middot;/g, '·').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
const at = (now, fn) => { vi.useFakeTimers({ toFake: ['Date'], now }); try { return fn(); } finally { vi.useRealTimers(); } };
const asRead = (p) => upgradeScenario(JSON.parse(JSON.stringify(p)), { now: NOW }).scenario;

/** Alex's saving record: one a year, the pension growing, the ISA started later. */
function savingHistory() {
  const rows = [];
  const pension = [52000, 81000, 118000, 160000, 205000, 262000, 330000, 412000];
  pension.forEach((v, i) => {
    const y = 2019 + i;
    const month = y === 2026 ? '11' : '06';
    const isa = y >= 2023 ? 8000 + (y - 2023) * 5000 + (y === 2026 ? 2000 : 0) : 0;
    rows.push({ date: y + '-' + month, sipp: v, isa, gia: 0, total: v + isa, recordedAt: y + '-' + month + '-28T09:00:00.000Z', ...(isa ? { isaEntered: true } : {}) });
  });
  return rows;
}

/** Alex's plan as saved: the small pot first typed (70/20/10), stopped now, Pots & Valves (or a ladder way). */
function alex({ way = 'pots-and-valves', history = savingHistory(), months = [], locked = false, extra = {} } = {}) {
  const settings = {
    ...getStressSettings(), configured: true, strategyId: way, currentAge: 62, currentAgeAsOf: '2026-12-01', shapeAgeNow: 62, retired: true, firstTaxYear: 2026,
    equityMin: 28000, bondMin: 8000, cashTarget: 4000, isaBalance: 0, baseSalary: 22000, duration: 30, statePension: 11973, statePensionYear: 5,
    ...(way === 'full-il-gilt' ? { strategyParams: { sippTotal: 40000, isaTotal: 0, cashYears: 2 } } : {}), ...extra
  };
  return {
    id: 'alex-plan', name: 'Alex', planDetails: { name: 'Alex' }, enabledTools: { stress: true, decision: true, budget: true }, createdAt: '2019-05-01T10:00:00.000Z', lastModified: '2026-12-01T10:00:00.000Z',
    stressTool: { settings }, accumulationTool: { settings: { monthlyContribution: 600 }, history },
    decisionTool: { settings: { locked, ...(locked ? { lockedAt: '2026-12-01T10:00:00.000Z' } : {}) }, history: months }, budgetTool: null
  };
}

beforeAll(() => { setEquityOverride(EQUITY); });
afterAll(() => { setEquityOverride(null); vi.useRealTimers(); });

describe('the one reader: the newest dated figure', () => {
  it('reads the November saving record over the pots first typed', () => {
    const h = heldTodayOf(asRead(alex()), {});
    expect(h).toMatchObject({ dated: true, from: 'saving', asOf: '2026-11', pension: { value: 412000, from: 'saving', asOf: '2026-11' }, isa: { value: 25000, from: 'saving' } });
  });
  it('a check-in, a month recorded, a statement typed: the newest month wins; a tie of months goes to the one written later', () => {
    const base = alex();
    base.accumulationTool.checkIns = [{ date: '2026-12-02', pot: { pension: 415000, isa: 25500, other: 0 }, recordedAt: '2026-12-02T09:00:00.000Z' }];
    expect(heldTodayOf(asRead(base), {})).toMatchObject({ from: 'checkIn', asOf: '2026-12-02', pension: { value: 415000 } });
    const typed = typedHeldOf({ equityMin: 300000, bondMin: 80000, cashTarget: 40000, isaBalance: 26000 }, { now: new Date(2026, 11, 5, 12) });
    expect(heldTodayOf(asRead({ ...base, heldNow: typed, schemaVersion: 4 }), {})).toMatchObject({ from: 'typed', asOf: '2026-12-05', pension: { value: 420000 } });
  });
  it('the tie order, when the two do not both say when they were written: a record, typed, saving, check-in, the list (the list first on a plan holding diversifiers)', () => {
    expect(heldTiesOf(false).recordTie).toEqual(['record', 'typed', 'saving', 'checkIn', 'holdings']);
    expect(heldTiesOf(true).recordTie).toEqual(['holdings', 'typed', 'record', 'saving', 'checkIn']);
    expect(heldTiesOf(false).isaTie).toEqual(['holdings', 'typed', 'record', 'saving', 'checkIn']);
    const c = [{ from: 'saving', asOf: '2026-11', parts: { pension: { value: 1 } } }, { from: 'record', asOf: '2026-11', parts: { pension: { value: 2 } } }];
    expect(newestPart(c, 'pension', heldTiesOf(false).recordTie).value).toBe(2);
    const w = [{ from: 'record', asOf: '2026-11', writtenAt: '2026-11-30T00:00:00.000Z', parts: { pension: { value: 2 } } }, { from: 'typed', asOf: '2026-11-30', writtenAt: '2026-12-01T00:00:00.000Z', parts: { pension: { value: 3 } } }];
    expect(newestPart(w, 'pension', heldTiesOf(false).recordTie).value).toBe(3);
  });
  it('with no dated figure: the pots typed, marked so', () => {
    const h = heldTodayOf(asRead(alex({ history: [] })), {});
    expect(h).toMatchObject({ dated: false, from: 'plan', asOf: null });
    expect(effectiveStressSettings(asRead(alex({ history: [] })), { now: NOW }).potsFrom).toBeUndefined();
  });
});

describe('one figure on every reader of the plan not locked', () => {
  const plan = asRead(alex());
  const ss = effectiveStressSettings(plan, { now: NOW });
  it('the settings as read: £412,000 in the plan\'s own shares, the ISA £25,000, where from, placed by the draft\'s own rule on the figure\'s day', () => {
    expect([ss.equityMin, ss.bondMin, ss.cashTarget, ss.isaBalance]).toEqual([288400, 82400, 41200, 25000]);
    expect(ss.potsFrom).toEqual({ from: 'saving', asOf: '2026-11' });
    // a plan in its year 0 that did not say when work stopped begins year 0 with its pots, as a draft always has
    // (PlanFromToday.draftPotsAsOf); one placed in a plan year already begun runs from the figure's month (heldToday.identity)
    expect(ss.potsAsOf ?? null).toBeNull();
    expect(withoutPotsAsOf(ss).potsFrom).toBeUndefined();   // the mark never reaches a save
  });
  it('the pension today and its box, the ISA today, Try, the Review\'s run, the Decision seed, the household: £412,000', () => {
    const ctx = contextFor(plan, { now: NOW, plans: [plan] });
    expect(pensionToday(plan, { now: NOW }).value).toBe(412000);
    expect(isaToday(plan, { now: NOW }).value).toBe(25000);
    expect(pensionBoxOf(plan, { now: NOW })).toMatchObject({ value: 412000, from: 'saving', asOf: '2026-11' });
    expect(tryStartOf(plan, { today: TODAY })).toMatchObject({ pot: 412000, isa: 25000 });
    const s = lastsInputOf(plan, ctx).settings;
    expect(reviewRunsOf(s, tryStartOf(plan, { today: TODAY }), (x) => enginePlanOf({ settings: x, now: NOW.toISOString() })).box).toMatchObject({ pot: 412000, isa: 25000 });
    const ds = decisionSettingsAsRead(plan, { now: NOW });
    expect(ds.equityMin + ds.bondMin + ds.cashTarget).toBe(412000);
    expect(ds.isaBalance).toBe(25000);
    expect(personProfile(ss, { now: NOW }).pot).toBe(412000);
    expect(reviewBaseOf(plan, ctx, { settings: s }).figures).toMatchObject({ from: 'held', total: 437000 });
  });
  it('the lock\'s run, its fit and its document: tested on £412,000 from the November record; the lock writes the pots down', () => {
    const run = at(NOW, () => runForDocument(plan, { today: TODAY }));
    expect(Math.round(run.p.pot)).toBe(412000);
    expect(lockFitOf(run)).toBeNull();
    const P = lockPatch(plan, { now: NOW, run, entries: [] });
    expect(P.ok).toBe(true);
    expect(P.patch.planDocument.pots).toMatchObject({ sipp: 412000, isa: 25000, from: 'saving', asOf: '2026-11' });
    for (const k of ['equityMin', 'bondMin', 'cashTarget', 'isaBalance']) {
      expect(P.patch['stressTool.settings.' + k]).toBe(ss[k]);
      expect(LOCK_AS_READ_WRITES).toContain('stressTool.settings.' + k);
      expect(P.previous).not.toHaveProperty('stressTool.settings.' + k);   // outside Undo, as the charge is
    }
    expect(P.patch['decisionTool.settings.equityMin'] + P.patch['decisionTool.settings.bondMin'] + P.patch['decisionTool.settings.cashTarget']).toBe(412000);
    const after = applyPatch(plan, P.patch);
    const locked = effectiveStressSettings(after, { now: NOW });
    expect(sippTodayOf(locked)).toBe(412000);
    expect(locked.potsFrom).toBeUndefined();   // a locked plan reads its own pots, written with the lock
    expect(locked.potsAsOf).toEqual({ elapsedYears: 0, monthsIntoYear: 8 });   // locked in its year 0: run from the lock's month, as every such lock is (PlanFromToday.lockedPotsAsOf)
    const doc = text(planDocumentHtml(P.patch.planDocument));
    // (Pots & Valves holds pots, not a ladder: nothing is priced on it, so the plan was tested on them)
    expect(doc).toContain('Tested on £412,000, from your record for November 2026.');
    // the Review of the locked plan, no month recorded yet: the figures it was tested on, where they came from
    const ctx = contextFor(after, { now: NOW, plans: [after] });
    expect(figuresLead(reviewBaseOf(after, ctx, { settings: lastsInputOf(after, ctx).settings }))).toBe('There are no records yet, so these are the figures the plan was tested on, from your record for November 2026: £437,000 in all.');
  });
  it('the Review\'s chance from today equals the Stress tester\'s on the same day (the same futures, the same pots)', () => {
    const ctx = contextFor(plan, { now: NOW, plans: [plan] });
    const s = lastsInputOf(plan, ctx).settings;
    const planOf = (x) => { const p = enginePlanOf({ settings: x, now: NOW.toISOString() }); p.mcRuns = 200; p.stride = 12; return p; };
    const { settings: c } = reviewRunsOf(s, tryStartOf(plan, { today: TODAY }), planOf);
    const review = at(NOW, () => { const p = planOf(c); return { pot: p.pot, chance: headlineChanceOf(stressTestStrategy(c.strategyId || 'pots-and-valves', p)) }; });
    const stress = at(NOW, () => { const p = planOf(ss); return { pot: p.pot, chance: headlineChanceOf(stressTestStrategy(ss.strategyId || 'pots-and-valves', p)) }; });
    expect(Math.round(review.pot)).toBe(412000);
    expect(review).toEqual(stress);
  });
  it('a ladder way on the same life is bought from the same figure', () => {
    const lp = asRead(alex({ way: 'full-il-gilt' }));
    const ls = effectiveStressSettings(lp, { now: NOW });
    expect(ls.strategyParams.sippTotal).toBe(412000);
    expect(ls.strategyParams.isaTotal).toBe(25000);
    const run = at(NOW, () => runForDocument(lp, { today: TODAY }));
    const P = lockPatch(lp, { now: NOW, run, entries: [] });
    if (P.ok) {
      expect(P.patch.planDocument.pots).toMatchObject({ sipp: 412000, from: 'saving', asOf: '2026-11' });
      expect(P.patch['stressTool.settings.strategyParams']).toMatchObject({ sippTotal: 412000, isaTotal: 25000 });
    } else {
      expect(P.errors).toHaveProperty('plan', 'unaffordable');   // a ladder that cannot be paid for is not locked; the fit says so
    }
  });
});

describe('the words: one function, every page', () => {
  it('a record, a statement, the figures typed; a figure over three months old says its month and that newer ones can be given', () => {
    expect(potsFromWords({ from: 'record', asOf: '2057-03' }).said).toBe('from your record for March 2057');
    expect(potsFromWords({ from: 'holdings', asOf: '2057-03-04' }).said).toBe('from what you said you hold on 4 March 2057');
    expect(potsFromWords({ from: 'typed', asOf: '2057-03-04' }).said).toBe('from what you said you hold on 4 March 2057');
    expect(potsFromWords({ from: 'plan' }).said).toBe('the figures typed into this plan');
    const old = potsFromWords({ from: 'record', asOf: '2026-05' }, { now: NOW });
    expect(old.stale).toBe(true);
    expect(old.line).toMatch(/^That figure is from May 2026 and is still used; you can give newer figures/);
    expect(old.line).not.toMatch(/should/);
    expect(potsFromWords({ from: 'record', asOf: '2026-09' }, { now: NOW }).stale).toBe(false);
    expect(pricedOnWords({ from: 'saving', asOf: '2026-11' }, { now: NOW })).toBe('from your record for November 2026');
  });
  it('the Stress tester\'s starting balances, the Review\'s lead: the same words', () => {
    const plan = asRead(alex());
    const ss = effectiveStressSettings(plan, { now: NOW });
    expect(text(startSummaryHtml(ss, { locked: false, now: NOW }))).toContain('Starting balances are what you hold, from your record for November 2026: Equity £288,400 · Bond £82,400 · Cash £41,200.');
    const ctx = contextFor(plan, { now: NOW, plans: [plan] });
    const lead = figuresLead(reviewBaseOf(plan, ctx, { settings: lastsInputOf(plan, ctx).settings }));
    expect(lead).toBe('Your figures are what you hold, from your record for November 2026: £437,000 in all.');
    expect(lead).not.toMatch(/not locked/);
  });
});

describe('typing counts', () => {
  it('pots typed on a plan that has stopped and is not locked are a statement of what is held, dated today, by class', () => {
    const plan = asRead(alex());
    const p = typedHeldPatch(plan, { ...effectiveStressSettings(plan, { now: NOW }), equityMin: 300000 }, { now: NOW });
    expect(p.heldNow).toMatchObject({ asOf: '2026-12-12', from: 'typed', pension: { shares: 300000, bonds: 82400, cash: 41200, other: 0 }, isa: { cash: 25000 }, lines: 0, ladderYears: null });
    const after = asRead({ ...plan, heldNow: p.heldNow });
    expect(effectiveStressSettings(after, { now: NOW })).toMatchObject({ equityMin: 300000, potsFrom: { from: 'typed', asOf: '2026-12-12' } });
    expect(Object.keys(p)).toEqual(['heldNow']);   // never a month in the Decision tool's history
  });
  it('a saver\'s plan and a locked plan write no statement', () => {
    expect(typedHeldPatch(asRead(alex({ extra: { retired: false } })), { retired: false, equityMin: 1 }, { now: NOW })).toEqual({});
    expect(typedHeldPatch(asRead(alex({ locked: true })), { equityMin: 1 }, { now: NOW })).toEqual({});
  });
  it('the simple view\'s pots page: a pension typed writes the statement with the pots', () => {
    const plan = asRead(alex());
    expect(savedPots(plan, { today: TODAY }).values.pension).toBe(412000);
    const r = potsPatch(plan, { pension: '420000' }, { today: TODAY });
    expect(r.ok).toBe(true);
    expect(r.patch.heldNow).toMatchObject({ from: 'typed', asOf: '2026-12-12' });
    expect(r.patch.heldNow.pension.shares + r.patch.heldNow.pension.bonds + r.patch.heldNow.pension.cash).toBe(420000);
    expect(Object.keys(r.patch).some((k) => k.startsWith('decisionTool.history'))).toBe(false);
  });
  it('a pension of nothing typed over a dated figure is read back as nothing; with nothing dated it is no statement', () => {
    const plan = asRead(alex());
    const r = potsPatch(plan, { pension: '0' }, { today: TODAY });
    expect(r.patch.heldNow).toMatchObject({ from: 'typed', pension: { shares: 0, bonds: 0, cash: 0, other: 0 } });
    expect(savedPots(asRead({ ...plan, ...Object.fromEntries(Object.entries(r.patch).filter(([k]) => !k.includes('.'))), stressTool: { settings: { ...plan.stressTool.settings, equityMin: 0, bondMin: 0, cashTarget: 0 } } }), { today: TODAY }).values.pension).toBe(0);
    expect(typedHeldPatch(asRead(alex({ history: [] })), { equityMin: 0, bondMin: 0, cashTarget: 0 }, { now: NOW })).toEqual({});
  });
});

describe('unlock and lock again with months recorded: every month stays under the settings it was recorded under', () => {
  const month = (date, equity, bond, cash, isaBalance, checksum) => ({ date, taxYear: '27/28', yearNum: 1, equity, bond, cash, total: equity + bond + cash, isaBalance, sipp: 1500, isa: 0, monthlyNet: 1400, monthlyTax: 100, settingsChecksum: checksum });
  it('drawn two years, unlocked, nothing changed, locked again: the Decision settings\' checksum is the one the months carry', () => {
    const plan0 = asRead(alex());
    const run0 = at(NOW, () => runForDocument(plan0, { today: TODAY }));
    const locked0 = applyPatch(plan0, lockPatch(plan0, { now: NOW, run: run0, entries: [] }).patch);
    const sum0 = decisionSettingsChecksum(locked0.decisionTool.settings);
    const months = [month('2027-04', 270000, 85000, 40000, 24000, sum0), month('2028-11', 300000, 90000, 30000, 22000, sum0)];
    const LATER = new Date(2028, 11, 10, 12);
    const drawn = { ...locked0, decisionTool: { ...locked0.decisionTool, history: months } };
    const unlocked = applyPatch(drawn, unlockPatch(drawn, { now: LATER }).patch);
    // while unlocked the plan reads its newest month (what is held); the Decision tool keeps the pots it was seeded with
    expect(effectiveStressSettings(unlocked, { now: LATER }).potsFrom).toEqual({ from: 'record', asOf: '2028-11' });
    expect(decisionSettingsChecksum(decisionSettingsAsRead(unlocked, { now: LATER }))).toBe(decisionSettingsChecksum({ ...unlocked.decisionTool.settings, ...decisionSettingsAsRead(drawn, { now: LATER }), locked: false }));
    const run1 = at(LATER, () => runForDocument(unlocked, { today: '2028-12-10' }));
    const P = lockPatch(unlocked, { now: LATER, run: run1, entries: [] });
    expect(P.ok).toBe(true);
    const relocked = applyPatch(unlocked, P.patch);
    expect(decisionSettingsChecksum(relocked.decisionTool.settings)).toBe(sum0);
    // the document and the Stress settings are priced on the newest month
    expect(P.patch.planDocument.pots).toMatchObject({ sipp: 420000, from: 'record', asOf: '2028-11' });
    expect(sippTodayOf(relocked.stressTool.settings)).toBe(420000);
    // and a second unlock and lock, nothing changed: still the same checksum
    const LATER2 = new Date(2028, 11, 20, 12);
    const un2 = applyPatch(relocked, unlockPatch(relocked, { now: LATER2 }).patch);
    const P2 = lockPatch(un2, { now: LATER2, run: at(LATER2, () => runForDocument(un2, { today: '2028-12-20' })), entries: [] });
    expect(decisionSettingsChecksum(applyPatch(un2, P2.patch).decisionTool.settings)).toBe(sum0);
  });
  it('pots typed while unlocked seed the Decision tool, as they did', () => {
    const plan = asRead(alex({ months: [month('2027-04', 270000, 85000, 40000, 24000, 'x')], extra: {} }));
    const unlocked = { ...plan, decisionTool: { ...plan.decisionTool, settings: { equityMin: 1, bondMin: 1, cashTarget: 1, isaBalance: 1, unlockedAt: '2027-05-01T00:00:00.000Z', unlockCount: 1 } } };
    const ss = effectiveStressSettings(unlocked, { now: NOW });
    expect(seedSettingsOf(unlocked, ss).equityMin).toBe(1);   // read from the record: the seed keeps its pots
    const JUNE = new Date(2027, 5, 1, 12);
    const typed = { ...unlocked, schemaVersion: 4, heldNow: typedHeldOf({ equityMin: 300000, bondMin: 90000, cashTarget: 30000, isaBalance: 20000 }, { now: JUNE }) };
    const ts = effectiveStressSettings(upgradeScenario(JSON.parse(JSON.stringify(typed)), { now: JUNE }).scenario, { now: JUNE });
    expect(ts.potsFrom.from).toBe('typed');
    expect(seedSettingsOf(typed, ts).equityMin).toBe(300000);
  });
});

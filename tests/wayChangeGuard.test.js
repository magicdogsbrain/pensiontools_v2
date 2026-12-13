/**
 * 7.19.0 — the way of drawing and the mix change on a locked plan through ONE logged write (services/WayChange.js), and the
 * lock guard (services/LockedPlanGuard.js lockedPlanWriteRefusal) lets nothing else through. Each case is named for what it
 * refuses or allows. Made-up plans only: the corpus's Pat (a locked full ladder with recorded months, 13), the buckets plan
 * (04), a draft (02) and a closed plan (18).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { wayChangePatch, mixOfChoice, wayOf, logOf, CHANGE_KEYS, WAY_KEYS, MIX_KEYS, LOG_ROOT, latestChangeOf, monthDecisionSettings } from '../src/services/WayChange.js';
import { lockedPlanWriteRefusal, writeNeedsGuard, isUnlock } from '../src/services/LockedPlanGuard.js';
import { unlockPatch, lockPatch } from '../src/answers/plan/lock.js';
import { applyPatch } from '../src/answers/plan/about.js';
import { getDefaultStressSettings } from '../src/storage/stressDefaults.js';

const NOW = new Date(2026, 11, 13, 12, 0, 0);
const AT = NOW.toISOString();
const LATER = new Date(2027, 0, 20, 12, 0, 0).toISOString();
const load = (name) => upgradeScenario(JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8')), { now: NOW }).scenario;
const D = getDefaultStressSettings();
const refuse = (plan, data) => lockedPlanWriteRefusal(plan, data, D);
/** The plan as the write leaves it (dotted keys folded, as the store does). */
const written = (plan, patch) => applyPatch(plan, patch);

describe('the keys the one write may change (pinned)', () => {
  it('the way: its id, its dials and its put-away inputs', () => {
    expect([...WAY_KEYS]).toEqual(['strategyId', 'strategyParams', 'strategyState']);
  });
  it('the mix: the four amounts, the weights, the sleeve\'s flag, the mode and the glide', () => {
    expect([...MIX_KEYS]).toEqual(['equityMin', 'bondMin', 'cashTarget', 'diversifierStart', 'subAsset', 'diversifiers', 'allocMode', 'equityGlideEnabled', 'glideEndgame']);
    expect([...CHANGE_KEYS]).toEqual([...WAY_KEYS, ...MIX_KEYS]);
  });
});

describe('the guard on a locked plan with recorded months (Pat, a full gilt ladder)', () => {
  const pat = load('13-stopped-drawing-since');
  const toPnv = () => wayChangePatch(pat, { to: { strategyId: 'pots-and-valves' }, at: AT });

  it('allows the logged change of the way of drawing', () => {
    const w = toPnv();
    expect(w.ok).toBe(true);
    expect(refuse(pat, w.patch)).toBeNull();
    expect(writeNeedsGuard(pat, w.patch)).toBe(true);
    const after = written(pat, w.patch);
    expect(after.stressTool.settings.strategyId).toBe('pots-and-valves');
    expect(after.strategy.id).toBe('pots-and-valves');
    expect(logOf(after)).toHaveLength(1);
  });

  it('allows the logged change of the mix alone', () => {
    const w = wayChangePatch(pat, { mix: mixOfChoice(pat.stressTool.settings, { level: 'cautious', tent: true }), at: AT });
    expect(w.ok).toBe(true);
    expect(refuse(pat, w.patch)).toBeNull();
    const a = w.entry.now.mix, b = w.entry.was.mix;
    expect(a.equityMin + a.bondMin + a.cashTarget + (a.diversifierStart || 0)).toBe(b.equityMin + b.bondMin + b.cashTarget + (b.diversifierStart || 0));
  });

  it('refuses the same change with no log entry', () => {
    const w = toPnv();
    const { [LOG_ROOT]: _l, ...noLog } = w.patch;
    expect(refuse(pat, noLog)).toEqual(expect.arrayContaining(['stress.strategyId', 'strategy']));
    // and the strategy block alone, as setActiveStrategy writes it
    expect(refuse(pat, { strategy: w.patch.strategy })).toEqual(['strategy']);
  });

  it('refuses an entry whose "what it was" is not what is stored (a tab that loaded the plan before a change)', () => {
    const first = toPnv();
    const now = written(pat, first.patch);
    // the tab still holds the plan as it was: it builds the change back to the ladder from its own (stale) copy
    const stale = wayChangePatch(pat, { to: { strategyId: 'full-il-gilt' }, at: LATER });
    // nothing to change on the stale copy (it already says ladder), so it saves its whole settings instead: refused by the plan as stored
    expect(stale.ok).toBe(false);
    expect(refuse(now, { 'stressTool.settings': pat.stressTool.settings, strategy: pat.strategy })).toEqual(expect.arrayContaining(['stress.strategyId', 'strategy']));
    // a forged entry naming the stale "was" with the old way back: refused
    const forged = { 'stressTool.settings': pat.stressTool.settings, strategy: { ...pat.strategy }, [LOG_ROOT]: [...logOf(now), { at: LATER, was: wayOf(pat.stressTool.settings), now: wayOf(pat.stressTool.settings) }] };
    expect(refuse(now, forged)).toContain(LOG_ROOT);
    const forged2 = { ...forged, [LOG_ROOT]: [...logOf(now), { at: LATER, was: first.entry.was, now: first.entry.was }] };
    expect(refuse(now, forged2)).toContain(LOG_ROOT);
  });

  it('refuses a write that edits an earlier entry', () => {
    const now = written(pat, toPnv().patch);
    const log = logOf(now).map((e) => ({ ...e, at: '2020-01-01T00:00:00.000Z' }));
    expect(refuse(now, { [LOG_ROOT]: log })).toEqual([LOG_ROOT]);
  });

  it('refuses a write that removes an earlier entry', () => {
    const now = written(pat, toPnv().patch);
    expect(refuse(now, { [LOG_ROOT]: [] })).toEqual([LOG_ROOT]);
    expect(refuse(now, { [LOG_ROOT]: null })).toEqual([LOG_ROOT]);
    expect(refuse(now, { [LOG_ROOT + '.0']: null })).toEqual([LOG_ROOT]);
  });

  it('refuses two entries added at once', () => {
    const w = toPnv();
    expect(refuse(pat, { ...w.patch, [LOG_ROOT]: [w.entry, w.entry] })).toContain(LOG_ROOT);
  });

  it('refuses any other setting changed in the same write', () => {
    const w = toPnv();
    const s = { ...w.patch['stressTool.settings'], baseSalary: 99999 };
    expect(refuse(pat, { ...w.patch, 'stressTool.settings': s })).toEqual(['stress.baseSalary']);
    expect(refuse(pat, { ...w.patch, 'decisionTool.settings.baseSalary': 99999 })).toEqual(['decision.baseSalary']);
    // the pension's total may not move with the mix
    const m = wayChangePatch(pat, { mix: mixOfChoice(pat.stressTool.settings, { level: 'balanced' }), at: AT });
    const grown = { ...m.patch['stressTool.settings'], equityMin: m.patch['stressTool.settings'].equityMin + 1000 };
    const entry = { ...m.entry, now: wayOf(grown) };
    expect(refuse(pat, { ...m.patch, 'stressTool.settings': grown, [LOG_ROOT]: [entry] })).toContain(LOG_ROOT);
    // the pots a way that buys income is priced on take only a value the plan already carried
    const bigger = wayChangePatch(pat, { to: { strategyId: 'gilt-rotation' }, at: AT });
    const s2 = { ...bigger.patch['stressTool.settings'], strategyParams: { ...bigger.patch['stressTool.settings'].strategyParams, sippTotal: 900000 } };
    const e2 = { ...bigger.entry, now: wayOf(s2) };
    expect(refuse(pat, { 'stressTool.settings': s2, strategy: { ...bigger.patch.strategy, params: e2.now.strategyParams }, [LOG_ROOT]: [e2] })).toContain(LOG_ROOT);
  });

  it('refuses an entry that does not match what the write leaves, or changes nothing', () => {
    const w = toPnv();
    expect(refuse(pat, { ...w.patch, [LOG_ROOT]: [{ ...w.entry, now: w.entry.was }] })).toContain(LOG_ROOT);
    expect(refuse(pat, { [LOG_ROOT]: [{ at: AT, was: w.entry.was, now: w.entry.was }] })).toEqual([LOG_ROOT]);
    expect(refuse(pat, { ...w.patch, strategy: { ...w.patch.strategy, id: 'full-il-gilt' } })).toContain(LOG_ROOT);
  });

  it('"Change it back" is one more logged change, and leaves the way, dials and mix as they were', () => {
    const one = written(pat, toPnv().patch);
    const back = wayChangePatch(one, { back: latestChangeOf(one).was, at: LATER });
    expect(back.ok).toBe(true);
    expect(refuse(one, back.patch)).toBeNull();
    const two = written(one, back.patch);
    expect(logOf(two)).toHaveLength(2);
    expect(logOf(two)[1].back).toBe(true);
    expect(wayOf(two.stressTool.settings)).toEqual(wayOf(pat.stressTool.settings));
    // the month reads exactly the Decision settings it read before any change
    expect(monthDecisionSettings(two.decisionTool.settings, two)).toBe(two.decisionTool.settings);
  });

  it('an unlock and a lock still behave as before', () => {
    const one = written(pat, toPnv().patch);
    const u = unlockPatch(one, { now: new Date(2027, 1, 1) });
    expect(u.ok).toBe(true);
    expect(refuse(one, u.patch)).toBeNull();
    expect(isUnlock(one.decisionTool.settings, written(one, u.patch).decisionTool.settings)).toBe(true);
    const unlocked = written(one, u.patch);
    // unlocked: the settings are the person's again, with no log needed and none written
    expect(refuse(unlocked, { 'stressTool.settings.strategyId': 'full-il-gilt', strategy: { id: 'full-il-gilt', params: {} } })).toBeNull();
    // the log stays as it was: never edited or removed, and nothing is added to an unlocked plan
    expect(refuse(unlocked, { [LOG_ROOT]: [] })).toEqual([LOG_ROOT]);
    const add = wayChangePatch(unlocked, { to: { strategyId: 'buckets-in-order' }, at: LATER });
    expect(refuse(unlocked, add.patch)).toEqual([LOG_ROOT]);
    const L = lockPatch(unlocked, { now: new Date(2027, 1, 2), run: { p: {}, r: { affordable: true } }, entries: [] });
    if (L.ok) expect(refuse(unlocked, L.patch)).toBeNull();
  });
});

describe('the guard elsewhere', () => {
  it('refuses a closed plan', () => {
    const closed = load('18-moved-to-new-plan');
    const w = wayChangePatch(closed, { to: { strategyId: 'buckets-in-order' }, at: AT });
    expect(w.ok).toBe(true);
    const r = refuse(closed, w.patch);
    expect(r).toEqual(expect.arrayContaining([LOG_ROOT, 'strategy']));
  });

  it('writes an unlocked plan as before', () => {
    const draft = load('02-pnv-draft');
    expect(refuse(draft, { 'stressTool.settings.strategyId': 'buckets-in-order', strategy: { id: 'buckets-in-order', params: {} } })).toBeNull();
    expect(refuse(draft, { 'stressTool.settings.baseSalary': 31000 })).toBeNull();
    const w = wayChangePatch(draft, { to: { strategyId: 'buckets-in-order' }, at: AT });
    expect(refuse(draft, w.patch)).toEqual([LOG_ROOT]);
  });

  it('a locked buckets plan: its mix and way change once each, logged, with the ladder\'s mark where it moves to a ladder', () => {
    const b = load('04-buckets-running');
    const m = wayChangePatch(b, { mix: mixOfChoice(b.stressTool.settings, { level: 'adventurous', sleeve: true }), at: AT });
    expect(m.ok).toBe(true);
    expect(refuse(b, m.patch)).toBeNull();
    const b1 = written(b, m.patch);
    const w = wayChangePatch(b1, { to: { strategyId: 'full-il-gilt' }, at: LATER });
    expect(refuse(b1, w.patch)).toBeNull();
    expect(w.patch['stressTool.settings'].ladderYieldFrom).toBe('assumption');
    // the mark is let through only so: another value is refused
    const s = { ...w.patch['stressTool.settings'], ladderYieldFrom: 'cost' };
    expect(refuse(b1, { ...w.patch, 'stressTool.settings': s })).toEqual(['stress.ladderYieldFrom']);
  });
});

/**
 * A fact put right on a locked plan without an account: the guest store (sessionStorage, FirestoreService's guest branch) runs
 * the same store-side check as a signed-in save (refuseIfStoredLocked), and the save function its own on the plan as this tab
 * loaded it. Made-up plans only (Jo, a locked gilt ladder with rotation; 02, a draft).
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { enterGuestMode, leaveGuestMode } from '../src/firebase/AuthService.js';
import { clearGuestData, saveScenario } from '../src/firebase/FirestoreService.js';
import { getActiveScenarioAsync, getActiveScenarioAsStored, invalidateScenarioCache, saveActiveFactChange } from '../src/storage/ScenarioRepository.js';
import { getStressSettingsAsync, invalidateStressCache } from '../src/storage/StressRepository.js';
import { invalidateCache as invalidateDecisionCache } from '../src/storage/DecisionRepository.js';
import { PLAN_LOCKED_CODE } from '../src/services/LockedPlanGuard.js';
import { factChangePatch, factLogOf, FACT_LOG } from '../src/services/FactChange.js';
import { getDefaultStressSettings } from '../src/storage/stressDefaults.js';

const GUEST_KEY = 'pt_guest_scenarios';
const fixture = (name) => JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8'));
const fresh = () => { invalidateScenarioCache(); invalidateStressCache(); invalidateDecisionCache(); };
const stored = () => JSON.parse(sessionStorage.getItem(GUEST_KEY))[0];
const AT = '2026-12-14T12:00:00.000Z';
const PAID = { dbAmount: 4080, dbStartYear: 0, dbStartAge: 63, dbIndexation: 'lpi5', dbInPayment: true };

async function openGuest(name) {
  enterGuestMode(); clearGuestData();
  sessionStorage.setItem(GUEST_KEY, JSON.stringify([{ ...fixture(name), isActive: true }]));
  fresh();
  await getActiveScenarioAsync(); await getStressSettingsAsync();
}
const says = async (fn) => { try { await fn(); return 'written'; } catch (e) { return e && e.code === PLAN_LOCKED_CODE ? 'refused' : 'error ' + e.message; } };

afterEach(() => { leaveGuestMode(); clearGuestData(); fresh(); });

describe('a guest: Jo says her final-salary pension is already being paid', () => {
  it('the one write is stored: the fact and one entry; the records and the Decision settings as they were', async () => {
    await openGuest('facts-jo-final-salary');
    const before = stored();
    const w = factChangePatch(await getActiveScenarioAsStored(), { kind: 'finalSalary', values: PAID, at: AT, defaults: getDefaultStressSettings() });
    await saveActiveFactChange(w.patch);
    const after = stored();
    expect(after.stressTool.settings.dbInPayment).toBe(true);
    expect(factLogOf(after)).toHaveLength(1);
    expect(JSON.stringify(after.decisionTool.history)).toBe(JSON.stringify(before.decisionTool.history));
    expect(JSON.stringify(after.decisionTool.settings)).toBe(JSON.stringify(before.decisionTool.settings));
    expect(JSON.stringify(after.planDocument)).toBe(JSON.stringify(before.planDocument));
  });

  it('the guest store refuses what the signed-in store refuses: no entry, a key riding along, an entry on a plan not locked', async () => {
    await openGuest('facts-jo-final-salary');
    const w = factChangePatch(await getActiveScenarioAsStored(), { kind: 'finalSalary', values: PAID, at: AT, defaults: getDefaultStressSettings() });
    const { [FACT_LOG]: _l, ...noLog } = w.patch;
    const keep = sessionStorage.getItem(GUEST_KEY);
    expect(await says(() => saveScenario(stored().id, noLog))).toBe('refused');
    expect(await says(() => saveScenario(stored().id, { ...w.patch, planDocument: { note: 'x' } }))).toBe('refused');
    expect(sessionStorage.getItem(GUEST_KEY)).toBe(keep);
    await openGuest('02-pnv-draft');
    const d = factChangePatch(await getActiveScenarioAsStored(), { kind: 'otherIncome', values: { other: 1500 }, at: AT, defaults: getDefaultStressSettings() });
    expect(await says(() => saveActiveFactChange(d.patch))).toBe('refused');
    expect(await says(() => saveScenario(stored().id, d.patch))).toBe('refused');
  });
});

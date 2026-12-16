/**
 * Stored plans brought up to date in memory, as the planner reads them (src/firebase/scenarioMigration.js upgradeScenario,
 * which FirestoreService and the guest store run on every read): one entry per plan, `{ plan, newer, failed }`, the shape
 * the plan readings under src/answers/plan take. Not a test file. Nothing is written.
 */
import { upgradeScenario } from '../../src/firebase/scenarioMigration.js';

export function upgradedList(raws, now) {
  const out = [];
  for (const raw of raws) {
    if (!raw || typeof raw !== 'object' || raw.id == null) continue;
    let u;
    try { u = upgradeScenario(raw, { now }); } catch (e) { u = { scenario: raw, newer: false, error: e }; }
    out.push({ plan: u.scenario && typeof u.scenario === 'object' ? u.scenario : raw, newer: !!u.newer, failed: !!u.error });
  }
  return out;
}

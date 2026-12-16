/**
 * Made-up people for 7.30.0 (what you take from your pension, and a sale after a fall), and the Review driven as a person
 * drives it, in Node. Every figure is invented.
 *
 *   joTaking()               Jo (tests/helpers/joHeld.js), September recorded as gilts £260,000, cash £20,000, shares £150,000
 *   samTaking()              Sam, the full ladder, a statement of what is held inside the margin of the plan's (no difference)
 *   store(plan)              an in-memory store: the plan as stored (text), and the Review's saveTakingNow / removeTakingNow on it
 *   type(page, boxes)        the take form filled in ({ monthly, rises, until }) as a person types it
 *   press(page, name)        a window handler called as the page's button calls it, then the rows waited for
 */
import { joPlan, withMonth, samPlan, settle, JO_NOW } from './joHeld.js';
import { takingPatchOf, takingRemovePatch } from '../../src/services/TakingNow.js';

export const joTaking = () => withMonth(joPlan(), { total: 430000, cash: 20000, shares: 150000 });
export const samTaking = () => samPlan({ shares: 0, bonds: 290000, cash: 70000, other: 0 });

/** An in-memory store for one plan: what a Keep or a Stop writes, folded on as the store folds a patch. */
export function store(plan, { now = JO_NOW, day = '2026-09-30' } = {}) {
  let text = JSON.stringify(plan);
  const writes = [];
  const apply = (patch) => { writes.push(patch); text = JSON.stringify({ ...JSON.parse(text), ...patch }); };
  return {
    get text() { return text; }, get plan() { return JSON.parse(text); }, writes,
    deps: {
      getActiveScenarioAsync: async () => JSON.parse(text), listScenariosAsync: async () => [JSON.parse(text)],
      saveTakingNow: async (said, { years } = {}) => { const P = takingPatchOf(said, { today: day, now, ...(years || {}) }); if (!P.ok) return P; apply(P.patch); return { ok: true, takingNow: P.patch.takingNow }; },
      removeTakingNow: async () => { apply(takingRemovePatch()); return { ok: true }; }
    }
  };
}

export function type(page, { monthly, rises, until } = {}) {
  const d = page.doc;
  const box = d.getElementById('rvTakeBox'); if (box) box.open = true;
  if (monthly !== undefined) d.getElementById('rvTakeMonthly').value = String(monthly);
  if (rises !== undefined) d.getElementById('rvTakeRises').value = rises;
  if (until !== undefined) { const sel = d.getElementById('rvTakeUntil'); const has = [...sel.options].some((o) => o.value === String(until)); if (!has) { const o = d.createElement('option'); o.value = String(until); sel.appendChild(o); } sel.value = String(until); }
}

export async function press(page, name, ...args) {
  await page.win[name](...args);
  await settle(page.win);
  return { rv: page.win._reviewState(), text: page.doc.getElementById('reviewBody').textContent.replace(/\s+/g, ' '), html: page.doc.getElementById('reviewBody').innerHTML };
}

/**
 * This period on the Decision tool's page, installed as index.html installs it, on an engine worker that runs the real engine
 * the way the app's does (`held` laid on the engine's plan, a run on another day on that day), with fewer futures.
 *
 *   thisPeriodPage(plan, { now, mcRuns, stride })  → { tp: the block's state, text: its words }
 */
import { vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { installThisPeriod } from '../../src/ui/thisPeriodUi.js';
import { enginePlanOf } from '../../src/reading/gather.js';
import { stressTestStrategy } from '../../src/strategies/stressTest.js';

const plainRun = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)));

export async function thisPeriodPage(plan, { now, mcRuns, stride }) {
  const build = (s, at = now) => { const p = enginePlanOf({ settings: s, now: at.toISOString() }); p.mcRuns = mcRuns; p.stride = stride; return p; };
  const runInWorker = async (type, payload) => {
    if (type === 'stressRow') return { na: true };
    if (type !== 'strategy') throw new Error('not in this test: ' + type);
    const p = build(payload.settings, payload.now ? new Date(payload.now) : now);
    return plainRun({ p, r: stressTestStrategy(payload.settings.strategyId || 'pots-and-valves', payload.held ? { ...p, held: payload.held } : p) });
  };
  const dom = new JSDOM('<div id="thisPeriod" hidden></div>');
  const win = dom.window, doc = win.document;
  installThisPeriod(win, doc, { getActiveScenarioAsync: async () => plan, listScenariosAsync: async () => [plan], todayOf: () => now, strategyPlanFor: (s) => build(s), runInWorker, stressTestStrategy, names: {} });
  vi.useFakeTimers({ toFake: ['Date'], now });
  try { await win.loadThisPeriodUI(); } finally { vi.useRealTimers(); }
  return { tp: win._thisPeriodState(), text: doc.getElementById('thisPeriod').textContent.replace(/\s+/g, ' ').trim() };
}

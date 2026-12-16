/**
 * Every made-up plan under tests/ (the plan corpus, the stored shapes, the walks' households), as the identity tests of
 * 7.26.2 and 7.27.0 gather them, read on one day; and the variants the 7.28.0 tests read them in: each on its own way and,
 * for a plan not locked, on the full gilt ladder and the ladder with rotation (its total saved equal to its Settings pots).
 * Only modules 7.27.0 has too are imported, so the identity test can run this file on that release's tree.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { upgradeScenario } from '../../src/firebase/scenarioMigration.js';
import { upToDateSeed } from './upToDateSeed.js';

export const CORPUS_NOW = new Date(2026, 11, 12, 12, 0, 0);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const asRead = (raw) => upgradeScenario(upToDateSeed(raw, CORPUS_NOW), { now: CORPUS_NOW }).scenario;
export const isLocked = (p) => !!(p && p.decisionTool && p.decisionTool.settings && p.decisionTool.settings.locked);
const sum = (s) => (+s.equityMin || 0) + (+s.bondMin || 0) + (+s.cashTarget || 0) + (+s.diversifierStart || 0);

export function corpus() {
  const out = [];
  const plans = 'tests/fixtures/plans';
  for (const f of readdirSync(plans).filter((x) => /^\d\d-.*\.json$/.test(x)).sort()) out.push({ name: 'corpus ' + f, raw: read(join(plans, f)) });
  const v4 = 'tests/fixtures/stored/v4';
  for (const f of readdirSync(v4).sort()) out.push({ name: 'stored ' + f, raw: { id: f.replace(/\.json$/, ''), ...read(join(v4, f)) } });
  const walk = 'tests/fixtures/stored/walk';
  for (const f of readdirSync(walk).sort()) {
    for (const [k, list] of Object.entries(read(join(walk, f)))) (Array.isArray(list) ? list : []).forEach((p, i) => { if (p && p.stressTool) out.push({ name: 'walk ' + f + ' ' + k + ' ' + i, raw: p }); });
  }
  return out.map((x) => ({ ...x, plan: asRead(x.raw) }));
}

/** The plan on a ladder way whose total is saved equal to its Settings pots, as choosing the way saves it from them. */
export function pinnedTo(plan, way) {
  const s = plan.stressTool.settings;
  const params = { ...(s.strategyParams || {}), sippTotal: Math.round(sum(s)), isaTotal: Math.round(+s.isaBalance || 0) };
  return { ...plan, stressTool: { ...plan.stressTool, settings: { ...s, strategyId: way, strategyParams: params } } };
}

/** Each plan on its own way, and a plan not locked on the two ladder ways too: [{ name, plan }]. */
export function variants() {
  const out = [];
  for (const c of corpus()) {
    out.push({ name: c.name + ' (own)', plan: c.plan });
    if (!isLocked(c.plan)) for (const way of ['full-il-gilt', 'gilt-rotation']) out.push({ name: c.name + ' (' + way + ')', plan: pinnedTo(c.plan, way) });
  }
  return out;
}

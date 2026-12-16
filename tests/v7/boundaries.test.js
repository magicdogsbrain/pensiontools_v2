/**
 * The layer rules of the code the planner shares with the retired question pages, enforced by reading the code
 * (research/v7/architecture.md 3.1). The question pages' own rules (their screens, state, effects, the files that talked to
 * Firebase and browser storage) went with them after 7.32.0; what holds the shared code stays:
 *
 *  1. src/answers/** never imports src/v7, src/ui, src/storage or src/firebase, and contains no Math.random,
 *     Date.now or bare new Date().
 *  2. The runs and readings the planner's engine worker and pages use read no clock and touch nothing outside.
 *  3. The pure services lifted out of the repositories (the engine config, the lock's commit, the plan from a seed, the
 *     copy) stay pure, and the repositories keep their names as re-exports over them.
 *  4. The words (src/v7/copy) import nothing but where the planner lives (src/appLayout.js, data that imports nothing).
 *  5. The budget is a guide, never an input of the question answers.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, resolve, dirname, sep } from 'node:path';

const ROOT = process.cwd();
const rel = (p) => relative(ROOT, p).split(sep).join('/');

function filesUnder(dir, out = []) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return out;
  for (const name of readdirSync(abs)) {
    const p = join(abs, name);
    if (statSync(p).isDirectory()) filesUnder(rel(p), out);
    else if (/\.(js|jsx|mjs)$/.test(name)) out.push(rel(p));
  }
  return out;
}

/** The code with comments removed; with `keepStrings: false` the contents of string literals go too. */
function strip(src, { keepStrings }) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i = src.indexOf('*/', i + 2); i = i === -1 ? src.length : i + 2; out += ' '; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; j++; }
      out += keepStrings ? src.slice(i, j + 1) : c + c;
      i = j + 1;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** Every module a file pulls in: import … from, export … from, import '…', import('…'), new URL('…', import.meta.url). */
function importsOf(src) {
  const code = strip(src, { keepStrings: true });
  const found = [];
  const patterns = [
    /\b(?:import|export)\b[^'"`;()]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"`]([^'"`]+)['"`]/g,
    /\bnew\s+URL\s*\(\s*['"`]([^'"`]+)['"`]\s*,\s*import\.meta\.url/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]/g
  ];
  for (const re of patterns) for (const m of code.matchAll(re)) found.push(m[1]);
  return [...new Set(found)];
}

/** The names imported from a package: import { a, b as c } from 'x' → ['a', 'b']; a default or namespace import → ['*']. */
function namesImportedFrom(src, pkg) {
  const code = strip(src, { keepStrings: true });
  const names = [];
  const re = new RegExp(`\\bimport\\s+([^;]*?)\\s+from\\s*['"]${pkg.replace(/[/.]/g, '\\$&')}['"]`, 'g');
  for (const m of code.matchAll(re)) {
    const clause = m[1].trim();
    const braces = /\{([^}]*)\}/.exec(clause);
    if (braces) for (const part of braces[1].split(',')) { const n = part.trim().split(/\s+as\s+/)[0].trim(); if (n) names.push(n); }
    if (!braces || /^\w|\*/.test(clause.replace(/\{[^}]*\}/, '').trim())) names.push('*');
  }
  return names;
}

/** A specifier as a path from the repository root ('src/v7/router/routes.js'), or the package name as written. */
function target(file, spec) {
  if (!spec.startsWith('.') && !spec.startsWith('/')) return spec;
  return rel(resolve(join(ROOT, dirname(file)), spec.split('?')[0]));
}
const read = (file) => readFileSync(join(ROOT, file), 'utf8');
const targetsOf = (file) => importsOf(read(file)).map((s) => target(file, s));
const codeOf = (file) => strip(read(file), { keepStrings: false });
const under = (path, dir) => path === dir || path.startsWith(dir + '/');
const isPackage = (t) => !t.startsWith('src/') && !t.startsWith('tests/');

const ANSWERS = filesUnder('src/answers');
const COPY = filesUnder('src/v7/copy');

describe('the checker itself', () => {
  it('finds every form of import, and ignores comments', () => {
    const src = `
      import a from './a.js';
      import { b,
        c } from "../b.js";
      import './side.css';
      export { d } from './d.js';
      export * from './e.js';
      // import z from './commented.js';
      /* import y from './blocked.js'; */
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      const lazy = () => import('./lazy.js');
      import json from './x.json' with { type: 'json' };
    `;
    expect(importsOf(src).sort()).toEqual(['../b.js', './a.js', './d.js', './e.js', './lazy.js', './side.css', './worker.js', './x.json']);
  });
  it('reads the names imported from a package', () => {
    expect(namesImportedFrom(`import { getAuth, signOut as out } from 'firebase/auth';\nimport { x } from 'firebase/app';`, 'firebase/auth')).toEqual(['getAuth', 'signOut']);
    expect(namesImportedFrom(`import * as fs from 'firebase/firestore';`, 'firebase/firestore')).toEqual(['*']);
    expect(namesImportedFrom(`import app from 'firebase/app';`, 'firebase/app')).toEqual(['*']);
  });
  it('strips strings and comments before looking for the clock', () => {
    const code = strip(`const s = "Date.now() in a string"; // new Date()\nconst t = \`window\`; const u = 'don\\'t';`, { keepStrings: false });
    expect(code).not.toMatch(/Date|window/);
    expect(CLOCK.some((re) => re.test(strip('const d = new Date();', { keepStrings: false })))).toBe(true);
    expect(CLOCK.some((re) => re.test(strip('const d = new Date(env.today);', { keepStrings: false })))).toBe(false);
    expect(OUTSIDE.some((re) => re.test('root = window.document'))).toBe(true);
    expect(OUTSIDE.some((re) => re.test('const allocation = relocation + windowed'))).toBe(false);
  });
  it('found the files it is meant to read', () => {
    expect(ANSWERS).toContain('src/answers/c/answer.js');
    expect(ANSWERS).toContain('src/answers/c/schema.js');
    expect(ANSWERS).toContain('src/answers/plan/read.js');
    expect(COPY).toContain('src/v7/copy/common.js');
  });
});

const CLOCK = [/\bMath\s*\.\s*random\b/, /\bDate\s*\.\s*now\b/, /\bnew\s+Date\s*\(\s*\)/, /\bnew\s+Date\s*(?![\s(])/, /\bperformance\s*\.\s*now\b/];
const OUTSIDE = [/\bwindow\b/, /\blocation\b/, /\bsessionStorage\b/, /\blocalStorage\b/, /\bWorker\b/, /\bnavigator\b/, /\bfetch\s*\(/];

describe('rule 1 — the answers are pure and know nothing of the screen or of saving', () => {
  const BANNED = ['src/v7', 'src/ui', 'src/storage', 'src/firebase', 'src/workers'];
  it.each(ANSWERS)('%s', (file) => {
    for (const t of targetsOf(file)) for (const dir of BANNED) expect(under(t, dir), `${file} imports ${t}`).toBe(false);
    const code = codeOf(file);
    for (const re of [...CLOCK, ...OUTSIDE]) expect(re.test(code), `${file} uses ${re}`).toBe(false);
  });
});

describe('the runs and readings read no clock of their own and touch nothing outside', () => {
  it('the ways\' run, the mix\'s, the household\'s, the keep test\'s and the bad years\' (the engine worker runs them; the date arrives as today)', () => {
    for (const file of ['src/answers/plan/lastsRun.js', 'src/answers/plan/waysRun.js', 'src/answers/plan/way.js', 'src/answers/plan/mixRun.js', 'src/answers/plan/mix.js', 'src/answers/plan/householdRun.js', 'src/answers/plan/household.js', 'src/answers/plan/hold.js', 'src/answers/plan/move.js', 'src/answers/plan/paste.js', 'src/answers/plan/keepTest.js', 'src/answers/plan/keepRun.js', 'src/answers/plan/stressPanel.js', 'src/answers/plan/stressPanelRun.js']) for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(codeOf(file)), `${file} uses ${re}`).toBe(false);
  });
  it('no answer file fetches a market file itself: the market is the one loader\'s (src/reading/market.js), handed in as data', () => {
    const fetchers = [...COPY, ...ANSWERS].filter((f) => /\bfetch\s*\(/.test(codeOf(f)) || /equity\.json|gilts\.json/.test(strip(read(f), { keepStrings: true })));
    expect(fetchers).toEqual([]);
  });
});

describe('the pure services lifted out of the repositories', () => {
  const NOT_PURE = (t) => under(t, 'src/storage') || under(t, 'src/firebase') || under(t, 'src/ui') || t.startsWith('firebase');
  /** The pure files a service may import from src/storage: the migrations, the schema, the stress defaults, what a plan states, "up to date". */
  const STORAGE_PURE = ['src/storage/migrations.js', 'src/storage/schema.js', 'src/storage/stressDefaults.js', 'src/storage/stated.js', 'src/storage/upToDate.js'];
  it('the engine config (services/SimulationConfig.js) is pure; the repository still exports the old name as a wrapper over it', () => {
    const f = 'src/services/SimulationConfig.js';
    for (const t of targetsOf(f)) expect(NOT_PURE(t), `${f} imports ${t}`).toBe(false);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(codeOf(f)), `${f} uses ${re}`).toBe(false);
    expect(targetsOf('src/storage/StressRepository.js')).toContain(f);
    expect(strip(read('src/storage/StressRepository.js'), { keepStrings: true })).toMatch(/export function createSimulationConfigFromSettings\(/);
  });
  it('the lock\'s commit (services/PlanCommit.js) is pure; the repositories and PlanLock keep their names as re-exports over it; the guard imports it, not the other way round', () => {
    const f = 'src/services/PlanCommit.js';
    for (const t of targetsOf(f)) expect(NOT_PURE(t), `${f} imports ${t}`).toBe(false);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(codeOf(f)), `${f} uses ${re}`).toBe(false);
    expect(targetsOf('src/storage/ScenarioRepository.js')).toContain(f);
    expect(targetsOf('src/storage/DecisionRepository.js')).toContain(f);
    expect(targetsOf('src/services/PlanLock.js')).toContain(f);
    const repo = strip(read('src/storage/ScenarioRepository.js'), { keepStrings: true });
    for (const n of ['seedDecisionFromStress', 'unlockPatchesOf', 'getDefaultDecisionSettings', 'sharedBudgetView']) expect(repo).toMatch(new RegExp('export \\{[^}]*\\b' + n + '\\b'));
    expect(strip(read('src/storage/DecisionRepository.js'), { keepStrings: true })).toMatch(/export \{ decisionSettingsChecksum \}/);
    expect(targetsOf('src/services/LockedPlanGuard.js')).toContain(f);
    expect(targetsOf(f)).not.toContain('src/services/LockedPlanGuard.js');
  });
  it('the plan from a seed (services/PlanFromSeed.js) is pure; the repositories and PlanSeed.js keep their names as re-exports', () => {
    const f = 'src/services/PlanFromSeed.js';
    for (const t of targetsOf(f)) expect(NOT_PURE(t) && !STORAGE_PURE.includes(t), `${f} imports ${t}`).toBe(false);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(codeOf(f)), `${f} uses ${re}`).toBe(false);
    expect(targetsOf('src/services/PlanSeed.js')).toContain(f);
    expect(targetsOf('src/storage/ScenarioRepository.js')).toContain(f);
    const seed = strip(read('src/services/PlanSeed.js'), { keepStrings: true });
    for (const n of ['seedToScenario', 'checkSeed', 'uniqueName', 'checkPlanName', 'targetAtAge', 'compressSteps']) expect(seed).toMatch(new RegExp('export \\{[^}]*\\b' + n + '\\b'));
    const repo = strip(read('src/storage/ScenarioRepository.js'), { keepStrings: true });
    for (const n of ['getDefaultTaxYears', 'getDefaultBudget']) expect(repo).toMatch(new RegExp('export \\{[^}]*\\b' + n + '\\b'));
    expect(repo).toMatch(/export function getDefaultScenario\(/);
    expect(repo).toMatch(/export function defaultStrategyBlock\(/);
  });
  it('the copy\'s rules (services/PlanCopy.js) are pure, and the repository keeps its duplicateScenario over them', () => {
    const f = 'src/services/PlanCopy.js';
    for (const t of targetsOf(f)) expect(NOT_PURE(t), `${f} imports ${t}`).toBe(false);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(codeOf(f)), `${f} uses ${re}`).toBe(false);
    expect(targetsOf('src/storage/ScenarioRepository.js')).toContain(f);
  });
});

describe('the words stay out of the code that calculates', () => {
  it('src/v7/copy imports nothing but where the planner lives (common.js\'s links), which is data that imports nothing itself', () => {
    for (const file of COPY.filter((f) => f !== 'src/v7/copy/banned.js')) expect(targetsOf(file), file).toEqual(file === 'src/v7/copy/common.js' ? ['src/appLayout.js'] : []);
    expect(targetsOf('src/appLayout.js')).toEqual([]);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(codeOf('src/appLayout.js')), `src/appLayout.js uses ${re}`).toBe(false);
  });
});

describe('the budget is a guide, never an input (research/v7/budget-step.md "The rule")', () => {
  const ANSWER_CODE = ANSWERS.filter((f) => ['a', 'b', 'c', 'd', 'shared'].some((d) => under(f, `src/answers/${d}`)));
  it('found the answer code it is meant to read', () => {
    expect(ANSWER_CODE).toContain('src/answers/a/answer.js');
    expect(ANSWER_CODE).toContain('src/answers/d/answer.js');
    expect(ANSWER_CODE).toContain('src/answers/shared/toEngine.js');
    expect(ANSWER_CODE).not.toContain('src/answers/keep/budgetSheet.js');
  });
  it.each(ANSWER_CODE)('%s neither imports src/answers/keep/ nor names a budget, outside comments', (file) => {
    for (const t of targetsOf(file)) expect(under(t, 'src/answers/keep'), `${file} imports ${t}`).toBe(false);
    const code = strip(read(file), { keepStrings: true });
    expect(/budget/i.test(code), `${file} names "budget" outside a comment`).toBe(false);
  });
});

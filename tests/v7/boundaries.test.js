/**
 * The layer rules of V7, enforced by reading the code (research/v7/architecture.md 3.1; build brief section 1;
 * research/v7/your-plan.md 4.1 — rule 3 made stricter, of a different kind, on 17 Oct 2026).
 *
 *  1. src/answers/** never imports src/v7, src/ui, src/storage or src/firebase, and contains no Math.random,
 *     Date.now or bare new Date().
 *  2. Screens and components never import an answer function or an engine: they import only preact, components,
 *     words, the address functions, the pure readers, the formatter and a question's input list. No hooks in
 *     screens; hooks only in components.
 *  3. V7 writes a plan only through ONE file, by declared field paths, past the lock guard (research/v7/editing-in-v7.md 1 —
 *     the rule changed on 17 Oct 2026 from "V7 can reach no write" when "About you and when" became editable in V7):
 *     3a. Reach: every import reachable from V7's entry points — static, dynamic, `export from`, worker URLs — is
 *         walked. No file reached is under src/storage, src/firebase or src/workers, nor is src/ui/inlineHandlers.js,
 *         with seven named pure exceptions (the project's public settings, the upgrade, the migrations, the schema, the
 *         stress defaults, and since 7.25.0 what a plan states and the reading of "Bring your plans up to date"), each of
 *         which may import only the others, src/constants.js, src/services, src/utils,
 *         src/strategies and src/data.
 *     3b. Firebase: exactly three V7 files import a `firebase` package, each by its own names — src/v7/effects/planSource.js
 *         (reads: firebase/app, firebase/auth, firebase/firestore/lite, read-only names), src/v7/effects/planWrite.js
 *         (writes: firebase/firestore/lite, `doc`, `updateDoc`, `addDoc`, `deleteDoc`, `collection` and, since 7.25.0,
 *         `runTransaction` only) and, since
 *         road-to-7.md step 11 (6.44.0), src/v7/effects/account.js (the account page: firebase/auth by the names the
 *         planner's AuthService uses for sign-in, sign-up, the Google pop-up, the confirmation and reset emails, deleteUser,
 *         signOut and reloading the user — no reauthenticate: the planner has none; firebase/firestore/lite by doc,
 *         deleteDoc, getDocs, collection, query, where, and since 7.1.0 setDoc in place of updateDoc). Every other name fails.
 *     3c. Write words: `updateDoc` appears in planWrite.js only (once, in its one write); account.js writes the account's
 *         settings document (lastSeenVersion, and since 7.1.0 lastLocation) with ONE setDoc merged into it — the one setDoc
 *         V7 can reach, on that document alone; and `addDoc` in planWrite.js only (once, in its one create — road-to-7.md
 *         step 7: "Keep this as a plan" makes a NEW plan itself; the copy, the opened file, the example and the hand-over
 *         go through it too); `deleteDoc` appears in planWrite.js (its one delete of one plan, after a confirm that names it:
 *         road step 11) and in account.js (the account's deletion, document by document: three call sites); setDoc
 *         (but that one), writeBatch and runTransaction appear nowhere V7 can reach — but for (7.25.0) ONE runTransaction in
 *         planWrite.js: "Bring my plans up to date", each plan read and written whole in its own transaction, past the guard
 *         of src/storage/upToDate.js (exactly what the chain writes for the plan as stored, nothing else). V7 can update fields
 *         of a plan that exists, add a new one and delete one; it replaces a plan only to bring it up to date, and never
 *         writes two at once.
 *     3d. Browser storage: only named effects files touch it, each only the keys its row allows; the window's plans
 *         (pt_guest_scenarios) are read by planSource.js with getItem only and written by planWrite.js only (setItem, never
 *         removed: a delete is the list without the plan). The visitor's count and reminders (pt_guest_minutes,
 *         pt_guest_nag_level, pt_guest_handoff) are reached only through services/GuestMeter.js (guestMeter.js names no
 *         key); the What's new mark (pt_lastSeenVersion) is named by whatsNew.js only. The hand-over
 *         seed (pt_v7_plan_seed) and its receipt are retired: no V7 file names them or imports their keys.
 *     3e. Field paths: planWrite.js checks every patch against the declared list (src/answers/plan/schema.js ALL_WRITES)
 *         before its one write; the effect's own test drives it with random boxes and plans (tests/v7/plan/planWrite.test.js).
 *     3f. The lock: planWrite.js imports the guard (services/LockedPlanGuard.js) and calls it before its one write.
 *  4. Only src/v7/effects/, src/v7/testing/ and src/v7/main.jsx use window, location, storage, Worker or the clock.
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
const isPackage = (t) => !t.startsWith('src/') && !t.startsWith('v7/') && !t.startsWith('tests/');

const ANSWERS = filesUnder('src/answers');
const V7 = filesUnder('src/v7');
const isScreenLayer = (f) => under(f, 'src/v7/screens') || under(f, 'src/v7/components') || f === 'src/v7/App.jsx';
const mayTouchOutside = (f) => under(f, 'src/v7/effects') || under(f, 'src/v7/testing') || f === 'src/v7/main.jsx';

/** Every file reachable from the entry points, by every form of import. */
function reach(entries) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const f = queue.shift();
    if (seen.has(f) || isPackage(f) || !existsSync(join(ROOT, f)) || !/\.(js|jsx|mjs)$/.test(f)) continue;
    seen.add(f);
    for (const t of targetsOf(f)) if (!isPackage(t)) queue.push(t);
  }
  return [...seen].sort();
}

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
    expect(V7).toContain('src/v7/App.jsx');
    expect(V7).toContain('src/v7/main.jsx');
    expect(V7).toContain('src/v7/effects/planSource.js');
  });
  it('the walk follows a dynamic import', () => {
    expect(reach(['src/v7/effects/index.js'])).toContain('src/v7/effects/planSource.js');
    expect(reach(['src/v7/effects/index.js'])).toContain('src/firebase/scenarioMigration.js');
  });
  it('the plan reading loads with the plan source only (your-plan.md 4.5): nothing the shell imports statically reaches it', () => {
    // the walk without the dynamic import: planSource.js is left out, and with it read.js, PlanReading.js and LifeStage.js
    const staticReach = (entries) => {
      const seen = new Set(); const queue = [...entries];
      while (queue.length) {
        const f = queue.shift();
        if (seen.has(f) || isPackage(f) || !existsSync(join(ROOT, f))) continue;
        seen.add(f);
        const code = strip(read(f), { keepStrings: true });
        for (const m of code.matchAll(/\b(?:import|export)\b[^'"`;()]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) { const t = target(f, m[1] || m[2]); if (!isPackage(t)) queue.push(t); }
      }
      return seen;
    };
    const shell = staticReach(['src/v7/main.jsx']);
    for (const f of ['src/v7/effects/planSource.js', 'src/answers/plan/read.js', 'src/services/PlanReading.js', 'src/services/LifeStage.js', 'src/firebase/scenarioMigration.js']) expect(shell.has(f), f).toBe(false);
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

describe('rule 2 — screens and components work out nothing', () => {
  const allowed = (t) =>
    t === 'preact' || t.startsWith('preact/') ||
    under(t, 'src/v7/components') || under(t, 'src/v7/screens') || under(t, 'src/v7/copy') || under(t, 'src/v7/styles') ||
    t === 'src/v7/router/routes.js' || t === 'src/v7/state/select.js' || t === 'src/v7/rail/index.js' ||
    t === 'src/answers/shared/format.js' || /^src\/answers\/[a-z]+\/schema\.js$/.test(t) ||
    // the parity marks (lead4.md G1): markup only, the fact register and the helpers that write data-fact, and the field
    // table's ids that a box carries as data-field (lead4.md R3, G5)
    ['src/reading/facts.js', 'src/reading/mark.js', 'src/reading/Mark.jsx', 'src/reading/sentenceMarks.js', 'src/reading/fields.js'].includes(t);
  const files = V7.filter(isScreenLayer);
  it.each(files)('%s', (file) => {
    for (const t of targetsOf(file)) {
      expect(allowed(t), `${file} imports ${t}`).toBe(true);
      if (!under(file, 'src/v7/components')) expect(t, `${file}: no hooks in a screen`).not.toBe('preact/hooks');
      if (!under(file, 'src/v7/components')) expect(t, `${file}: no hooks in a screen`).not.toBe('preact/compat');
    }
  });
});

// ---- rule 3 (research/v7/your-plan.md 4.1): nothing V7 can reach can write a plan ----------------------------------------

const ENTRIES = ['src/v7/main.jsx', 'src/v7/effects/answerWorker.js'];
const REACHED = reach(ENTRIES);
/** The five pure files of today's code the walk may reach (3a). */
// (7.25.0) src/storage/stated.js: the inventory of what a stored plan says, read by the services that used to infer it — a leaf;
// src/storage/upToDate.js: the reading and the one guarded write of "Bring your plans up to date", for both views
const PURE_EXCEPTIONS = ['src/firebase/projectConfig.js', 'src/firebase/scenarioMigration.js', 'src/storage/migrations.js', 'src/storage/schema.js', 'src/storage/stated.js', 'src/storage/stressDefaults.js', 'src/storage/upToDate.js'];
const FORBIDDEN_DIRS = ['src/storage', 'src/firebase', 'src/workers'];
const FORBIDDEN_FILES = ['src/ui/inlineHandlers.js'];
/** The three Firebase files (3b): the reader, the writer and the account effect, each with its packages and the names it may import from each. */
const FIREBASE_FILE = 'src/v7/effects/planSource.js';
const WRITE_FILE = 'src/v7/effects/planWrite.js';
const ACCOUNT_FILE = 'src/v7/effects/account.js';
const FIREBASE_FILES = {
  [FIREBASE_FILE]: {
    'firebase/app': ['initializeApp'],
    // 7.1.0: updateCurrentUser carries a sign-in kept under the old app name over to the default app once; the two
    // connect… names reach the local emulators in the signed-in tests' build only (src/firebase/projectConfig.js)
    'firebase/auth': ['initializeAuth', 'indexedDBLocalPersistence', 'browserLocalPersistence', 'browserSessionPersistence', 'onAuthStateChanged', 'signOut', 'updateCurrentUser', 'connectAuthEmulator'],
    'firebase/firestore/lite': ['getFirestore', 'collection', 'getDocs', 'connectFirestoreEmulator']
  },
  [WRITE_FILE]: {
    // (7.25.0) runTransaction: "Bring my plans up to date", each plan written whole in its own transaction (storage/upToDate.js)
    'firebase/firestore/lite': ['doc', 'updateDoc', 'addDoc', 'deleteDoc', 'collection', 'runTransaction']
  },
  // road-to-7.md step 11: the names the planner's AuthService uses (src/firebase/AuthService.js) — no reauthenticate — and the
  // account's own Firestore names: its settings document's one write, the deletion document by document, the query for the
  // fund-suggestion rows this person filed
  [ACCOUNT_FILE]: {
    'firebase/auth': ['signInWithEmailAndPassword', 'createUserWithEmailAndPassword', 'signInWithPopup', 'GoogleAuthProvider', 'browserPopupRedirectResolver', 'sendEmailVerification', 'sendPasswordResetEmail', 'deleteUser', 'signOut', 'reload'],
    // 7.1.0: the settings document's one write is a setDoc merged into it (an account made here has none until then)
    'firebase/firestore/lite': ['doc', 'deleteDoc', 'getDocs', 'collection', 'query', 'where', 'setDoc']
  }
};
/** Never, anywhere V7 can reach: V7 cannot replace a plan, nor write two at once. (`deleteDoc` left this list with road step 11: one plan deleted after a confirm that names it, and the account's own deletion; `setDoc` with 7.1.0, in the account effect alone: its settings document's one write, merged.) */
const NEVER_WORDS = /\b(setDoc|writeBatch|runTransaction)\b/;
/** (7.25.0) The one transaction: "Bring my plans up to date" — in the one write file only, the import, the default and ONE call, whose one write is the plan brought up to date, past storage/upToDate.js's guard. */
const TRANSACTION_WORD = /\brunTransaction\b/g;
/** The settings document's one write (7.1.0): in the account effect only — the import, the default and ONE call, on users/{uid}/profile/settings, merged. */
const SETTINGS_WORD = /\bsetDoc\b/g;
/** The one write word, in the one write file (its one write) only (the account effect's settings write is SETTINGS_WORD since 7.1.0). */
const WRITE_WORD = /\bupdateDoc\b/g;
/** The one create word (road-to-7.md step 7), in the one write file only. */
const CREATE_WORD = /\baddDoc\b/g;
/** The delete word (road-to-7.md step 11): in the one write file (the import, the default, the ONE call) and the account effect's own counted occurrences. */
const DELETE_WORD = /\bdeleteDoc\b/g;
/** The effects that may touch browser storage (3d), and the keys each may name. */
const STORAGE_FILES = {
  'src/v7/effects/draftStore.js': { keys: ['pt_v7_draft'], names: ['sessionStorage', 'localStorage'] },
  'src/v7/effects/activity.js':   { keys: ['pt_lastActivity'], names: [] },
  // (7.12.0) and "No, leave them here" answered in this window, so the hand-over is not offered again here
  'src/v7/effects/planSource.js': { keys: ['pt_guest_scenarios', 'pt_guest_offer_declined'], names: [] },
  'src/v7/effects/planWrite.js':  { keys: ['pt_guest_scenarios'], names: [] },
  'src/v7/effects/openPlace.js':  { keys: [], names: [] },
  // road-to-7.md step 11: the visitor's meter may name the storage object (the keys stay GuestMeter.js's); What's new names its one key
  'src/v7/effects/guestMeter.js': { keys: [], names: ['localStorage'] },
  'src/v7/effects/whatsNew.js':   { keys: ['pt_lastSeenVersion'], names: [] },
  'src/v7/effects/account.js':    { keys: [], names: [] },
  // 7.1.0 (effects/place.js): the way back after signing in and the window's last place (session), the signed-in note (local)
  'src/v7/effects/place.js':      { keys: ['pt_v7_return', 'pt_v7_place', 'pt_v7_signed_in'], names: [] },
  // 7.11.0 (effects/view.js): this browser's copy of the account's choice of view, and the strip's "Not now" (7.11.1: the strip
  // is retired; the note is only removed, for a browser that still holds one)
  'src/v7/effects/view.js':       { keys: ['pt_view', 'pt_view_asked'], names: [] }
};

describe('rule 3a — reach: every import from V7\'s entry points, walked', () => {
  it('reaches V7 and the answers, and nothing under src/storage, src/firebase or src/workers but the five pure files', () => {
    expect(REACHED.length).toBeGreaterThan(100);
    expect(REACHED).toContain('src/v7/App.jsx');
    expect(REACHED).toContain('src/answers/plan/read.js');
    const bad = REACHED.filter((f) => (FORBIDDEN_DIRS.some((d) => under(f, d)) || FORBIDDEN_FILES.includes(f)) && !PURE_EXCEPTIONS.includes(f));
    expect(bad).toEqual([]);
  });
  it.each(PURE_EXCEPTIONS)('%s is pure: it imports only the others, constants, services, utils, strategies and data', (file) => {
    expect(existsSync(join(ROOT, file)), file).toBe(true);
    for (const t of targetsOf(file)) {
      const ok = PURE_EXCEPTIONS.includes(t) || t === 'src/constants.js' || under(t, 'src/services') || under(t, 'src/utils') || under(t, 'src/strategies') || under(t, 'src/data') || under(t, 'src/models');
      expect(ok, `${file} imports ${t}`).toBe(true);
    }
    const code = codeOf(file);
    for (const re of OUTSIDE) expect(re.test(code), `${file} uses ${re}`).toBe(false);
  });
  it('the services the walk reaches never import the repositories or Firebase', () => {
    for (const f of REACHED.filter((x) => under(x, 'src/services') || under(x, 'src/utils') || under(x, 'src/strategies'))) {
      for (const t of targetsOf(f)) {
        expect(FORBIDDEN_DIRS.some((d) => under(t, d)) && !PURE_EXCEPTIONS.includes(t), `${f} imports ${t}`).toBe(false);
        expect(t === 'firebase' || t.startsWith('firebase/'), `${f} imports ${t}`).toBe(false);
      }
    }
  });
});

describe('"Does it last?" — the engine reaches the worker lazily, and nowhere else (research/v7/editing-in-v7.md 10.4)', () => {
  const ENGINE = ['src/strategies/stressTest.js', 'src/strategies/registry.js', 'src/services/OneAnswer.js', 'src/services/NamedStarts.js', 'src/services/SimulationConfig.js', 'src/answers/plan/lastsRun.js', 'src/answers/plan/waysRun.js', 'src/answers/plan/mixRun.js', 'src/answers/plan/householdRun.js', 'src/answers/plan/moveRun.js', 'src/answers/plan/keepRun.js'];
  /** The walk by static imports only (no import(), no worker URL): what a chunk carries before anything lazy is asked for. */
  function staticReach(entries) {
    const seen = new Set(); const queue = [...entries];
    while (queue.length) {
      const f = queue.shift();
      if (seen.has(f) || isPackage(f) || !existsSync(join(ROOT, f))) continue;
      seen.add(f);
      const code = strip(read(f), { keepStrings: true });
      for (const m of code.matchAll(/\b(?:import|export)\b[^'"`;()]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g)) { const t = target(f, m[1] || m[2]); if (!isPackage(t)) queue.push(t); }
    }
    return seen;
  }
  it('the shell and the worker carry none of the engine: neither static walk reaches the strategies, the one-answer readers or the run', () => {
    for (const entry of ['src/v7/main.jsx', 'src/v7/effects/answerWorker.js']) {
      const reached = staticReach([entry]);
      for (const f of ENGINE) expect(reached.has(f), `${entry} reaches ${f} statically`).toBe(false);
    }
  });
  it('the full walk (with the dynamic import) reaches the run and the engine, so the reach rule covers them, and still nothing forbidden', () => {
    for (const f of ENGINE) expect(REACHED, f).toContain(f);
    expect(REACHED).toContain('src/strategies/LadderAndRatchet.js');
    expect(REACHED).toContain('src/data/shiller.js');
  });
  it('the run is imported by the worker alone, and only with import(): no page fallback, so the plan pages\' chunk never carries the engine', () => {
    // the nine ways' run (way-and-mix.md 2.2) and the mix's runs (3.2) share the one test's plan builder, so they import lastsRun.js — and are themselves
    // reached only by the worker's import(); so does the planner (index.html) for the what-if copy of the settings (trySettingsOf, 6.41.0)
    const importers = [...V7, ...ANSWERS].filter((f) => targetsOf(f).includes('src/answers/plan/lastsRun.js'));
    // (7.9.0: "Try the bad years" runs its rows through the one test too — stressPanelRun.js, reached by the worker's import() from step 4)
    // (7.12.0: the answers' plan path, keep/planPath.js, builds the kept plan's config with it — reached only by answers/index.js's import())
    // (7.22.0: "How much risk for how long" runs the one test on the plan's settings re-split — riskLengthRun.js, reached only by the full view's engine worker)
    // (7.23.0: the Tools tab's "your plan with this bought" runs the one test with and without a purchase — boughtRun.js, reached only by the full view's engine worker)
    // (7.24.0: the Household tab's "Saving together" reads a drawing plan alone through the one runner — savingTogetherRun.js, reached only by the full view's engine worker)
    // (engine lane: the test as planned and as held — asHeldRun.js, reached only by the full view's engine worker)
    expect(importers.sort()).toEqual(['src/answers/keep/planPath.js', 'src/answers/plan/asHeldRun.js', 'src/answers/plan/boughtRun.js', 'src/answers/plan/householdRun.js', 'src/answers/plan/keepRun.js', 'src/answers/plan/mixRun.js', 'src/answers/plan/moveRun.js', 'src/answers/plan/riskLengthRun.js', 'src/answers/plan/savingTogetherRun.js', 'src/answers/plan/stressPanelRun.js', 'src/answers/plan/waysRun.js', 'src/v7/effects/answerWorker.js']);
    expect(staticReach(['src/v7/effects/answerWorker.js']).has('src/answers/plan/lastsRun.js'), 'the worker imports the run statically').toBe(false);
    const planPathImporters = [...V7, ...ANSWERS].filter((f) => targetsOf(f).includes('src/answers/keep/planPath.js'));
    // (7.12.0, ruling 9: the Household run reads the two plans' household figure through the plan path's one adapter —
    // householdRun.js, itself reached only by the worker's import())
    expect(planPathImporters.sort(), 'the plan path is imported by answers/index.js and the lazy Household run alone').toEqual(['src/answers/index.js', 'src/answers/plan/householdRun.js']);
    for (const entry of ['src/v7/main.jsx', 'src/v7/effects/answerWorker.js']) expect(staticReach([entry]).has('src/answers/keep/planPath.js'), `${entry} imports the plan path statically`).toBe(false);
    for (const lazy of ['src/answers/plan/waysRun.js', 'src/answers/plan/mixRun.js', 'src/answers/plan/householdRun.js', 'src/answers/plan/moveRun.js', 'src/answers/plan/keepRun.js', 'src/answers/plan/stressPanelRun.js']) {
      const lazyImporters = [...V7, ...ANSWERS].filter((f) => targetsOf(f).includes(lazy));
      // (7.9.0: the held rows of "Try the bad years" walk a ladder's years as the keep test does: stressPanelRun.js, itself lazy, imports keepRun.js)
      expect(lazyImporters.sort(), lazy).toEqual(lazy === 'src/answers/plan/keepRun.js' ? ['src/answers/plan/stressPanelRun.js', 'src/v7/effects/answerWorker.js'] : ['src/v7/effects/answerWorker.js']);
      expect(staticReach(['src/v7/effects/answerWorker.js']).has(lazy), `the worker imports ${lazy} statically`).toBe(false);
    }
    // the page's reading of the way step, the mix step, the household step, "What you hold" and the move (way.js, mix.js, household.js, hold.js, move.js, loaded with the plan source) never reaches the engine — the one-answer words, as lasts.js, they may read
    // the household's reading reaches the engine's CONFIG builder (SimulationConfig.js, pure arithmetic over settings, no engine) through the planner's pooling rule (HouseholdService.js, which the split's words need) — never the strategies, the one test's run or the market data
    for (const page of ['src/answers/plan/way.js', 'src/answers/plan/mix.js', 'src/answers/plan/household.js', 'src/answers/plan/hold.js', 'src/answers/plan/move.js', 'src/answers/plan/keepTest.js', 'src/answers/plan/stressPanel.js']) for (const f of ENGINE.filter((x) => x !== 'src/services/OneAnswer.js' && !(page === 'src/answers/plan/household.js' && x === 'src/services/SimulationConfig.js'))) expect(staticReach([page]).has(f), `${page} reaches ${f}`).toBe(false);
    expect(staticReach(['src/answers/plan/household.js']).has('src/strategies/stressTest.js')).toBe(false);
    // (7.12.0: every reading of a plan's settings works a saver's pots at the stop out on the saving years' futures —
    // PlanReading.withDerivedPots, services/PotsAtStop.js, the same lives as the answer — so the market history those futures
    // are drawn from is reached by every page that reads a plan, as "What you pay in" always reached it; the run and the
    // strategies still are not)
    // the move's reading takes the order sheet's rows and the rotation's split from the pure files, never the run or the strategies (holdings-and-move.md §5, §6)
    for (const f of ['src/strategies/GiltRotation.js', 'src/strategies/stressTest.js']) expect(staticReach(['src/answers/plan/move.js']).has(f), `move.js reaches ${f}`).toBe(false);
  });
  it('the nine ways\' run and the mix\'s read no clock of their own, and the effects that run them name no browser storage', () => {
    for (const file of ['src/answers/plan/waysRun.js', 'src/answers/plan/way.js', 'src/answers/plan/mixRun.js', 'src/answers/plan/mix.js', 'src/answers/plan/householdRun.js', 'src/answers/plan/household.js', 'src/answers/plan/hold.js', 'src/answers/plan/move.js', 'src/answers/plan/moveRun.js', 'src/answers/plan/paste.js', 'src/answers/plan/keepTest.js', 'src/answers/plan/keepRun.js', 'src/answers/plan/stressPanel.js', 'src/answers/plan/stressPanelRun.js']) for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(codeOf(file)), `${file} uses ${re}`).toBe(false);
    for (const file of ['src/v7/effects/ways.js', 'src/v7/effects/mix.js', 'src/v7/effects/household.js', 'src/v7/effects/move.js', 'src/v7/effects/keepTest.js', 'src/v7/effects/stressPanel.js']) {
      expect(/\b(localStorage|sessionStorage)\b/.test(codeOf(file)), file).toBe(false);
      expect(strip(read(file), { keepStrings: true }), file).not.toMatch(/pt_[a-z_]+/);
    }
    // no V7 file fetches a market file itself (lead4.md R5): the rotation watch's index and the Assumptions page's prices are
    // the one market's (src/reading/market.js), loaded on this page by pageMarket.js, the reader taking the figures as data
    // (the file's address is the layout's since the 7.0 groundwork, src/appLayout.js: naming it counts as naming the file)
    const fetchers = [...V7, ...ANSWERS].filter((f) => /\bfetch\s*\(/.test(codeOf(f)) || /equity\.json|gilts\.json|\bLAYOUT\.v7\.(equity|gilts)\b/.test(strip(read(f), { keepStrings: true })));
    expect(fetchers).toEqual([]);
    expect(codeOf('src/v7/effects/move.js')).toMatch(/loadPageMarket/);
    expect(codeOf('src/v7/effects/assumptions.js')).not.toMatch(/loadPageMarket|\bfetch\b/);   // 7.15.0: the Assumptions page reads no market
  });
  it('the engine config moved out of the repository is pure: no repository, no Firebase, no clock, no window', () => {
    const f = 'src/services/SimulationConfig.js';
    for (const t of targetsOf(f)) { expect(under(t, 'src/storage') || under(t, 'src/firebase') || under(t, 'src/ui') || t.startsWith('firebase'), `${f} imports ${t}`).toBe(false); }
    const code = codeOf(f);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(code), `${f} uses ${re}`).toBe(false);
    // the repository still exports the old name, as a wrapper over the service
    expect(targetsOf('src/storage/StressRepository.js')).toContain(f);
    expect(strip(read('src/storage/StressRepository.js'), { keepStrings: true })).toMatch(/export function createSimulationConfigFromSettings\(/);
  });
  it('the answers\' run reads no clock of its own: the date arrives as today', () => {
    const code = codeOf('src/answers/plan/lastsRun.js');
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(code), `lastsRun.js uses ${re}`).toBe(false);
  });
});

describe('"Lock the plan" — the commit\'s pure parts, lifted out of the repositories (research/v7/road-to-7.md step 6)', () => {
  it('services/PlanCommit.js is pure: no repository, no Firebase, no clock, no window; the walk reaches it and never PlanLock.js or the repositories', () => {
    const f = 'src/services/PlanCommit.js';
    expect(REACHED).toContain(f);
    expect(REACHED).toContain('src/answers/plan/lock.js');
    for (const t of targetsOf(f)) expect(under(t, 'src/storage') || under(t, 'src/firebase') || under(t, 'src/ui') || t.startsWith('firebase'), `${f} imports ${t}`).toBe(false);
    const code = codeOf(f);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(code), `${f} uses ${re}`).toBe(false);
    for (const never of ['src/services/PlanLock.js', 'src/storage/ScenarioRepository.js', 'src/storage/DecisionRepository.js']) expect(REACHED, never).not.toContain(never);
    // the repositories and PlanLock keep their names as re-exports over the service
    expect(targetsOf('src/storage/ScenarioRepository.js')).toContain(f);
    expect(targetsOf('src/storage/DecisionRepository.js')).toContain(f);
    expect(targetsOf('src/services/PlanLock.js')).toContain(f);
    const repo = strip(read('src/storage/ScenarioRepository.js'), { keepStrings: true });
    for (const n of ['seedDecisionFromStress', 'unlockPatchesOf', 'getDefaultDecisionSettings', 'sharedBudgetView']) expect(repo).toMatch(new RegExp('export \\{[^}]*\\b' + n + '\\b'));
    expect(strip(read('src/storage/DecisionRepository.js'), { keepStrings: true })).toMatch(/export \{ decisionSettingsChecksum \}/);
    expect(strip(read('src/services/PlanLock.js'), { keepStrings: true })).toMatch(/planOfRecordFor\(s, new Date\(\)[,)]/);   // 7.4.1: with the plan's Stress settings beside it, for the closed years
  });
  it('the lock\'s writer is reached from the one write file only, and the guard imports the pure service (not the other way round)', () => {
    const importers = [...V7, ...ANSWERS].filter((f) => targetsOf(f).includes('src/answers/plan/lock.js'));
    expect(importers).toEqual([WRITE_FILE]);
    expect(targetsOf('src/services/LockedPlanGuard.js')).toContain('src/services/PlanCommit.js');
    expect(targetsOf('src/services/PlanCommit.js')).not.toContain('src/services/LockedPlanGuard.js');
    // the writer takes the worker client from the plan source and never makes a worker of its own
    expect(codeOf(WRITE_FILE)).not.toMatch(/\bWorker\b/);
    expect(strip(read(WRITE_FILE), { keepStrings: true })).toMatch(/client\.document\(/);
  });
});

describe('rule 3b — exactly three V7 files talk to Firebase: the reader, the writer and the account effect, each by its own names', () => {
  it('only planSource.js, planWrite.js and account.js import a firebase package, and nothing in src/answers does', () => {
    const naming = [...V7, ...ANSWERS].filter((f) => targetsOf(f).some((t) => t === 'firebase' || t.startsWith('firebase/')));
    expect(naming.sort()).toEqual(Object.keys(FIREBASE_FILES).sort());
  });
  it.each(Object.entries(FIREBASE_FILES))('%s imports only its packages, by its allowed names', (file, allowedByPkg) => {
    const src = read(file);
    const pkgs = targetsOf(file).filter((t) => t === 'firebase' || t.startsWith('firebase/'));
    expect(pkgs.sort()).toEqual(Object.keys(allowedByPkg).sort());
    for (const [pkg, allowed] of Object.entries(allowedByPkg)) {
      const names = namesImportedFrom(src, pkg);
      expect(names.length, pkg).toBeGreaterThan(0);
      for (const n of names) expect(allowed, `${file} imports ${n} from ${pkg}`).toContain(n);
    }
  });
  it('the writer imports exactly doc, updateDoc, addDoc, deleteDoc, collection and (7.25.0) runTransaction; the reader imports none of the write names; the account effect no app, auth or firestore handle of its own', () => {
    expect(namesImportedFrom(read(WRITE_FILE), 'firebase/firestore/lite').sort()).toEqual(['addDoc', 'collection', 'deleteDoc', 'doc', 'runTransaction', 'updateDoc']);
    for (const n of ['updateDoc', 'doc', 'addDoc', 'deleteDoc']) expect(namesImportedFrom(read(FIREBASE_FILE), 'firebase/firestore/lite')).not.toContain(n);
    expect(namesImportedFrom(read(ACCOUNT_FILE), 'firebase/auth').sort()).toEqual(['GoogleAuthProvider', 'browserPopupRedirectResolver', 'createUserWithEmailAndPassword', 'deleteUser', 'reload', 'sendEmailVerification', 'sendPasswordResetEmail', 'signInWithEmailAndPassword', 'signInWithPopup', 'signOut']);
    expect(namesImportedFrom(read(ACCOUNT_FILE), 'firebase/firestore/lite').sort()).toEqual(['collection', 'deleteDoc', 'doc', 'getDocs', 'query', 'setDoc', 'where']);
    expect(codeOf(ACCOUNT_FILE)).not.toMatch(/\b(initializeApp|getFirestore|getAuth|reauthenticateWithCredential|reauthenticateWithPopup|updateDoc|addDoc)\b/);
    expect(strip(read(ACCOUNT_FILE), { keepStrings: true })).toMatch(/handles\(\)/);
  });
  it('the full firestore package (with its cache and its writes) is never reached', () => {
    for (const f of REACHED) for (const t of targetsOf(f)) expect(t, `${f} imports ${t}`).not.toBe('firebase/firestore');
  });
  it('the writer makes no Firebase app of its own: it takes the reader\'s handle', () => {
    const code = codeOf(WRITE_FILE);
    expect(code).not.toMatch(/\b(initializeApp|getFirestore|getAuth)\b/);
    expect(strip(read(WRITE_FILE), { keepStrings: true })).toMatch(/handles\(\)/);
  });
});

describe('rule 3c — the one write word and the one create word in the one write file; the delete word there and in the account effect, counted; never a replace', () => {
  it.each(REACHED)('%s', (file) => {
    const code = codeOf(file);
    // the account effect's one settings write (7.1.0) is counted below; every other file holds no setDoc at all
    const never = NEVER_WORDS.exec(file === ACCOUNT_FILE ? code.replace(SETTINGS_WORD, '') : file === WRITE_FILE ? code.replace(TRANSACTION_WORD, '') : code);
    expect(never && never[0], `${file} contains ${never && never[0]}`).toBeFalsy();
    const writes = code.match(WRITE_WORD) || [];
    const creates = code.match(CREATE_WORD) || [];
    const deletes = code.match(DELETE_WORD) || [];
    if (file === WRITE_FILE) {
      expect(writes.length, 'the import, the default and the one call').toBe(3);
      expect(creates.length, 'the import, the default and the one call').toBe(3);
      expect(deletes.length, 'the import, the default and the one call (road step 11)').toBe(3);
      expect((code.match(TRANSACTION_WORD) || []).length, 'the import, the default and the one call (7.25.0)').toBe(3);
    } else if (file === ACCOUNT_FILE) {
      // 7.1.0: the import, the default and the one call of setDoc (the settings document, merged); road step 11: the import,
      // the default and the three call sites of deleteDoc (every plan, the settings document, every fund-suggestion row of the person's)
      expect(writes.length, `${file} contains updateDoc`).toBe(0);
      expect((code.match(SETTINGS_WORD) || []).length, 'the import, the default and the one call').toBe(3);
      expect(creates.length, `${file} contains addDoc`).toBe(0);
      expect(deletes.length, 'the import, the default and the three call sites').toBe(5);
    } else {
      expect(writes.length, `${file} contains updateDoc`).toBe(0);
      expect(creates.length, `${file} contains addDoc`).toBe(0);
      expect(deletes.length, `${file} contains deleteDoc`).toBe(0);
    }
  });
  it('the one transaction (7.25.0): ONE F.runTransaction in the writer, whose ONE tx.set is the plan brought up to date, only past storage/upToDate.js\'s guard, on a plan the page named', () => {
    const code = strip(read(WRITE_FILE), { keepStrings: true });
    expect((code.match(/F\.runTransaction\(/g) || []).length).toBe(1);
    expect((code.match(/\btx\.set\(/g) || []).length).toBe(1);
    expect(code).toMatch(/const w = upToDateWhole\(raw, \{ now: at \}\);\s*if \(w\.skip\) return 'skipped';\s*if \(!w\.ok\) return 'read';\s*if \(upToDateRefusal\(raw, w\.whole\)\) return 'refused';\s*tx\.set\(ref, w\.whole\);/);
    expect(code).toMatch(/const ref = F\.doc\(h\.db, 'users', h\.user\.uid, 'scenarios', String\(p\.id\)\);/);
  });
  it('the delete (road-to-7.md step 11): ONE F.deleteDoc call site in the writer, of doc(place.db, users, uid, scenarios, id), after the confirm the reducer insists on; the account effect\'s three, each named; the window\'s plans never removed', () => {
    const code = strip(read(WRITE_FILE), { keepStrings: true });
    expect((code.match(/F\.deleteDoc\(/g) || []).length).toBe(1);
    expect(code).toMatch(/F\.deleteDoc\(F\.doc\(place\.db, 'users', place\.uid, 'scenarios', String\(planId\)\)\)/);
    expect(code).toMatch(/if \(!others\.length\) return \{ problem: 'lastPlan', name, example \};/);
    // one delete and "Delete several" (6.59.0) both go through the same removeOne, the only place that deletes
    expect(code).toMatch(/async function remove\(planId\) \{\s*const r = await removeOne\(planId\);/);
    expect(code).toMatch(/const r = await removeOne\(planId, \{ gone, ticked \}\);/);
    const acc = strip(read(ACCOUNT_FILE), { keepStrings: true });
    expect((acc.match(/F\.deleteDoc\(/g) || []).length).toBe(3);
    expect(acc).toMatch(/F\.deleteDoc\(F\.doc\(h\.db, 'users', uid, 'scenarios', id\)\)/);
    expect(acc).toMatch(/F\.deleteDoc\(F\.doc\(h\.db, 'users', uid, 'profile', 'settings'\)\)/);
    expect(acc).toMatch(/F\.where\('uid', '==', uid\)/);
    expect((acc.match(/F\.setDoc\(/g) || []).length).toBe(1);
    expect(acc).toMatch(/F\.setDoc\(F\.doc\(h\.db, 'users', h\.user\.uid, 'profile', 'settings'\), fields, \{ merge: true \}\)/);
    expect((acc.match(/F\.updateDoc\(/g) || []).length).toBe(0);
    expect((acc.match(/F\.addDoc\(/g) || []).length).toBe(0);
    expect(acc).not.toMatch(/removeItem\(|\.clear\(\)\s*;?\s*\/\/ plans/);
    // the reducer: a delete only after plan/delete (the row's confirm, open on that plan; a locked plan's second step), never from anywhere else
    const reducer = strip(read('src/v7/state/reduce.js'), { keepStrings: true });
    expect(reducer).toMatch(/case A\.PLAN_DELETE:/);
    expect(reducer).toMatch(/if \(!a \|\| a\.kind !== 'delete' \|\| a\.planId !== planId\) return state;/);
    expect(reducer).toMatch(/if \(locked && a\.step !== 2\) return state;/);
    // "Delete several": only from the one confirm that names each ticked plan
    expect(reducer).toMatch(/case A\.PLANS_DELETE_SEVERAL:/);
    expect(reducer).toMatch(/if \(!sv \|\| !sv\.confirm \|\| !sv\.ticked\.length\) return state;/);
    // ... and a locked plan among them only from the second confirm, as the single delete
    expect(reducer).toMatch(/if \(!plan\.going\.length \|\| \(plan\.locked\.length && sv\.step !== 2\)\) return state;/);
    expect(reducer).toMatch(/if \(action\.what === 'delete' && acc\.confirm !== 2\) return state;/);
  });
  it('the create (road-to-7.md step 7): one addDoc call site, on users/{uid}/scenarios, of a plan the planner\'s own mapping made, upgraded and checked first; never a delete of a partner plan made', () => {
    const code = strip(read(WRITE_FILE), { keepStrings: true });
    expect((code.match(/F\.addDoc\(/g) || []).length).toBe(1);
    expect((code.match(/F\.collection\(/g) || []).length).toBe(1);
    // road step 11: the copy, the opened file, the example and the hand-over all go through the one `add`
    for (const fn of ['makeCopy', 'openFile', 'makeExample', 'bringIn']) expect(code, fn).toMatch(new RegExp('async function ' + fn + '\\('));
    expect((code.match(/await add\(scenariosOf\(place\), /g) || []).length).toBeGreaterThanOrEqual(6);
    expect(code).toMatch(/F\.collection\(place\.db, 'users', place\.uid, 'scenarios'\)/);
    expect(targetsOf(WRITE_FILE)).toContain('src/answers/keep/planCreate.js');
    expect(targetsOf(WRITE_FILE)).toContain('src/answers/keep/planSeed.js');
    expect(targetsOf(WRITE_FILE)).toContain('src/firebase/scenarioMigration.js');
    expect(targetsOf(WRITE_FILE)).toContain('src/services/GuestPlans.js');
    for (const n of ['plansFromSeed', 'withPartnerId', 'planProblems']) expect(namesImportedFrom(read(WRITE_FILE), '../../answers/keep/planCreate.js')).toContain(n);
    expect(namesImportedFrom(read(WRITE_FILE), '../../firebase/scenarioMigration.js')).toEqual(['upgradeScenario']);
    // the planner's mapping, lifted pure: the create reaches seedToScenario through PlanFromSeed.js, never the repositories or PlanSeed.js
    expect(REACHED).toContain('src/services/PlanFromSeed.js');
    expect(REACHED).not.toContain('src/services/PlanSeed.js');
    expect(REACHED).not.toContain('src/storage/ScenarioRepository.js');
    // the window's plans are never removed as a key (a delete is the list without the plan, one setItem: road step 11); the planner's repositories are never reached
    expect(code).not.toMatch(/removeItem\(\s*GUEST_PLANS_KEY/);
    expect(codeOf(WRITE_FILE)).not.toMatch(/\bdeleteScenario|\bduplicateScenario|\brenameScenario|\bsetActiveScenarioDoc/);
  });
  it('the planner\'s mapping lifted into services/PlanFromSeed.js is pure, and the repositories and PlanSeed.js keep their names as re-exports', () => {
    const f = 'src/services/PlanFromSeed.js';
    for (const t of targetsOf(f)) expect((under(t, 'src/storage') && !PURE_EXCEPTIONS.includes(t)) || under(t, 'src/firebase') || under(t, 'src/ui') || t.startsWith('firebase'), `${f} imports ${t}`).toBe(false);
    const code = codeOf(f);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(code), `${f} uses ${re}`).toBe(false);
    expect(targetsOf('src/services/PlanSeed.js')).toContain(f);
    expect(targetsOf('src/storage/ScenarioRepository.js')).toContain(f);
    const seed = strip(read('src/services/PlanSeed.js'), { keepStrings: true });
    for (const n of ['seedToScenario', 'checkSeed', 'uniqueName', 'checkPlanName', 'targetAtAge', 'compressSteps']) expect(seed).toMatch(new RegExp('export \\{[^}]*\\b' + n + '\\b'));
    const repo = strip(read('src/storage/ScenarioRepository.js'), { keepStrings: true });
    for (const n of ['getDefaultTaxYears', 'getDefaultBudget']) expect(repo).toMatch(new RegExp('export \\{[^}]*\\b' + n + '\\b'));
    expect(repo).toMatch(/export function getDefaultScenario\(/);
    expect(repo).toMatch(/export function defaultStrategyBlock\(/);
  });
  it('the copy\'s rules lifted into services/PlanCopy.js are pure, and the repository keeps its duplicateScenario over them (road step 11)', () => {
    const f = 'src/services/PlanCopy.js';
    expect(REACHED).toContain(f);
    for (const t of targetsOf(f)) expect(under(t, 'src/storage') || under(t, 'src/firebase') || under(t, 'src/ui') || t.startsWith('firebase'), `${f} imports ${t}`).toBe(false);
    const code = codeOf(f);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(code), `${f} uses ${re}`).toBe(false);
    expect(targetsOf('src/storage/ScenarioRepository.js')).toContain(f);
    expect(targetsOf(WRITE_FILE)).toContain(f);
    expect(namesImportedFrom(read(WRITE_FILE), '../../services/PlanCopy.js')).toContain('copyOf');
    // the plan menu's two field paths are declared (schema.js PLANS_WRITES), and the writer's rename and main-plan writes go through declaredOnly
    expect(strip(read('src/answers/plan/schema.js'), { keepStrings: true })).toMatch(/export const PLANS_WRITES = Object\.freeze\(\['planDetails\.name', 'isActive'\]\);/);
    const w = strip(read(WRITE_FILE), { keepStrings: true });
    expect(w).toMatch(/declaredOnly\(\{ 'planDetails\.name': unique, lastModified: now\(\)\.toISOString\(\) \}\)/);
    expect(w).toMatch(/declaredOnly\(\{ isActive: true \}\)/);
  });
  it('3e, 3f: the writer checks every patch against the declared paths and the lock guard before its one write', () => {
    const code = strip(read(WRITE_FILE), { keepStrings: true });
    expect(targetsOf(WRITE_FILE)).toContain('src/answers/plan/schema.js');
    expect(targetsOf(WRITE_FILE)).toContain('src/services/LockedPlanGuard.js');
    expect(namesImportedFrom(read(WRITE_FILE), '../../answers/plan/schema.js')).toContain('ALL_WRITES');
    for (const n of ['isLockedSettings', 'lockedPlanWriteRefusal']) expect(namesImportedFrom(read(WRITE_FILE), '../../services/LockedPlanGuard.js')).toContain(n);
    // the save and the undo each pass through declaredOnly(...) and lockedRefusal(...) before write(...)
    expect((code.match(/declaredOnly\(/g) || []).length).toBeGreaterThanOrEqual(3);   // the definition, the save, the undo
    expect((code.match(/lockedRefusal\(/g) || []).length).toBeGreaterThanOrEqual(3);
    expect((code.match(/F\.updateDoc\(/g) || []).length).toBe(1);
  });
});

describe('rule 3d — browser storage: only the named effects, only their keys', () => {
  const KEY = /['"](pt_[A-Za-z0-9_]+|nextStepDismissed:)['"]/g;
  /** The keys a file names outside comments. */
  const keysNamed = (file) => [...strip(read(file), { keepStrings: true }).matchAll(KEY)].map((m) => m[1]);
  it('only the named files name a storage key or a storage object', () => {
    const naming = V7.filter((f) => keysNamed(f).length || /\b(localStorage|sessionStorage)\b/.test(codeOf(f)));
    for (const f of naming) expect(Object.keys(STORAGE_FILES), `${f} names a storage key or object`).toContain(f);
    expect(naming).toContain('src/v7/effects/planSource.js');
    expect(naming).toContain('src/v7/effects/activity.js');
    expect(naming).toContain('src/v7/effects/whatsNew.js');
  });
  it('the visitor\'s count, reminders and hand-off keys are reached only through services/GuestMeter.js; the What\'s new mark by whatsNew.js only (road step 11)', () => {
    for (const f of V7) {
      const text = strip(read(f), { keepStrings: true });
      expect(text, f).not.toMatch(/pt_guest_minutes|pt_guest_nag_level|pt_guest_handoff/);
      if (f !== 'src/v7/effects/whatsNew.js') expect(text, f).not.toMatch(/pt_lastSeenVersion/);
    }
    expect(targetsOf('src/v7/effects/guestMeter.js')).toContain('src/services/GuestMeter.js');
    for (const n of ['tick', 'readMinutes', 'isBlocked', 'pendingNag', 'markNagShown']) expect(namesImportedFrom(read('src/v7/effects/guestMeter.js'), '../../services/GuestMeter.js')).toContain(n);
    expect(namesImportedFrom(read(WRITE_FILE), '../../services/GuestMeter.js')).toContain('handoffPayload');
    // the reader may still read the count (isBlocked on readMinutes) and the writer refuse on it; neither names a key
    expect(keysNamed('src/v7/effects/guestMeter.js')).toEqual([]);
  });
  it.each(Object.entries(STORAGE_FILES))('%s names only its own keys', (file, rule) => {
    for (const k of keysNamed(file)) expect(rule.keys, `${file} names ${k}`).toContain(k);
  });
  it('effects/index.js names no key', () => {
    expect(keysNamed('src/v7/effects/index.js')).toEqual([]);
    // 7.11.0: main.jsx forwards to the full view through effects/view.js, which names the view's keys
    expect(keysNamed('src/v7/main.jsx')).toEqual([]);
  });
  it('the window\'s plans are read with getItem only by planSource.js, and written (setItem, never removed) by planWrite.js alone', () => {
    const code = strip(read(FIREBASE_FILE), { keepStrings: true });
    expect(code).toMatch(/getItem\(\s*GUEST_PLANS_KEY\s*\)/);
    expect(code).not.toMatch(/setItem\(\s*GUEST_PLANS_KEY/);
    expect(code).not.toMatch(/removeItem\(\s*GUEST_PLANS_KEY/);
    expect(code.match(/GUEST_PLANS_KEY/g).length).toBeGreaterThanOrEqual(2);
    const writer = strip(read(WRITE_FILE), { keepStrings: true });
    expect(writer).toMatch(/setItem\(\s*GUEST_PLANS_KEY/);
    expect(writer).not.toMatch(/removeItem\(\s*GUEST_PLANS_KEY/);
    for (const f of V7.filter((x) => x !== WRITE_FILE)) expect(strip(read(f), { keepStrings: true }), f).not.toMatch(/setItem\(\s*GUEST_PLANS_KEY|setItem\(\s*['"]pt_guest_scenarios/);
  });
  it('the hand-over seed is retired (road-to-7.md step 7): its key, its receipt, its address and its effect appear nowhere in V7', () => {
    expect(existsSync(join(ROOT, 'src/v7/effects/planSeed.js'))).toBe(false);
    for (const file of V7) {
      const code = strip(read(file), { keepStrings: true });
      expect(code, file).not.toMatch(/pt_v7_plan_seed|pt_v7_plan_receipt|#new-plan/);
      for (const n of ['SEED_KEY', 'RECEIPT_KEY', 'NEW_PLAN_HASH', 'SEED_MAX_AGE_MS']) expect(namesImportedFrom(read(file), '../../answers/keep/planSeed.js'), `${file} imports ${n}`).not.toContain(n);
    }
    // the seed module keeps its names for the planner's own reader (untouched this release); V7 takes only the builder
    const v7Importers = V7.filter((f) => targetsOf(f).includes('src/answers/keep/planSeed.js'));
    expect(v7Importers.sort()).toEqual(['src/v7/effects/planWrite.js', 'src/v7/state/select.js']);
    expect(namesImportedFrom(read(WRITE_FILE), '../../answers/keep/planSeed.js')).toEqual(['buildPlanSeed']);
  });
});

describe('rule 4 — only the effects touch the outside', () => {
  const files = V7.filter((f) => !mayTouchOutside(f));
  it.each(files)('%s', (file) => {
    const code = codeOf(file);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(code), `${file} uses ${re}`).toBe(false);
  });
});

describe('the words stay out of the code that calculates, and the other way round', () => {
  it('src/v7/copy imports nothing but where each app lives (common.js\'s links), which is data that imports nothing itself', () => {
    // the links that leave V7 (COMMON.links) read src/appLayout.js, so one build flag moves them at 7.0 (switch-readiness.md §2 step 1)
    for (const file of filesUnder('src/v7/copy').filter((f) => f !== 'src/v7/copy/banned.js')) expect(targetsOf(file), file).toEqual(file === 'src/v7/copy/common.js' ? ['src/appLayout.js'] : []);
    expect(targetsOf('src/appLayout.js')).toEqual([]);
    for (const re of [...OUTSIDE, ...CLOCK]) expect(re.test(codeOf('src/appLayout.js')), `src/appLayout.js uses ${re}`).toBe(false);
  });
  it('the state, address and rail layers import only each other, input lists, validate.js and the version', () => {
    const files = V7.filter((f) => under(f, 'src/v7/state') || under(f, 'src/v7/router') || under(f, 'src/v7/rail'));
    // (7.8.0: shared/shown.js, the one reader of the figure an answer stands behind — it imports nothing)
    const allowed = (t) => under(t, 'src/v7/state') || under(t, 'src/v7/router') || under(t, 'src/v7/rail') ||
      /^src\/answers\/[a-z]+\/schema\.js$/.test(t) || t === 'src/answers/shared/validate.js' || t === 'src/constants.js' || t === 'src/answers/shared/shown.js';
    // Step 4 brief 4.11: select.js alone may also read schemaParts.js (alreadyStopped, for the retired view) and format.js.
    // The budget step and "Save this as a plan" (budget-step.md; save-as-plan.md C.4, C.5): select.js also reads the pure
    // name rules (planName.js), the budget sheet's check and whether an answer can be saved (src/answers/keep/); the
    // sheet's own reducer (state/budget.js) reads the sheet's catalogue. Nothing in the state calculates an answer.
    // 7.11.1: and the one rule of the view the site opens in (services/ViewChoice.js, which imports nothing): Your account
    // shows the full view as the one it opens in when nothing was chosen, by the same rule as the landing and the full view
    const selectMay = (file, t) => file === 'src/v7/state/select.js' && (t === 'src/answers/shared/schemaParts.js' || t === 'src/answers/shared/format.js' ||
      t === 'src/answers/shared/planName.js' || t === 'src/answers/keep/budgetSheet.js' || t === 'src/answers/keep/planSeed.js' || t === 'src/services/ViewChoice.js');
    const budgetMay = (file, t) => file === 'src/v7/state/budget.js' && t === 'src/answers/keep/budgetSheet.js';
    // The spending shape (research/v7/spending-shape.md 4.3): the reducer's suggestion, presets and "in proportion", and the
    // spend step's picture, are the shape model's own — read through one file, state/shapeModel.js, which reads nothing else.
    const shapeMay = (file, t) => file === 'src/v7/state/shapeModel.js' && t === 'src/answers/shared/shape.js';
    for (const file of files) for (const t of targetsOf(file)) expect(allowed(t) || selectMay(file, t) || budgetMay(file, t) || shapeMay(file, t), `${file} imports ${t}`).toBe(true);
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
  it('the answers and the runner see only the checked inputs: the input lists hold no budget field', async () => {
    const { SCHEMAS } = await import('../../src/v7/state/select.js');
    for (const q of Object.keys(SCHEMAS)) for (const f of SCHEMAS[q].fields) expect(f.path, `${q}.${f.path}`).not.toMatch(/budget|spendHow|skipNoted/i);
    const run = codeOf('src/v7/effects/run.js');
    expect(run, 'the runner never reads state.budget').not.toMatch(/\.budget\b/);
  });
  it('localStorage is handed over by draftStore.js (the activity stamp and the free-time count read it), and may be named by the visitor\'s meter alone besides (road step 11); no V7 file writes a seed to it', () => {
    const naming = V7.filter((f) => /\blocalStorage\b/.test(codeOf(f)));
    expect(naming).toContain('src/v7/effects/draftStore.js');
    for (const f of naming) expect(['src/v7/effects/draftStore.js', 'src/v7/effects/guestMeter.js'], f).toContain(f);
  });
});

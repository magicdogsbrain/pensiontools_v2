/**
 * What every browser test stands on (test plan 7.2, 7.3; build brief 4.9).
 *
 *   test, expect      Playwright's, with one automatic fixture (`watch`) that fails any test whose page logged a
 *                     console error, threw, had a request fail, broke the security policy, or asked for anything outside
 *                     its own site (refused, or stopped quietly with `test.use({ outside: 'block' })`, as the planner
 *                     would call Firebase).
 *   plant, openPlannerWith   what a test puts in this window's storage before the planner opens (a guest's plans, a
 *                     hand-over request), written once, before the page's own script runs.
 *   plannerDrawn      waits for the planner to finish drawing the plan open.
 *
 * No test waits for a length of time.
 */
import { test as base, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLASSIC_PATH, OLD_V7_PATH, OLD_CLASSIC_PATH, OLD_SWITCH_CLASSIC_PATH, CLASSIC_TITLE, atClassic } from './paths.js';

export { expect };
/**
 * The addresses (helpers/paths.js): the planner's page at the site's root; the old addresses that now forward to it
 * (/v7/, the question pages' address until they were retired; /classic/); atClassic(url) for a hand-over's landing.
 */
export { CLASSIC_PATH, OLD_V7_PATH, OLD_CLASSIC_PATH, OLD_SWITCH_CLASSIC_PATH, CLASSIC_TITLE, atClassic };

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DIST = resolve(REPO, process.env.E2E_DIST || 'dist');
export const PROD = `http://127.0.0.1:${Number(process.env.E2E_PORT_PROD || 4173)}`;

/** The moment every browser test is pinned to: the corpus date (tests/fixtures/plans/checks.mjs CORPUS_NOW). */
export const FIXED_NOW = '2026-09-30T08:00:00.000Z';

// ---- the watch: what no page may do -----------------------------------------------------------------------

const isLocal = (u) => { try { const h = new URL(u).hostname; return h === '127.0.0.1' || h === 'localhost' || h === ''; } catch { return true; } };

export const test = base.extend({
  /** 'refuse': a request outside the site fails the test. 'block': it is stopped quietly (the planner, which would call Firebase). */
  outside: ['refuse', { option: true }],

  watch: [async ({ page, context, outside }, use) => {
    const problems = [];
    const allowed = [];
    const add = (text) => { if (!allowed.some((re) => re.test(text))) problems.push(text); };

    // Nothing in a browser test reaches the internet: not the live site, not Firebase, not a font host.
    await context.route((url) => /^https?:$/.test(url.protocol) && !isLocal(url.href), (route) => {
      if (outside === 'refuse') add(`asked for something outside the site: ${route.request().url()}`);
      return route.abort();
    });

    await context.exposeFunction('e2eReportPolicy', (text) => add(`security policy: ${text}`));
    await context.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) => {
        window.e2eReportPolicy(`${e.effectiveDirective || e.violatedDirective} blocked ${e.blockedURI || 'inline'} (${e.sourceFile || 'page'}:${e.lineNumber || 0})`);
      });
    });

    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const from = (m.location() && m.location().url) || '';
      if (from && !isLocal(from)) return;                                         // a request this test stopped
      if (outside === 'block' && /Failed to load resource|net::ERR_FAILED/.test(m.text())) return;
      add(`console error: ${m.text()}`);
    });
    page.on('pageerror', (e) => add(`uncaught error: ${e.message}`));
    page.on('requestfailed', (r) => {
      if (!isLocal(r.url())) return;
      const why = (r.failure() && r.failure().errorText) || '';
      if (/ERR_ABORTED|NS_BINDING_ABORTED|cancelled|Load request cancelled/i.test(why)) return;   // the page moved on
      add(`request failed: ${r.url()} ${why}`);
    });
    page.on('response', (r) => {
      if (!isLocal(r.url())) return;
      // The server answers a missing path as Cloudflare Pages does (often the home page with a 200) and marks it.
      const path = new URL(r.url()).pathname;
      if (r.headers()['x-e2e-fallback']) add(`asked for a file that is not there: ${path}`);
      else if (r.status() >= 400) add(`HTTP ${r.status()}: ${r.url()}`);
    });

    await use({ problems, allow: (re) => allowed.push(re) });

    expect(problems, 'the page must not log an error, fail a request, or break the security policy').toEqual([]);
  }, { auto: true }]
});

// ---- what a test puts in the browser before the planner opens -------------------------------------------------

let plantings = 0;
/**
 * Puts entries in the tab's sessionStorage and localStorage before the planner's own script first runs, ONCE: the next
 * time this page opens an address of the site (page.goto, a reload) the entries are there from the first line of the page,
 * as if an earlier visit had left them (guest plans in pt_guest_scenarios, the hand-over request of src/services/OpenPlace.js,
 * a remembered setting). Later openings in the same tab find what the planner itself left, never the planted entries again.
 * Each call plants once; several calls plant in order. Never in a frame (only the tab's own page).
 */
export async function plant(page, { session = {}, local = {} } = {}) {
  const mark = `e2e-planted-${++plantings}`;
  await page.addInitScript(([m, s, l]) => {
    if (window !== window.top) return;
    const done = String(window.name || '').split(' ').filter(Boolean);
    if (done.includes(m)) return;
    for (const [k, v] of Object.entries(s)) sessionStorage.setItem(k, v);
    for (const [k, v] of Object.entries(l)) localStorage.setItem(k, v);
    window.name = [...done, m].join(' ');
  }, [mark, session, local]);
}

/** plant(), then open the planner at the site's root (CLASSIC_PATH) and wait for its app: guest plans and a hand-over request read as the page opens. */
export async function openPlannerWith(page, entries, { wait = true } = {}) {
  await plant(page, entries);
  await page.goto(PROD + CLASSIC_PATH);
  if (wait) await expect(page.locator('#mainApp')).toBeVisible({ timeout: 45_000 });
}

/** Write a small record under the run's output folder (test-results/, uploaded with the report). */
export function record(testInfo, relPath, data) {
  const file = join(testInfo.project.outputDir, relPath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  return file;
}

// ---- waits and budgets -------------------------------------------------------------------------------------

// Chromium cannot slow a worker: waits are measured at full speed × SLOWDOWN, which stands for a phone four times
// slower than the reference machine — 4 there, less on a machine already slower than it (e2e/global-setup.js).
export const SLOWDOWN = Number(process.env.E2E_SLOWDOWN) || 4;
// On GitHub's runners (process.env.CI: two shared cores, a container, the engine worker beside the browser) our budgets
// times CI_FACTOR, stated here: the same limits, read on a slower machine, never skipped.
export const CI_FACTOR = process.env.CI ? 2.5 : 1;
export const STRIP_BUDGET = 2_500 * SLOWDOWN * CI_FACTOR;
export const PANEL_BUDGET = 9_600 * SLOWDOWN * CI_FACTOR;
// "Your review" (7.10.0; spec-7100 §4.1): one row of a review's run (a Moving review's as planned and what is held, a
// Living-on-it review's from today), 1.2 s idle on the reference machine; measured at full speed against 1.5 s × the slowdown.
export const REVIEW_BUDGET = 1_500 * SLOWDOWN * CI_FACTOR;
export const KEY_DELAY = 120;        // one key at a time, as a person types (catches a box that loses its place)

/**
 * The planner has finished drawing the plan open: its root carries the busy mark (`data-busy`, src/reading/busy.js) from
 * the moment it opens or a plan changes until every form is filled and no run is in flight. A form typed into before then
 * is filled over when the plan's own fill lands (the month form on a slow runner, GitHub's runs of 13 Dec 2026), so a test
 * waits for the mark to go, as a person waits for the page to finish opening. A settling wait, not a budget.
 */
export async function plannerDrawn(page, timeout = 45_000) {
  await expect(page.locator('html:not([data-busy])')).toHaveCount(1, { timeout: timeout * CI_FACTOR });
}

/** A fixture's words that must never be on a screen (test plan 9, P4), on top of the banned list. */
// 7.3.3: and the months "before the plan" by any of their names (nobody retired has them)
export const NEVER_ON_SCREEN = ['bridge', 'FIRE', 'years to go', 'countdown', 'contribution', 'on track', 'run-up', 'run up', 'before your plan starts', 'before the plan starts', 'before the plan’s income starts', "before the plan's income starts", 'before your plan’s income starts', 'next 6 April', 'Next April'];
export async function neverSaid(page, words = NEVER_ON_SCREEN) {
  const text = await page.locator('body').innerText();
  return words.filter((w) => (w === w.toUpperCase() ? new RegExp(`\\b${w}\\b`).test(text) : text.toLowerCase().includes(w.toLowerCase())));
}

// ---- accessibility (test plan 8.3) -------------------------------------------------------------------------

const AXE_EXCEPTIONS = JSON.parse(readFileSync(join(REPO, 'e2e', 'axe-exceptions.json'), 'utf8')).exceptions;

/**
 * axe-core, WCAG 2.1 A and AA: contrast, labels, names, landmarks. Returns the violations as text.
 * An exception (e2e/axe-exceptions.json) names a rule, optionally one element, and always a reason.
 */
export async function axeProblems(page) {
  const found = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const out = [];
  for (const v of found.violations) {
    for (const node of v.nodes) {
      const target = node.target.join(' ');
      if (AXE_EXCEPTIONS.some((x) => x.rule === v.id && (!x.selector || x.selector === target))) continue;
      out.push(`${v.id} (${v.impact}): ${target} — ${v.help}`);
    }
  }
  return out;
}

/**
 * Browser tests of the planner (test plan 7–11).
 *
 * One local build, never the live site and never a real account: <E2E_DIST>/prod, the published build exactly as
 * deployed (the planner at /; the old addresses /v7/ and /classic/ forward to it) — no test hooks. `npm run e2e:build`
 * makes it. It is served by e2e/helpers/serve.mjs, which sends the real security headers from public/_headers and the
 * redirects in _redirects.
 *
 * Settings from the environment (all optional):
 *   E2E_DIST        the folder holding prod/ (default: dist)
 *   E2E_PORT_PROD   default 4173
 */
import { defineConfig, devices } from '@playwright/test';
import { CLASSIC_PATH } from './e2e/helpers/paths.js';

const CI = !!process.env.CI;
const DIST = process.env.E2E_DIST || 'dist';
const PORT_PROD = Number(process.env.E2E_PORT_PROD || 4173);

const chromium = (width, height, more = {}) => ({
  ...devices['Desktop Chrome'], viewport: { width, height }, deviceScaleFactor: 1, ...more
});
const phone = { hasTouch: true, isMobile: true };

// Which script runs at which size (test plan 7.4, 8.1, 8.3). Each at 390 and 1440 unless said:
//   production           the published build: its files, its headers, and every old address (/v7/…, /classic/…) landing on
//                        the planner at /, nothing under /v7/ answered "not there"
//   planner-unchanged    the planner's own page, as it always was
//   planner-month-fill   Month by month's missed months filled in, the line under Calculate / Save, a failed Calculate kept
//   planner-this-period  living on it (7.18.0): This period on Monthly Entry, Over the years on History
//   planner-saver-opens  the planner opens a saver on their own tab, and its setup wizard has a door for them
//   planner-bad-years    "Try the bad years" on the planner's Scenarios page (7.9.0)
//   moving-tab           the Moving tab (7.17.0)
//   plan-stopped-work    the month work stopped (research/plan-start.md §7, cases a and c)
//   plan-close           a plan closed when someone goes back to work
//   plan-back-to-work    back to work (research/plan-start.md §2 J)
//   plan-no-runup-words  no months "before the plan" in the planner (7.3.3)
//   planner-way-change   changing the way of drawing or the mix on a locked plan (7.19.0)
//   saving-mix-speed     Saving: your mix side by side, how much risk for how long (7.22.0)
//   planner-tools        the Tools tab (7.23.0)
//   planner-saving-together   Saving together on the Household tab (7.24.0)
//   planner-starts-from-held  a plan that has stopped starts from what you hold (7.26.0)
//   planner-bought-way-lock-day   a saver's bought way gets one count; a lock part-way through a tax year (7.26.1)
//   planner-ladder-saver-pot      a gilt ladder chosen while saving is bought from the one pot at the stop (7.26.2)
//   planner-ladder-what-you-hold  a gilt ladder plan's month says what it holds by kind (7.27.0)
//   planner-test-on-what-you-hold the Review tests what is held beside what the plan holds (7.28.0)
//   planner-one-answer   one answer from today's figures on every page of a plan in its drawing years (7.29.0)
//   planner-facts-under-lock  a fact put right on a locked plan without unlocking it
//   planner-what-you-take     what you take from your pension (7.30.0)
//   planner-lock-from-the-day a lock priced from the day it is made, what you hold said on a locked plan (7.32.0)
//   planner-pots-as-held      Pots & Valves and Buckets in order tested on what is held, one count on every page
//   planner-held-paste        a platform's export pasted on Moving: each gilt by its SEDOL, each share asked as one company's shares
//   planner-month-paste       one entry a month: a paste on Monthly Entry fills the month; saved, the list and the record agree
//   planner-take-box          the box for what you take on This period, and the card's two sentences
//   old-worker           an old service worker cleared by the kill switch (public/sw.js): its own server, at 1440 only
const BOTH = ['production', 'planner-unchanged', 'planner-month-fill', 'planner-this-period', 'planner-saver-opens', 'planner-bad-years', 'moving-tab', 'plan-stopped-work', 'plan-close', 'plan-back-to-work', 'plan-no-runup-words', 'planner-way-change', 'saving-mix-speed', 'planner-tools', 'planner-saving-together', 'planner-starts-from-held', 'planner-bought-way-lock-day', 'planner-ladder-saver-pot', 'planner-ladder-what-you-hold', 'planner-test-on-what-you-hold', 'planner-one-answer', 'planner-facts-under-lock', 'planner-what-you-take', 'planner-lock-from-the-day', 'planner-pots-as-held', 'planner-held-paste', 'planner-month-paste', 'planner-take-box'];
const only = (names) => names.map((n) => `**/${n}.spec.js`);

const projects = [
  { name: 'phone-390',    use: chromium(390, 844, phone), testMatch: only(BOTH) },
  { name: 'desktop-1440', use: chromium(1440, 900),       testMatch: only([...BOTH, 'old-worker']) }
];

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.js',   // measures this machine's speed for the time budgets
  outputDir: 'test-results',
  fullyParallel: true,
  retries: 0,                       // a test that needs a second go is hiding something: fix the wait
  forbidOnly: CI,
  workers: CI ? 2 : undefined,       // a GitHub runner has 2 cores; more workers starve the engine worker
  timeout: 60_000,
  expect: {
    timeout: 10_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.001, animations: 'disabled', caret: 'hide', scale: 'css' }
  },
  reporter: [['html', { open: 'never', outputFolder: 'playwright-report' }], ['list']],
  metadata: { dist: DIST, prod: `http://127.0.0.1:${PORT_PROD}` },
  use: {
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    colorScheme: 'dark',            // one fixed colour scheme
    serviceWorkers: 'block',
    contextOptions: { reducedMotion: 'reduce' },
    trace: 'retain-on-failure'
  },
  webServer: [
    { command: `node e2e/helpers/serve.mjs ${DIST}/prod ${PORT_PROD}`, url: `http://127.0.0.1:${PORT_PROD}${CLASSIC_PATH}`, reuseExistingServer: !CI, timeout: 20_000 }
  ],
  projects
});

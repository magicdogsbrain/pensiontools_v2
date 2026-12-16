/**
 * The browser tests' addresses on the test server: the planner at the site's root (src/appLayout.js), and the two old
 * addresses the build forwards to it (vite.layout.js).
 *
 * A file of its own so playwright.config.js can read the addresses without loading the whole helper (app.js re-exports
 * them for the specs).
 */
import { LAYOUT } from '../../src/appLayout.js';

/** The planner's page, from the site's root. */
export const CLASSIC_PATH = LAYOUT.classic.at;
/** The old question pages' address (retired after 7.32.0): a forward to the planner at CLASSIC_PATH. */
export const OLD_V7_PATH = LAYOUT.v7.at;
/** The planner's address before 7.0 (the site's root), where links shared then point (`?demo=1m`, `?signin=1`). */
export const OLD_CLASSIC_PATH = '/';
/** The planner's address from 7.0 to 7.12, where old links point: a forward to CLASSIC_PATH. */
export const OLD_SWITCH_CLASSIC_PATH = '/classic/';
/** The planner's title. */
export const CLASSIC_TITLE = /^PensionTools$/;

/** True when an address is the planner's page (its folder, or its index.html): where a hand-over lands. */
export const atClassic = (u) => { const p = new URL(u).pathname; return p === CLASSIC_PATH || p === CLASSIC_PATH + 'index.html'; };

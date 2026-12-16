/**
 * Where the planner lives, and the addresses its page uses: the privacy policy and the market data the nightly job keeps
 * fresh. One layout: the planner at the site's root. The two old addresses, /classic/ (the planner's from 7.0 to 7.12)
 * and /v7/ (the question pages, retired after 7.32.0), are forwards to it, written by the build (vite.layout.js).
 *
 * Every address is relative to the planner's page, as the bundle's own `base: './'` is. `at` is where it is served from
 * the site's root (the browser tests' address, e2e/helpers/paths.js).
 *
 * `v7` keeps the old question pages' addresses as they were, relative to /v7/: only words kept from those pages read them
 * (src/v7/copy/common.js), and every address under /v7/ now lands on the planner.
 *
 * Data only: this file imports nothing, so the planner's words (src/v7/copy/common.js) can read it.
 */

export const LAYOUT = Object.freeze({
  v7: Object.freeze({
    at: '/v7/',
    classic: '../',
    privacy: '../privacy.html',
    data: '../data/'
  }),
  classic: Object.freeze({
    at: '/',
    v7: 'v7/',                           // the old question pages' address: a forward to the planner since they were retired
    privacy: 'privacy.html',             // the published privacy policy: the landing page's and the sign-in screen's footers
    data: './data/'                      // the nightly market data folder (gilts.json, equity.json): the page and its engine worker read it (src/reading/market.js)
  })
});

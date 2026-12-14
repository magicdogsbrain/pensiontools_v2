/**
 * The crawl (test plan 7.4, 8.3; brief 2.4 line 57, section 7 line 8). The test build, at all four sizes.
 *
 *  1. Every address, opened directly as a first-time visitor: ready, the screen it should be, looked over
 *     (no rubbish, geometry, targets on a phone), and the accessibility rules with zero violations.
 *  2. Every named state at its own address (with the accessibility rules), and then at every address — C's, and
 *     (step 4) A's and B's once their states, screens and addresses exist. On A and B no state may show a
 *     countdown, and the retired view and the stop-now answer are read under the retired rules too.
 *  3. V7 cannot change a plan: a LOCKED plan from the corpus is put where today's app keeps guest plans,
 *     every V7 address is visited (the saved plans' pages among them, which read that plan) and every link followed,
 *     and the stored text is byte-identical afterwards. The only things V7 itself may store are its own draft,
 *     `pt_v7_draft`, in this tab — also after A and B have been used and a hand-over made between them — and the
 *     planner's own activity note, `pt_lastActivity`, which V7 records on every page so an idle planner window cannot
 *     sign out someone reading the preview (research/v7/your-plan.md 4.3).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, v7, waitsFor, lookOver, axeProblems, checkScreenOnPage, notIgnored, namedStates, readState, drawState, retiredWording, fixtureTyping, mustFill, ADDRESSES, FRONT_LINKS, NEEDS, BUILT, REPO, LAYOUT_UNDER_TEST, CI_FACTOR } from './helpers/app.js';
import { parse, screenName } from '../src/v7/router/routes.js';
import { BUILT as BUILT_QUESTIONS } from '../src/v7/rail/questions.js';

/** The steps of A and B, in rail order, for the walk below. */
const BUILT_STEPS = Object.fromEntries(['a', 'b'].map((q) => [q, BUILT_QUESTIONS[q] ? BUILT_QUESTIONS[q].steps.map((s) => s.id) : []]));

test.describe('every address, as a first-time visitor', () => {
  for (const { hash, screen } of ADDRESSES) {
    test(`${hash} opens, is sound and is accessible`, async ({ page }) => {
      const app = v7(page, 'test');
      await app.open(hash);
      await app.ready();
      expect(await app.screen()).toBe(screen);
      // Nothing demands another tool first: an address that needs figures asks for them in place.
      await app.check();
      expect(await axeProblems(page), 'accessibility (WCAG 2.1 A and AA)').toEqual([]);
      // The address is kept as given (or becomes the one for "not found"); no figure is ever put in it.
      expect(new URL(page.url()).hash).not.toMatch(/\d/);
    });
  }

  test('every link on every screen leads somewhere', async ({ page }) => {
    const app = v7(page, 'test');
    await app.open('#/');
    await app.ready();
    const seen = new Set();
    const queue = ADDRESSES.map((a) => a.hash);
    let followed = 0;
    while (queue.length && followed < 80) {
      const hash = queue.shift();
      if (seen.has(hash)) continue;
      seen.add(hash);
      followed += 1;
      await app.go(hash);
      await app.ready();
      const links = await page.locator('#app a[href]').evaluateAll((els) => els.map((el) => el.getAttribute('href')));
      for (const href of links) {
        if (href.startsWith('#')) queue.push(href);
        else expect([LAYOUT_UNDER_TEST.v7.classic, LAYOUT_UNDER_TEST.v7.privacy], `a link out of V7 on ${hash}: ${href}`).toContain(href);   // only ever to the classic planner and the privacy policy (src/appLayout.js)
      }
    }
    // The front door offers every question; none is a dead link (L6). A built question opens its numbers step.
    if (BUILT.screens) for (const link of FRONT_LINKS) expect([...seen]).toContain(link);
  });
});

test.describe('every named state', () => {
  test.beforeEach(() => waitsFor('hooks', 'states', 'screens'));

  for (const name of namedStates()) {
    test(`${name}: drawn at its own address — sound and accessible`, async ({ page }) => {
      const state = readState(name);
      const app = v7(page, 'test');
      await app.open('#/');
      await drawState(page, state);
      expect(await app.screen()).toBe(screenName(state.route));
      const problems = [...(await lookOver(page)), ...(await checkScreenOnPage(page))];
      expect(problems.filter(notIgnored), name).toEqual([]);
      expect(await axeProblems(page), `accessibility of ${name}`).toEqual([]);
    });

    test(`${name}: every address opens over it`, async ({ page }) => {
      const state = readState(name);
      const app = v7(page, 'test');
      await app.open('#/');
      for (const { hash, screen } of ADDRESSES) {
        await drawState(page, { ...state, route: parse(hash) });
        expect(await app.screen(), `${name} at ${hash}`).toBe(screen);
        const problems = [...(await lookOver(page)), ...(await checkScreenOnPage(page))];
        expect(problems.filter(notIgnored), `${name} at ${hash}`).toEqual([]);
      }
    });
  }
});

/** A's and B's named states (step 4 P5): the same two checks, plus the saver's and the retired view's words. */
for (const q of ['a', 'b']) {
  test.describe(`every named state of question ${q.toUpperCase()}`, () => {
    test.beforeEach(() => waitsFor('hooks', ...NEEDS[q], `${q}States`));

    // "Stop now" (the stop age is today's age) is read under the retired rules as well as the saver's (brief 4.9).
    const stopNow = (state) => {
      const r = state.answers && state.answers[q] && state.answers[q].result;
      return !!(r && r.inputs && r.inputs.stop && r.inputs.you && r.inputs.stop.age === r.inputs.you.age);
    };

    for (const name of namedStates(q)) {
      test(`${q}/${name}: drawn at its own address — sound, accessible, no countdown`, async ({ page }) => {
        const state = readState(name, q);
        const app = v7(page, 'test', q);
        await app.open('#/');
        await drawState(page, state);
        expect(await app.screen()).toBe(screenName(state.route));
        await app.check();                                       // lookOver, checkScreen, and the saver's words on A and B
        if (stopNow(state)) expect(retiredWording(await page.locator('#app').innerText()), `${q}/${name} (stop now)`).toEqual([]);
        expect(await axeProblems(page), `accessibility of ${q}/${name}`).toEqual([]);
      });

      test(`${q}/${name}: every address opens over it`, async ({ page }) => {
        // every address of a couple's state is a run of its own: 60 s here; on GitHub's runners one address alone has taken
        // over 90 s (7.15.0's push), so there the limit is five minutes and the settling wait is the one that says which.
        // The couple's answer at phone width has sat at 50 s of the 60 s on this machine for two releases (7.21.0, 7.22.0) and
        // ran over it in a full run: it is given 120 s here, the others keep 60 s.
        test.setTimeout(CI_FACTOR > 1 ? 300_000 : name === 'answer-B5-couple' ? 120_000 : 60_000);
        const state = readState(name, q);
        const app = v7(page, 'test', q);
        await app.open('#/');
        for (const { hash, screen } of ADDRESSES) {
          await drawState(page, { ...state, route: parse(hash) });
          expect(await app.screen(), `${q}/${name} at ${hash}`).toBe(screen);
          const problems = [...(await lookOver(page)), ...(await checkScreenOnPage(page))];
          expect(problems.filter(notIgnored), `${q}/${name} at ${hash}`).toEqual([]);
        }
      });
    }
  });
}

test.describe('V7 cannot change a plan', () => {
  // Where today's app keeps a guest's plans (src/firebase/FirestoreService.js GUEST_KEY) and the hand-off copy
  // (src/services/GuestMeter.js KEY_HANDOFF). V7 is on the same site, so the same tab sees both.
  const GUEST_KEY = 'pt_guest_scenarios';
  const HANDOFF_KEY = 'pt_guest_handoff';
  const OWN_KEY = 'pt_v7_draft';
  const ACTIVITY_KEY = 'pt_lastActivity';   // the planner's idle-sign-out note, which V7 keeps up (your-plan.md 4.3)
  // road-to-7.md step 11: the What's new mark (a first-visit visitor is marked seen silently) and the visitor's meter (the planner's own
  // keys, GuestMeter.js): written by design while a plan of the person's own is in the window
  const STEP11_KEYS = ['pt_lastSeenVersion', 'pt_guest_minutes', 'pt_guest_nag_level'];

  test('a locked plan in guest storage is byte-identical after every address is visited', async ({ page }) => {
    const plan = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'plans', '20-locked-start-after-stop.json'), 'utf8'));
    expect(plan.decisionTool, 'corpus plan 03 is the locked fixture').toBeTruthy();
    expect(plan.planDocument, 'corpus plan 03 carries a plan document').toBeTruthy();
    const stored = JSON.stringify([plan]);
    const handoff = JSON.stringify({ scenarios: [plan], at: '2026-09-30T08:00:00.000Z' });

    const app = v7(page, 'test');
    await app.open('#/');
    await app.ready();
    await page.evaluate(([gk, g, hk, h]) => { sessionStorage.setItem(gk, g); localStorage.setItem(hk, h); }, [GUEST_KEY, stored, HANDOFF_KEY, handoff]);
    // A fresh load: from here on, every storage write is V7's own (the test build counts them since load).
    await page.reload();
    await app.drawn();
    await app.ready();
    const before = await page.evaluate(() => ({ session: { ...sessionStorage }, local: { ...localStorage } }));
    expect(before.session[GUEST_KEY]).toBe(stored);

    // Every address, moved to inside the tab…
    for (const { hash } of ADDRESSES) { await app.go(hash); await app.ready(); }
    // …every address opened cold (a fresh load runs the start-up code again)…
    for (const { hash } of ADDRESSES) { await app.open(hash); await app.ready(); }
    // …and, once there are screens, the question used as a person would: figures typed, the answer asked for,
    // every rail link followed. This is where a draft is written.
    if (BUILT.screens && BUILT.shell) {
      await app.open('#/');
      await app.type('front.c.pot', '250000', { path: 'you.pot' });
      await app.click('front.c.show');
      await app.type('c.you.age', '58', { path: 'you.age' });
      await app.click('c.action.show');
      await app.ready(120_000);
      for (const step of BUILT_QUESTIONS.c.steps.map((s) => s.id)) { await app.rail(step); await page.goBack(); await app.drawn(); }
      await page.reload();
      await app.drawn();
      await app.ready(120_000);
    }
    // Step 4: A and B used the same way — the four (five) things typed, the answer asked for, every rail step
    // followed, and one hand-over from A to B. Still nothing but V7's own draft may be written.
    for (const q of ['a', 'b']) {
      if (!NEEDS[q].every((p) => BUILT[p])) continue;
      const typing = fixtureTyping(q === 'a' ? 'A1' : 'B1');
      const four = Object.fromEntries(mustFill(q, typing).map((p) => [p, typing[p]]).filter(([, v]) => v !== undefined));
      if (typing['spend.kind']) four['spend.kind'] = typing['spend.kind'];
      app.as(q);
      await app.go(`#/${q}/numbers`);
      await app.fill(four);
      await app.click(`${q}.action.show`);
      await app.ready(120_000);
      for (const step of BUILT_STEPS[q]) { await app.rail(step); await page.goBack(); await app.drawn(); }
      if (q === 'a' && BUILT.carry && BUILT.bOpen) {
        await app.go('#/a/answer');
        await app.ready(120_000);
        await app.click('a.next.b');
        await app.as('b').at('b.numbers');
      }
      await page.reload();
      await app.drawn();
      await app.ready(120_000);
    }

    const after = await page.evaluate(() => ({ session: { ...sessionStorage }, local: { ...localStorage } }));
    // Byte for byte.
    expect(after.session[GUEST_KEY] === stored, 'the guest plan text is byte-identical').toBe(true);
    expect(after.local[HANDOFF_KEY] === handoff, 'the hand-off copy is byte-identical').toBe(true);
    // Nothing else appeared or changed, except V7's own draft in this tab.
    const { [OWN_KEY]: own, ...sessionRest } = after.session;
    expect(sessionRest).toEqual(before.session);
    const { [ACTIVITY_KEY]: activityAfter, ...localRest } = after.local;
    const { [ACTIVITY_KEY]: activityBefore, ...localBefore } = before.local;
    for (const k of STEP11_KEYS) { delete localRest[k]; delete localBefore[k]; }
    expect(localRest).toEqual(localBefore);
    expect(activityAfter, 'the activity note is a time').toMatch(/^\d{10,}$/);
    if (BUILT.screens && BUILT.shell) expect(typeof own, 'the draft is kept in this tab').toBe('string');
    // The draft holds what was typed and nothing of the plan.
    if (own) { expect(own).not.toContain('planDocument'); expect(own).not.toContain('decisionTool'); }

    // The test build counts every storage write since load: only V7's own key.
    if (BUILT.hooks) {
      const writes = await page.evaluate(() => window.__pt.writes());
      expect(Object.keys(writes).filter((k) => k !== OWN_KEY && k !== ACTIVITY_KEY && !STEP11_KEYS.includes(k)), 'storage keys written by V7').toEqual([]);
    }
  });
});

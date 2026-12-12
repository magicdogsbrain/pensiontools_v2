/**
 * s27 · Pat, 63 · R6 · the Review on a locked plan with months recorded · FACTS   @phone
 *
 * Pat, 63, signed in, makes the plan in the planner's set-up as someone already drawing, with a pension of £450,000 and an
 * ISA of £30,000 as totals and £24,000 a year to live on, locks it from Stress settings, records November 2026 (£450,000 and £30,000) and December
 * (£446,000 and £30,000), then opens the Review. Worked by hand:
 *   the figures it starts from   the last record: £446,000 + £30,000 = £476,000
 *   the move since November      446,000 − 450,000 = −4,000, which is what was taken plus what the investments did:
 *                                the two figures the Review states add up to −4,000 (to the pound, each shown whole)
 *   the years tested             from 63, the age Pat typed, to the age the Review says: that many years
 *   the chance from today        the same on the Review and on From here, opened from the Review's own link
 *   nothing saved                the plan as stored is the same before and after reading the Review
 */
import { test, expect } from '@playwright/test';
import { ask } from './ask.js';
import { accountFor, made, plansOf } from './account.js';
import { at, signIn, fullPage } from './routes.js';
import { money, neverOnAnyPage } from './read.js';
import { fullViewDrawing, stressTotals, lockFromStressSettings, monthlyEntry, saveMonth } from './made.js';
import { knownUnanswered } from './known.js';
import { PAT63 } from './people.js';
import { readFileSync } from 'node:fs';

const VERSION = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const ROUTE = { path: 'the planner\'s set-up (already drawing) > Stress settings: £450,000, £30,000 and £24,000 a year > lock > Monthly Entry November and December > Review > its link to From here', who: 'signed in', view: 'full', asked: 'where the plan stands, read as one piece' };
// "That is 83.6% of the futures" (From here and the Review say the chance in the same words)
const pctOf = (t) => { const m = /That is ([\d.]+)% of the futures/.exec(String(t)); return m ? Number(m[1]) : null; };
const yearsOf = (t) => { const m = /for all (\d+) years/.exec(String(t)) || /the next (\d+) years/.exec(String(t)); return m ? Number(m[1]) : null; };
const stored = (p) => JSON.stringify({ doc: p && p.planDocument, decision: p && p.decisionTool, stress: p && p.stressTool && p.stressTool.settings });

test('s27 · Pat, 63, reads the Review of a locked plan with two months recorded @phone', async ({ page }) => {
  knownUnanswered('s27');
  test.setTimeout(420_000);
  const me = await made(accountFor(PAT63), { lastSeenVersion: VERSION });
  await ask(PAT63, 'R6', ROUTE, async (q) => {
    await at(page);
    await q.step('sign in', () => signIn(page, me));
    await q.step('the set-up: Pat, 63, already drawing', () => fullViewDrawing(page, { name: 'Pat drawing', age: PAT63.age }));
    await q.step('Stress settings: £450,000, £30,000 and £24,000 a year, Save', () => stressTotals(page, { pension: PAT63.pot, isa: PAT63.isa, yearly: PAT63.yearly }));
    await q.step('lock from Stress settings', () => lockFromStressSettings(page));
    await q.step('Monthly Entry, November 2026', () => monthlyEntry(page, { month: '2026-11', pension: PAT63.pot, isa: PAT63.isa }));
    await q.step('Save November', () => saveMonth(page));
    await q.step('Monthly Entry, December 2026', () => monthlyEntry(page, { month: '2026-12', pension: PAT63.potDec, isa: PAT63.isa }));
    await q.step('Save December', () => saveMonth(page));
    const before = stored((await plansOf(me.uid))[0]);

    await q.step('the Review', () => fullPage(page, 'review'));
    const review = page.locator('#reviewBody');
    // the test from today's figures has finished when its sentence is on the page
    await q.step('the Review\'s test from today', () => expect.poll(async () => pctOf(await review.innerText()), { timeout: 180_000 }).not.toBeNull());
    const where = await review.locator('section[data-rv="where"]').innerText();
    const changed = await review.locator('section[data-rv="changed"]').innerText().catch(() => '');
    const lasts = await review.locator('section[data-rv="lasts"]').innerText();

    const total = /: £([\d,]+) in all/.exec(where);
    q.exact('the figures the Review starts from, in all', total ? money(total[1]) : null, PAT63.potDec + PAT63.isa, { byHand: '446,000 + 30,000 = 476,000 (the December record)', owner: 'FACTS' });
    const fell = /your (?:pension|pots) fell by £([\d,]+) \(£([\d,]+) to £([\d,]+)\)/.exec(changed);
    q.exact('how far the pots fell since November (the ISA the same)', fell ? money(fell[1]) : null, PAT63.pot - PAT63.potDec, { byHand: '450,000 − 446,000 = 4,000', owner: 'FACTS' });
    const taken = /£([\d,]+) was taken out before tax/.exec(changed);
    const inv = /the investments (added|took away) £([\d,]+)/.exec(changed);
    const split = taken && inv ? -money(taken[1]) + (inv[1] === 'added' ? 1 : -1) * money(inv[2]) : null;
    q.exact('what was taken and what the investments did, added up', split, -(PAT63.pot - PAT63.potDec), { byHand: '−taken + investments = 446,000 − 450,000 = −4,000', tolerance: 1, owner: 'FACTS' });
    const ages = /from age (\d+) to (\d+)/.exec(lasts);
    const years = yearsOf(lasts);
    q.exact('the age the test starts from', ages ? Number(ages[1]) : null, PAT63.age, { byHand: 'Pat is 63, in the plan\'s first year', owner: 'FACTS' });
    q.exact('the years the test covers', years, ages ? Number(ages[2]) - PAT63.age : null, { byHand: 'the end age the Review states − 63', owner: 'FACTS' });
    const rvChance = pctOf(lasts);
    // (fix round) the line under the title names the strategy; "fallen short", never "half of them had by"
    const head = await review.locator('.rv-head .hint').innerText();
    q.exact('the strategy named under the title', head.includes('Pots & Valves'), true, { byHand: 'the plan\'s strategy, Pots & Valves', owner: 'FACTS' });
    q.exact('the words for when the short ones fell short', /half of them had by/.test(lasts), false, { byHand: '"half of them had fallen short by age …"', owner: 'FACTS' });
    q.never('the Review', await neverOnAnyPage(page, { view: 'full' }));

    await q.step('the Review\'s link to From here', () => review.getByRole('link', { name: /This test on its own page/ }).click());
    const fh = page.locator('#fromHereResults');
    await q.step('From here, run on the plan\'s own steps', () => expect.poll(async () => pctOf(await fh.innerText()), { timeout: 180_000 }).not.toBeNull());
    const fhText = await fh.innerText();
    q.exact('the chance from today on From here, as on the Review', pctOf(fhText), rvChance, { byHand: 'the same test on the same figures', owner: 'FACTS' });
    q.exact('the years on From here, as on the Review', yearsOf(fhText), years, { byHand: 'the same years left', owner: 'FACTS' });
    q.exact('the plan as stored, after reading the Review', stored((await plansOf(me.uid))[0]) === before, true, { byHand: 'reading never saves', owner: 'FACTS' });
  });
});

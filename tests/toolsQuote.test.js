/**
 * "I've been quoted an annuity" (7.23.0): the quote in plain terms with no plan (bought.js quoteFactsOf), and the plan with
 * it bought beside the plan as it is (boughtRun.js), on the Tools tab and in the front page's dialog. Fictional plans only
 * (the committed test corpus, brought up to date in memory); every quote is made up.
 *
 *  - the pay-back age, the life tables and the worth after 10 and 20 years, worked by hand;
 *  - a quote paying more for the same cost never looks worse; a level quote looks worse after 20 years than one rising with
 *    prices that starts at the same figure;
 *  - the page: the sums at once, then the two sides from the worker, the tax-free sentence, the true facts with public links
 *    opening in a new tab; a plan still saving and a ladder way say in one sentence why they are not tested;
 *  - working it on an open plan and a locked one leaves the stored plan byte for byte; every control speaks the grammar.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { JSDOM } from 'jsdom';
import { quoteFactsOf, quoteCheck } from '../src/answers/plan/bought.js';
import { boughtBasis, runBought } from '../src/answers/plan/boughtRun.js';
import { survival } from '../src/services/LongevityModel.js';
import { installTools, TOOLS_DIALOG_ID } from '../src/ui/toolsUi.js';
import { MONEYHELPER_COMPARE_URL, sidesSentence, taxFreeSentence, quoteFactListHtml, BOUGHT_WORDS } from '../src/ui/boughtView.js';
import { handlersOf } from './helpers/handlers.js';
import { corpus, entryOf } from './v7/plan/_plans.js';

const DAY = '2026-12-14';
const raw = corpus();
const planOf = (k) => entryOf(raw[k], DAY).plan;

describe('the quote in plain terms, worked by hand', () => {
  it('£100,000 paying £6,000 a year, level, at 65', () => {
    // Each year's £6,000 in today's money at 2.5% a year: year k is worth 6,000 ÷ 1.025^(k−1). The sum of n years is
    // 6,000 × (1 − 0.97561^n) ÷ 0.02439: after 21 years £98,700, after 22 years £102,240, so it pays back after 22 years,
    // at 87. After 10 years a year buys 6,000 ÷ 1.025^10 = £4,687; after 20, 6,000 ÷ 1.025^20 = £3,662.
    const f = quoteFactsOf({ cost: 100000, annual: 6000, rises: 'level', ageNow: 65, people: [{ sex: 'm', by: 1961.5 }, { sex: 'f', by: 1961.5 }] });
    expect(f.per100k).toBe(6000);
    expect(f.payback).toEqual({ years: 22, age: 87 });
    expect(f.worth).toEqual({ 10: 4687, 20: 3662 });
    expect(f.alive.map((x) => x.sex)).toEqual(['m', 'f']);
    for (const x of f.alive) expect(x.of20).toBe(Math.round(20 * survival(65, 1961.5, x.sex, 22)));
    expect(f.alive[1].of20).toBeGreaterThanOrEqual(f.alive[0].of20);   // women live a little longer, in the tables
  });
  it('rising with prices: 100,000 ÷ 6,000 = 16.7, so after 17 years, at 82; no wearing down to show', () => {
    const f = quoteFactsOf({ cost: 100000, annual: 6000, rises: 'cpi', ageNow: 65 });
    expect(f.payback).toEqual({ years: 17, age: 82 });
    expect(f.worth).toBeNull();
  });
  it('a level £2,000 on £100,000 never pays back: 2,000 × 1.025 ÷ 0.025 = £82,000 at most, in today’s money', () => {
    const f = quoteFactsOf({ cost: 100000, annual: 2000, rises: 'level', ageNow: 65 });
    expect(f.payback).toBeNull();
    expect(f.never).toBe(true);
  });
  it('the boxes: a figure in range, what it pays less than what it costs', () => {
    expect(quoteCheck({ cost: '£100,000', annual: '6,000', rises: 'cpi' })).toMatchObject({ ok: true, values: { cost: 100000, annual: 6000, rises: 'cpi' } });
    expect(quoteCheck({ cost: '', annual: '6000' }).errors).toEqual({ cost: 'required' });
    expect(quoteCheck({ cost: '5000', annual: '6000' }).errors).toEqual({ annual: 'moreThanCost' });
    expect(quoteCheck({ cost: '100000', annual: '6000', rises: 'fixed3' }).values.rises).toBe('level');   // no fixed-percentage rise
  });
});

describe('sense: more for the same cost never looks worse; level wears down', () => {
  it('£100,000 paying £6,000 or £7,000, on a plan drawing', () => {
    const plan = planOf('02-pnv-draft');
    const a = runBought(plan, { today: DAY, trial: { kind: 'quote', cost: 100000, annual: 6000, rises: 'level' } }).figures;
    const b = runBought(plan, { today: DAY, trial: { kind: 'quote', cost: 100000, annual: 7000, rises: 'level' } }).figures;
    expect(b.chancePct).toBeGreaterThanOrEqual(a.chancePct);
    for (const k of ['bad', 'mid', 'good']) expect(b[k], k).toBeGreaterThanOrEqual(a[k]);
    b.floor.forEach((x, i) => expect(x.net).toBeGreaterThanOrEqual(a.floor[i].net));
  }, 60000);
  it('level against rising with prices from the same £6,000: the same now, less after 20 years', () => {
    const plan = planOf('02-pnv-draft');
    const lv = runBought(plan, { today: DAY, trial: { kind: 'quote', cost: 100000, annual: 6000, rises: 'level' } });
    const up = runBought(plan, { today: DAY, trial: { kind: 'quote', cost: 100000, annual: 6000, rises: 'cpi' } });
    const at = (res, k) => res.figures.floor.find((x) => x.k === k).net;
    expect(at(lv, 0)).toBe(at(up, 0));
    expect(at(lv, 20)).toBeLessThan(at(up, 20));
  }, 60000);
});

/** The worker, run here: the same functions it calls (engineWorker.js 'bought'). */
const worker = (calls) => async (type, payload) => {
  calls.push(type + (payload.basis ? ':basis' : payload.trial ? ':trial' : ':asIs'));
  if (type !== 'bought') return null;
  return JSON.parse(JSON.stringify(payload.basis ? boughtBasis(payload.plan, { today: payload.today }) : runBought(payload.plan, { today: payload.today, trial: payload.trial || null })));
};

describe('the page', () => {
  let win, doc;
  beforeEach(() => {
    const dom = new JSDOM('<!doctype html><body><div id="toolsPage"></div></body>', { url: 'https://example.test/' });
    win = dom.window; doc = win.document;
  });
  const fill = (root, values) => { for (const [k, v] of Object.entries(values)) root.querySelector('[data-quote-form] [name="' + k + '"]').value = v; };

  for (const [name, key] of [['an open plan drawing', '02-pnv-draft'], ['a locked plan in buckets', '04-buckets-running']]) {
    it(name + ': the sums, then the two sides; the stored plan byte for byte; a second press runs nothing again', async () => {
      const plan = planOf(key);
      const before = JSON.stringify(plan);
      const calls = [];
      installTools(win, doc, { runInWorker: worker(calls), readPlan: async () => ({ plan, plans: [plan], today: DAY }), today: () => DAY });
      await win.loadToolsUI();
      const root = doc.querySelector('#toolsPage [data-tools-root]');
      expect(root.querySelector('[data-testid="tools-tax-free"]').textContent).toMatch(/every pound it draws from your pension as taxable/);
      fill(root, { cost: '100000', annual: '6000', rises: 'level' });
      await win.workToolQuote(root.querySelector('[data-testid="tools-quote-work"]'));
      expect(root.querySelector('[data-testid="tools-quote-facts"]').textContent).toContain('£6,000 a year for each £100,000 it costs');
      const table = root.querySelector('[data-testid="tools-sides"]');
      expect(table).not.toBeNull();
      expect(table.querySelectorAll('thead th')[1].textContent).toBe('Your plan as it is');
      expect(root.querySelector('[data-testid="tools-sides-words"]').textContent).toMatch(/^With this bought, /);
      // what the first row counts once something is bought, said under the sentence
      expect(root.querySelector('[data-testid="tools-first-row"]').textContent).toMatch(/what was bought still pays in the years it covers/);
      expect(root.querySelector('[data-testid="tools-where-typed"]')).not.toBeNull();
      expect(calls).toEqual(['bought:basis', 'bought:asIs', 'bought:trial']);
      await win.workToolQuote(root.querySelector('[data-testid="tools-quote-work"]'));
      expect(calls.length).toBe(3);   // kept while the page is open
      expect(JSON.stringify(plan)).toBe(before);
    }, 60000);
  }

  it('a saver and a ladder way: the sums, and one sentence why the plan is not tested', async () => {
    for (const [key, words] of [['05-saver-committed', /still saving/], ['03-gilt-ladder-locked', /already buys a ladder or a floor/]]) {
      const plan = planOf(key);
      const calls = [];
      installTools(win, doc, { runInWorker: worker(calls), readPlan: async () => ({ plan, plans: [plan], today: DAY }), today: () => DAY });
      await win.loadToolsUI();
      const root = doc.querySelector('#toolsPage [data-tools-root]');
      expect(root.querySelector('[data-testid="tools-why-not"]').textContent).toMatch(words);
      fill(root, { cost: '80000', annual: '5000', rises: 'cpi' });
      await win.workToolQuote(root.querySelector('[data-testid="tools-quote-work"]'));
      expect(root.querySelector('[data-testid="tools-quote-facts"]')).not.toBeNull();
      expect(calls).toEqual(['bought:basis']);
    }
  });

  it('the front page’s dialog, with no plan: an age box, both sexes, no run; a box out of range is said', async () => {
    const calls = [];
    installTools(win, doc, { runInWorker: worker(calls), readPlan: async () => null, today: () => DAY });
    win.openToolsDialog();
    const root = doc.querySelector('#' + TOOLS_DIALOG_ID + ' [data-tools-root]');
    fill(root, { cost: '100000', annual: '', rises: 'level', age: '66' });
    await win.workToolQuote(root.querySelector('[data-testid="tools-quote-work"]'));
    expect(root.querySelector('[data-tools-status="quote"]').textContent).toBe('What it pays a year needs a figure.');
    fill(root, { annual: '5500' });
    await win.workToolQuote(root.querySelector('[data-testid="tools-quote-work"]'));
    expect(root.querySelector('[data-testid="tools-quote-facts"]').textContent).toMatch(/Of 20 men aged 66 today, about \d+ live to \d+; of 20 women, about \d+/);
    expect(calls).toEqual([]);
    for (const a of root.querySelectorAll('a[href^="http"]')) {
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener');
      expect(new URL(a.href).hostname).toMatch(/(^|\.)moneyhelper\.org\.uk$|(^|\.)gov\.uk$/);
    }
    expect(root.querySelector('a[href="' + MONEYHELPER_COMPARE_URL + '"]')).not.toBeNull();
  });

  it('every control the page draws speaks the grammar, with a handler the page installs', async () => {
    const plan = planOf('02-pnv-draft');
    installTools(win, doc, { runInWorker: worker([]), readPlan: async () => ({ plan, plans: [plan], today: DAY }), today: () => DAY });
    await win.loadToolsUI();
    win.openToolsDialog();
    for (const n of handlersOf(doc.body.innerHTML)) expect(typeof win[n], n).toBe('function');
  });
});

describe('the sentence that reads the two sides', () => {
  it('a count the same on both sides says so after its noun, and a different one reads both', () => {
    const side = (lastN, cutN, bad) => ({ kind: 'ran-out', toAge: 95, futures: 1000, lastN, chancePct: lastN / 10, bad, mid: 200000, good: 900000, cut: { n: cutN, of: 1000, perYear: 500 }, floor: [{ k: 0, age: 66, net: 12000 }] });
    const same = sidesSentence(side(950, 400, 50000), { figures: side(950, 400, 40000), floorAsIs: [{ k: 0, net: 12000 }] });
    expect(same).toContain('the money lasts to 95 in 950 of 1,000 futures on both sides;');
    expect(same).toContain('income was cut in 400 futures on both sides');
    expect(same).toContain('a poor future leaves £40,000 rather than £50,000');
    const apart = sidesSentence(side(950, 400, 50000), { figures: side(960, 380, 50000), floorAsIs: [{ k: 0, net: 12000 }] });
    expect(apart).toContain('in 960 rather than 950 of 1,000 futures;');
    expect(apart).toContain('income was cut in 380 rather than 400 futures');
    expect(apart).toContain('a poor future leaves £50,000 on both sides');
  });
});

describe('what the page says beside the two sides', () => {
  it('the tax-free part: every pound taxed; a quarter with the cost; none where the pension left can still take the whole limit', () => {
    expect(taxFreeSentence('drawdown')).toBe(BOUGHT_WORDS.taxFreeDrawdown);
    expect(taxFreeSentence('drawdown', { cost: 60000, taxFree: 0 })).toBe(BOUGHT_WORDS.taxFreeDrawdown);
    expect(taxFreeSentence('ufpls')).toBe(BOUGHT_WORDS.taxFreeUfpls);                                    // before a press
    expect(taxFreeSentence('ufpls', { cost: 60000, taxFree: 20000 })).toBe(BOUGHT_WORDS.taxFreeUfpls);
    expect(taxFreeSentence('ufpls', { cost: 300000, taxFree: 0 })).toBe(BOUGHT_WORDS.taxFreeUfplsNone);  // no "a third more" when none leaves
    expect(BOUGHT_WORDS.taxFreeUfplsNone).toMatch(/only the cost leaves your pension/);
  });
  it('true of every annuity: one on a single life stops at death, and the test counts a life to the plan’s last year', () => {
    const html = quoteFactListHtml();
    expect(html).toMatch(/stops when you die/);
    expect(html).toMatch(/counts every future to its last year/);
  });
});

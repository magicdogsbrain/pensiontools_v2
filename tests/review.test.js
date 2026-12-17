/**
 * The Review (src/services/Review.js, src/ui/reviewView.js, src/ui/reviewUi.js, 7.14.0): its test from today's figures is the
 * "From here" test in "the plan's own steps" (so on the plan's own starting figures it IS the plan's test, every strategy);
 * the In short sentences from a made-up review; the search for the most at each level; the words never instruct. Every
 * person and figure is made up (Jo, 63; Pat, a saver).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { planFromSettings, stressTestStrategy } from '../src/strategies/stressTest.js';
import { createSimulationConfigFromSettings, getStressSettings } from '../src/storage/StressRepository.js';
import { STRATEGY_IDS } from '../src/strategies/registry.js';
import { fromHereSettingsOf, fromHereOf } from '../src/services/FromHere.js';
import { reviewRunsOf } from '../src/ui/reviewUi.js';
import { inShortOf, levelSearch, reviewBaseOf, monthAt, LEVELS, saverSentenceOf, testWordsOf, roundMoney } from '../src/services/Review.js';
import { sectionsOf, reviewHtml, ladderRowWords, levelWords } from '../src/ui/reviewView.js';
import { contextFor } from '../src/reading/context.js';
import { lastsInputOf } from '../src/reading/gather.js';
import { tryStartOf } from '../src/reading/tryStart.js';
import { monthlyNet } from '../src/answers/plan/spend.js';

const JO = { ...getStressSettings(), equityMin: 310000, bondMin: 90000, cashTarget: 20000, isaBalance: 15000, baseSalary: 31000, duration: 32, shapeAgeNow: 63, currentAge: 63, statePension: 11973, statePensionYear: 4, configured: true };
const NOW = new Date('2026-10-01T12:00:00Z');
const build = (s) => { const cfg = createSimulationConfigFromSettings({}, s); const p = planFromSettings(s, cfg, { now: NOW }); p.mcRuns = 60; p.stride = 24; return p; };
const figures = (r) => JSON.stringify({ ruin: r.ruin, coverage: r.coverage, terminal: r.terminal, failYear: r.futuresMc && r.futuresMc.failYear, survived: r.survivedMc, cuts: r.cuts });

describe('the Review\'s test, on the plan\'s own starting figures, is the plan\'s own test', () => {
  for (const id of Object.values(STRATEGY_IDS)) {
    it(id, () => {
      const s = { ...JO, strategyId: id };
      const p = build(s);
      const own = stressTestStrategy(id, p);
      const start = { pot: s.equityMin + s.bondMin + s.cashTarget + (s.diversifierStart || 0), isa: s.isaBalance };
      const { box, settings } = reviewRunsOf(s, start, build);
      expect(box.mode).toBe('steps');
      const q = build(settings);
      expect(q.durationYears).toBe(p.durationYears);
      expect(figures(stressTestStrategy(id, q))).toBe(figures(own));
    });
  }
});

describe('the Review runs what "From here" runs in "the plan\'s own steps"', () => {
  it('the same box (the plan\'s years left, today\'s pots) and the same settings, so the linked tab shows the same chance', () => {
    const s = { ...JO, strategyId: 'pots-and-valves' };
    const p = build(s);
    const start = { pot: 405000, isa: 14000 };
    const { box, settings } = reviewRunsOf(s, start, build);
    // what fromHereUi.runFromHereUI builds from its boxes after resetFromHereUI with the mode set to steps
    const fh = fromHereSettingsOf(s, { way: s.strategyId, pot: 405000, isa: 14000, years: Math.max(1, Math.min(45, Math.round(p.durationYears))), lived: p.yearOffset || 0, mode: 'steps', today: false });
    expect(JSON.stringify(settings)).toBe(JSON.stringify(fh));
    const a = fromHereOf(stressTestStrategy('pots-and-valves', build(settings)), build(settings));
    const b = fromHereOf(stressTestStrategy('pots-and-valves', build(fh)), build(fh));
    expect(a.chance).toBe(b.chance);
    expect(box.years).toBe(p.durationYears);
  });
});

describe('a locked plan read from its last record is seen from today (the Review and From here alike)', () => {
  it('fixture 13: year 0 is 2024/25 at 61 over 29 years; on 12 December 2026, 2 years behind, 27 left, from 63', async () => {
    const { enginePlanOf } = await import('../src/reading/gather.js');
    const { fromHereStartOf } = await import('../src/services/FromHere.js');
    const plan = JSON.parse(readFileSync('tests/fixtures/plans/13-stopped-drawing-since.json', 'utf8'));
    const now = new Date('2026-12-12T10:00:00Z');
    const s = lastsInputOf(plan, contextFor(plan, { now })).settings;
    const start = tryStartOf(plan, { today: '2026-12-12' });
    expect(start.rec).toBeTruthy();
    const planOf = (x) => enginePlanOf({ settings: x, now: now.toISOString() });
    // by hand: 2026/27 − 2024/25 = 2 years behind; 29 − 2 = 27 left; 61 + 2 = 63
    expect([s.firstTaxYear, s.shapeAgeNow, s.duration]).toEqual([2024, 61, 29]);
    expect(fromHereStartOf(s, start, planOf)).toEqual({ today: true, lived: 2, yearsLeft: 27, startAge: 63 });
    const { box, settings } = reviewRunsOf(s, start, planOf);
    expect(box.years).toBe(27);
    const q = planOf(settings);
    expect([q.startAge, q.durationYears, q.yearOffset]).toEqual([63, 27, 2]);
  });
  it('a plan with nothing recorded is read as its own test reads it', async () => {
    const { enginePlanOf } = await import('../src/reading/gather.js');
    const { fromHereStartOf } = await import('../src/services/FromHere.js');
    const plan = JSON.parse(readFileSync('tests/fixtures/plans/02-pnv-draft.json', 'utf8'));
    const now = new Date('2026-12-12T10:00:00Z');
    const s = lastsInputOf(plan, contextFor(plan, { now })).settings;
    const p = enginePlanOf({ settings: s, now: now.toISOString() });
    const at = fromHereStartOf(s, tryStartOf(plan, { today: '2026-12-12' }), (x) => enginePlanOf({ settings: x, now: now.toISOString() }));
    expect(at).toEqual({ today: false, lived: p.yearOffset || 0, yearsLeft: p.durationYears, startAge: p.startAge });
  });
});

describe('In short, from a made-up review', () => {
  const rv = {
    lasts: { futures: 1000, full: 870, endAge: 95, cut: false },
    pays: { started: true, fromAge: 63, monthAfterTax: 2150, record: null },
    changed: { record: { from: '2026-08', keys: ['pension', 'isa'], move: { moved: -3200 } } },
    comingUp: [{ kind: 'taxYear', short: 'A new tax year starts on 6 April 2027.' }, { kind: 'statePension', short: 'Your State Pension starts in March 2027.' }]
  };
  it('the four sentences, in order', () => {
    expect(inShortOf(rv).map((x) => x.text)).toEqual([
      'From today\'s figures your money lasts to 95 in 870 of 1,000 futures.',
      'This year the plan pays £2,150 a month after tax.',
      'Your pots are £3,200 lower than at your record for August 2026.',
      'Your State Pension starts in March 2027.'
    ]);
  });
  it('a plan that cuts: "pays in full"; a recorded month leads; a saver\'s first step', () => {
    expect(inShortOf({ ...rv, lasts: { ...rv.lasts, cut: true } })[0].text).toBe('From today\'s figures your plan pays in full to 95 in 870 of 1,000 futures.');
    expect(inShortOf({ ...rv, pays: { ...rv.pays, record: { net: 2090 } } })[1].text).toBe('This year the plan pays £2,090 a month after tax, as you last recorded it.');
    expect(inShortOf({ pays: { started: false, fromAge: 60, monthAfterTax: 2400 } })[0].text).toBe('From age 60 the plan pays £2,400 a month after tax, in today\'s money.');
  });
  it('nothing run and nothing recorded: only what is known', () => {
    expect(inShortOf({ pays: null, changed: {}, comingUp: [] })).toEqual([]);
  });
});

describe('the most at each level (a halving search)', () => {
  // a made-up curve: the chance falls 2 points for every 1% more income, 95% at the plan's own income
  const curve = (f) => Math.max(0, Math.min(100, 95 - (f - 1) * 200));
  const solve = (need) => {
    const pts = [{ f: 1, chance: curve(1) }];
    for (let k = 0; k < 20; k++) {
      const st = levelSearch(pts, need);
      if (st.done) return st;
      pts.push({ f: st.next, chance: curve(st.next) });
    }
    return null;
  };
  it('Careful (19 in 20 = 95%): the plan\'s own income', () => { const st = solve(19); expect(st.f).toBeGreaterThanOrEqual(0.98); expect(st.f).toBeLessThanOrEqual(1); });
  it('Balanced (18 in 20 = 90%): about 2.5% more, within the 2% step', () => { const st = solve(18); expect(st.f).toBeGreaterThan(1.005); expect(st.f).toBeLessThanOrEqual(1.025); expect(curve(st.f)).toBeGreaterThanOrEqual(90); });
  it('Bold (14 in 20 = 70%): about 12.5% more', () => { const st = solve(14); expect(st.f).toBeGreaterThan(1.1); expect(st.f).toBeLessThanOrEqual(1.125); });
  it('never reached, even at half: below; still reached at one and a half: above', () => {
    expect(levelSearch([{ f: 1, chance: 10 }, { f: 0.5, chance: 40 }], 19)).toEqual({ done: true, f: null, below: true });
    expect(levelSearch([{ f: 1, chance: 100 }, { f: 1.5, chance: 99 }], 19)).toEqual({ done: true, f: 1.5, above: true });
  });
  it('the levels are Careful, Balanced and Bold at 19, 18 and 14 in 20', () => { expect(LEVELS.map((l) => l.need)).toEqual([19, 18, 14]); });
});

describe('a month after tax at another amount is the plan\'s own sum', () => {
  it('£31,000 a year, 10% less: monthlyNet of £27,900 on the same bands', () => {
    const pays = { stored: 31000, bands: { pa: 12570, brl: 50270, hrl: 125140 } };
    expect(monthAt(pays, 0.9)).toBe(monthlyNet(27900, pays.bands));
    expect(ladderRowWords({ pc: -10 }, { pays: { ...pays, started: true } })).toContain('every year 10% less');
    expect(levelWords({ key: 'bold', name: 'Bold', need: 14, f: 1.1 }, { pays: { ...pays, started: true } })).toContain('110% of the plan\'s income');
  });
});

describe('the Review of the made-up plans reads, and never instructs', () => {
  const BANNED = /\byou should\b|\bwe recommend\b|\brecommend|\bconsider\b|run-up|\bfails?\b/i;
  const files = ['02-pnv-draft', '03-gilt-ladder-locked', '04-buckets-running', '05-saver-committed', '12-lumpy-db-gia', '13-stopped-drawing-since', '01-fresh-default'];
  for (const f of files) {
    it(f, () => {
      const plan = JSON.parse(readFileSync('tests/fixtures/plans/' + f + '.json', 'utf8'));
      const ctx = contextFor(plan, { today: '2026-12-12' });
      const s = lastsInputOf(plan, ctx).settings;
      const rv = reviewBaseOf(plan, ctx, { settings: s });
      const filled = {
        ...rv, lastsState: 'done', lastsFrom: 'the plan\'s own figures',
        lasts: { futures: 1000, full: 900, short: 100, chance: 90, endAge: 95, startAge: 63, years: 32, timing: { byYear: [], earliest: null, middle: null, ages: {} }, left: { low: 0, middle: 100000, high: 300000 }, history: null, yearsPaid: 31, coverage: 0.99, stillGoing: 900 },
        ladder: [-20, -10, 0, 10, 20].map((pc) => ({ pc, chance: 90 - pc })),
        levels: LEVELS.map((l) => ({ ...l, f: 1 })),
        hurts: [{ id: 'fall', title: 'A fall at the start', what: 'x', chance: 80, base: 90 }, { id: 'lower', title: 'Lower returns', what: 'x', na: 'lockedLadder' }],
        choices: [{ id: 'less', title: 'Spending 10% less', what: 'x', chance: 95, base: 90 }]
      };
      const html = reviewHtml(filled);
      const text = html.replace(/<[^>]+>/g, ' ');
      expect(text).not.toMatch(BANNED);
      expect(html).toContain('data-rv="basis"');
      // the starting figures it shows are the ones the test starts from
      const start = tryStartOf(plan, { today: '2026-12-12' });
      if (rv.figures && rv.figures.from !== 'none' && start && start.pot != null) expect(rv.figures.pots.find((x) => x.key === 'pension').value).toBe(Math.round(start.pot));
      // every section but the closed group of what it rests on starts with its sentence
      expect(sectionsOf(filled).filter((x) => x.id !== 'basis' && !/<p class="rv-lead"/.test(x.html)).map((x) => x.id)).toEqual([]);
      // an amount whose run gave no answer (a way that cannot be bought at it) says so in words: never "0%", and no change in points
      const cannot = reviewHtml({
        ...filled,
        ladder: filled.ladder.map((r) => (r.pc > 0 ? { ...r, chance: 0, cannot: 'cost' } : r)),
        choices: [...filled.choices, { id: 'more', title: 'Spending 10% more', what: 'x', chance: 0, base: 90, cannot: 'cost' }]
      });
      const rowText = (h, sel) => { const m = h.match(new RegExp('<tr ' + sel + '[^>]*>(.*?)</tr>')); return m ? m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') : ''; };
      // (a plan with no figures yet shows no amounts table: the rows are checked where the table is drawn)
      if (cannot.includes('data-rv-ladder')) {
        for (const pc of [10, 20]) { const t = rowText(cannot, 'data-rv-row="' + pc + '"'); expect(t).toContain('Cannot be bought on these figures'); expect(t).not.toMatch(/\b0%/); }
        expect(rowText(cannot, 'data-rv-row="-10"')).not.toContain('Cannot be bought');
      } else expect(f).toBe('01-fresh-default');
      const more = rowText(cannot, 'data-rv-choice="more"');
      expect(more).toContain('Cannot be bought on these figures'); expect(more).not.toMatch(/\b0%|points/); expect(more).toContain('—');
    });
  }
});

describe('a plan still saving (fix round): its own test leads, then the drawing years on their own, from the pots the run starts from', () => {
  it('the saver\'s sentence states its chance and its band, and tells', () => {
    expect(saverSentenceOf({ chance: 78, band: 'no', aim: 2210, age: 60 })).toBe('Saving as you are, the test of your saving and drawing years together gives £2,210 a month from 60 a 78.0% chance, counted by how long people live: not enough at your level.');
    expect(saverSentenceOf({ chance: 91.24, band: 'yes', aim: 1500, age: 66 })).toContain('a 91.2% chance, counted by how long people live: on course at your level.');
    expect(saverSentenceOf({ chance: 78, band: 'no', aim: '£2,210', age: '60' })).toBe(saverSentenceOf({ chance: 78, band: 'no', aim: 2210, age: 60 }));   // the verdict's own words
    expect(saverSentenceOf(null)).toBe(null);
  });
  it('In short: the saver\'s test first, then the drawing years on their own', () => {
    const rv = { phase: 'saving', saverTest: { chance: 78, band: 'no', aim: 2210, age: 60 }, lasts: { futures: 1000, full: 698, endAge: 95, startAge: 60, cut: false }, pays: { started: false, fromAge: 60, monthAfterTax: 2210 }, changed: {}, comingUp: [] };
    expect(inShortOf(rv).map((x) => x.text)).toEqual([
      'Saving as you are, the test of your saving and drawing years together gives £2,210 a month from 60 a 78.0% chance, counted by how long people live: not enough at your level.',
      'The drawing years on their own, from 60: your money lasts to 95 in 698 of 1,000 futures.',
      'From age 60 the plan pays £2,210 a month after tax, in today\'s money.'
    ]);
  });
  it('one place names the test: from today\'s figures when drawing, the drawing years on their own when saving', () => {
    expect(testWordsOf({ phase: 'drawing' }).test).toBe('the test from today\'s figures');
    expect(testWordsOf({ phase: 'saving' }).test).toBe('the test of the drawing years on their own');
  });
  // by hand: the run's plan starts from the pots the plan projects at the stop (settings.potAtRetirement, the worked middle
  // or the locked figure); the page states that figure to the nearest £1,000
  const cases = [
    ['05-saver-committed', 'locked: one figure', 603941 + 54126, 658000, false],
    // (F2) the stop is 2 years and some months away: the pot at the stop counts those months, not a third whole year
    ['19-back-to-work-saving', 'unlocked: worked out over the saving lives', 374711 + 23273, 398000, true]
  ];
  for (const [f, what, total, said, lives] of cases) {
    it(f + ' (' + what + '): the projected pots stated are the ones the run started from', async () => {
      const { enginePlanOf } = await import('../src/reading/gather.js');
      const plan = JSON.parse(readFileSync('tests/fixtures/plans/' + f + '.json', 'utf8'));
      const now = new Date('2026-12-12T12:00:00Z');
      const ctx = contextFor(plan, { now });
      const s = lastsInputOf(plan, ctx).settings;
      const planOf = (x) => enginePlanOf({ settings: x, now: now.toISOString() });
      const { settings: c } = reviewRunsOf(s, tryStartOf(plan, { today: '2026-12-12' }), planOf);
      const p = planOf(c);
      expect(Math.round(p.pot + p.isa)).toBe(Math.round(s.potAtRetirement.sipp + s.potAtRetirement.isa));
      expect(Math.round(p.pot + p.isa)).toBe(total);
      expect(!!p.stopLives).toBe(lives);
      expect(roundMoney(total)).toBe(said);
      const rv = { ...reviewBaseOf(plan, ctx, { settings: s }), lastsState: 'done', lastsStart: { total: Math.round(p.pot + p.isa), lives: !!p.stopLives },
        lasts: { futures: 1000, full: 700, short: 300, chance: 70, endAge: p.startAge + p.durationYears, startAge: p.startAge, years: p.durationYears, timing: { byYear: [], earliest: 5, middle: 20, ages: { earliest: p.startAge + 5, middle: p.startAge + 20 }, meanLasted: 20 }, left: null, history: null, yearsPaid: 30, coverage: 90, stillGoing: [] } };
      expect(rv.phase).toBe('saving');
      const html = sectionsOf(rv).find((x) => x.id === 'lasts').html;
      expect(html).toContain('data-rv-stop-pots="' + said + '"');
      expect(html).toContain('£' + said.toLocaleString('en-GB') + ' in today&#39;s money');
      expect(html).toContain(lives ? 'Each future carries your pots to ' + p.startAge + ' on its own markets' : 'The saving years here are one middle path, not 1,000 futures');
      // a saver's page never says "from today's figures": every section reads the one phrase
      expect(reviewHtml(rv).replace(/<[^>]+>/g, ' ')).not.toMatch(/from today(&#39;|')s figures/i);
    });
  }
});

describe('the fix round\'s words', () => {
  const base = { phase: 'drawing', today: '2026-12-12', name: 'Sam', strategyName: 'Pots & Valves', hasRecords: true, comingUp: [], changed: {} };
  it('what was taken: the same as the months set out, or more or less than them', () => {
    const at = (t) => sectionsOf({ ...base, figures: { from: 'record', month: '2026-11', pots: [{ key: 'pension', value: 300000, month: '2026-11' }], total: 300000 }, taken: { taxYear: '2026/27', recorded: 8, ...t } }).find((x) => x.id === 'where').html;
    // (7.32.0) the one label for the figure: income this tax year before tax (reading/takenThisYear.js)
    expect(at({ drawn: 18027, said: 18027 })).toContain('This tax year (2026/27) you have recorded 8 months. Income this tax year before tax: £18,027, the same as the months set out.');
    expect(at({ drawn: 18500, said: 18027 })).toContain('Income this tax year before tax: £18,500, £473 more than the £18,027 the months set out.');
    expect(at({ drawn: 18500, said: 18027, pots: 18000, other: 500 })).toContain('Income this tax year before tax: £18,500 (£18,000 from your pots and £500 of other income), £473 more than the £18,027 the months set out.');
    expect(at({ drawn: 17000, said: 18027 })).toContain('£1,027 less than the £18,027 the months set out.');
  });
  it('a range to the nearest £1,000 (£100 under £10,000)', () => {
    expect([roundMoney(560278), roundMoney(672354), roundMoney(8649), roundMoney(499)]).toEqual([560000, 672000, 8600, 500]);
    const html = sectionsOf({ ...base, figures: { from: 'record', month: '2026-11', pots: [{ key: 'pension', value: 600000, month: '2026-11' }], total: 600000 }, band: { verdict: 'band', where: 'within', p10: 560278, p50: 611402, p90: 672354 } }).find((x) => x.id === 'where').html;
    expect(html).toContain('(£560,000 to £672,000, middle £611,000)');
  });
  it('a saver\'s move: what markets, charges and anything not recorded added or took off', () => {
    const rv = { ...base, phase: 'saving', changed: { saver: { kind: 'records', from: '2026-10', to: '2026-11', fromPot: 162500, toPot: 165900, months: 1, paidAssumed: 800, rest: 2600 } } };
    expect(sectionsOf(rv).find((x) => x.id === 'changed').html).toContain('markets, charges and anything not recorded added £2,600.');
    rv.changed.saver = { ...rv.changed.saver, toPot: 158950, rest: -4350 };
    expect(sectionsOf(rv).find((x) => x.id === 'changed').html).toContain('markets, charges and anything not recorded took £4,350 off.');
  });
  it('a ladder held to pay: one sentence after the split', () => {
    const sp = { from: '2026-10', to: '2026-11', keys: ['pension'], move: { moved: -1300, from: 356000, to: 354700, taken: 1295, investments: -5 }, gaps: [], months: 1, prices: null };
    const html = sectionsOf({ ...base, strategyId: 'full-il-gilt', changed: { record: sp } }).find((x) => x.id === 'changed').html;
    expect(html).toContain('A ladder held to its end dates pays the same whatever its gilts are worth on a given day.');
    expect(sectionsOf({ ...base, strategyId: 'pots-and-valves', changed: { record: sp } }).find((x) => x.id === 'changed').html).not.toContain('end dates');
  });
  const lasts = { futures: 1000, full: 836, short: 164, chance: 83.6, endAge: 96, startAge: 62, years: 34, timing: { byYear: [1, 2], earliest: 19, middle: 30, ages: { earliest: 81, middle: 92 }, meanLasted: 28.6 }, left: { low: 0, middle: 144000, high: 1309000 }, history: null, yearsPaid: 33.2, coverage: 97, stillGoing: [100, 90] };
  it('"fallen short", "nothing is left", the strategy under the title, the plan\'s first year\'s prices', () => {
    const rv = { ...base, lasts, lastsState: 'done', outcomes: { wealth: null, layers: [] }, firstTaxYearLabel: '2025/26', pays: { started: true, fromAge: 62, monthAfterTax: 2210, yearBeforeTax: 30000, stored: 30000, bands: null } };
    const html = reviewHtml(rv);
    expect(html).toContain('half of them had fallen short by age 92.');
    expect(html).toContain('In a poor run (1 future in 10) nothing is left; a good run (1 in 10) leaves £1,309,000 or more.');
    expect(html).toContain('Sam · living on it · Pots &amp; Valves · 12 December 2026');
    expect(html).toContain('in the prices of the plan&#39;s first year (2025/26).');
  });
  it('one future: no bad future in the key, and the basis says so', () => {
    const one = { ...lasts, futures: 1, full: 1, short: 0, chance: 100, left: { low: 136000, middle: 136000, high: 136000 } };
    const rv = { ...base, lasts: one, lastsState: 'done', outcomes: { wealth: null, layers: [{ age: 70, sp: 11000, other: 0, contract: 15000, market: 0, need: 26000, p10: 25000 }, { age: 71, sp: 11000, other: 0, contract: 15000, market: 0, need: 26000, p10: 25000 }] } };
    const html = reviewHtml(rv);
    expect(html).not.toContain('1-in-10 bad future');
    expect(html).toContain('One future: this way of drawing pays fixed sums.');
    expect(html).not.toMatch(/1 simulated futures/);
  });
});

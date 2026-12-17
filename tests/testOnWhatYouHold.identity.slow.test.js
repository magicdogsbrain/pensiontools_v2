/**
 * 7.28.0: nothing new where nothing differs.
 *
 * Every made-up plan under tests/ (tests/helpers/heldCorpus.js: the plan corpus, the stored shapes, the walks' households),
 * on its own way and, for a plan not locked, on the full gilt ladder and the ladder with rotation; and the made-up people of
 * this release (tests/helpers/joHeld.js) where nothing differs: Jo's month with shares and other left empty, Jo's month with
 * shares inside the margin, Sam's statement with no shares. Each is opened in the Review as the page opens it
 * (src/ui/reviewUi.js installed on a made-up page, a fake engine worker running the real engine on fewer futures, the same on
 * both trees), and read: the whole page as text, and whether a test on what is held was asked of the worker.
 * tests/fixtures/testOnWhatYouHold-before.json holds a digest of each page as 7.27.0's code drew it (written by this file
 * with UPDATE_7280_BEFORE=1 on that release's tree, commit b670e7b3). Each page that moves is named in MOVED with why; every
 * other page is identical to 7.27.0's and posts no such job.
 * Every person and figure is made up.
 */
import { PUT_RIGHT } from './helpers/drawingYearsMoves.js';
import { reviewMoveOf } from './helpers/oneFigureMoves.js';
import { describe, it, expect } from 'vitest';
import { takenWordsBefore } from './helpers/takenWordsBefore.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { variants, CORPUS_NOW } from './helpers/heldCorpus.js';
import { joPlan, withMonth, samPlan, patPlan, reviewPage, JO_NOW } from './helpers/joHeld.js';
import { cannotRowsAsBefore } from './helpers/cannotRows.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { partYearOf, PART_YEAR } from './helpers/partYearMoves.js';

const FIXTURE = 'tests/fixtures/testOnWhatYouHold-before.json';
const sha = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);

/**
 * (7.32.0) A plan whose test today is on what is held (a gilt ladder way, drawing, with a dated reading of the pension by
 * kind): the Review's answer is that test, said so, and every run on the page carries `held`
 * (tests/heldIsTheAnswer.test.js, tests/heldIsTheAnswer.identity.test.js). Its page moves.
 */
const HELD_732 = 'the test today is on what is held (7.32.0): a gilt ladder way, drawing, with a reading of the pension by kind; the Review says so and runs every test on it';
const onHeld = (c) => { try { return !!testTodayOf(c.plan, contextFor(c.plan, { now: c.now }), { planOf: (s) => enginePlanOf({ settings: s, now: c.now.toISOString() }) }).held; } catch { return false; } };
/** (7.32.0) How short the futures that fall short are: a new sentence wherever they are counted, taken out here. */
const HOW_SHORT = '[data-rv-how-short], [data-fh-how-short], [data-test-today-how-short]';

function cases() {
  const out = variants().map((v) => ({ ...v, now: CORPUS_NOW }));
  const jo = joPlan();
  out.push({ name: 'Jo, shares and other left empty', plan: withMonth(jo, { total: 430000, cash: 60000 }), now: JO_NOW });
  out.push({ name: 'Jo, shares inside the margin', plan: withMonth(jo, { total: 430000, cash: 135000, shares: 10000 }), now: JO_NOW });
  out.push({ name: 'Jo, the full ladder, shares left empty', plan: withMonth(joPlan('full-il-gilt'), { total: 430000, cash: 60000 }), now: JO_NOW });
  out.push({ name: 'Sam, a statement with no shares', plan: samPlan({ shares: 0, bonds: 290000, cash: 70000, other: 0 }), now: JO_NOW });
  out.push({ name: 'Jo, shares recorded', plan: withMonth(jo, { total: 430000, cash: 20000, shares: 150000 }), now: JO_NOW });
  out.push({ name: 'Pat, shares recorded', plan: patPlan(), now: JO_NOW });
  return out;
}

/**
 * The page's text with the quiet links "Not right? You can put it right." taken out (src/ui/factReviewView.js, after 7.28.1):
 * (7.32.0) the link "Not right? You can say what you hold." to the card on Settings is taken out the same way (tests/heldSay.test.js).
 * on a plan with nothing put right they are the only new words, and tests/factsUnderLock.identity.test.js holds them to that.
 */
function unlinkedText(html) {
  const box = document.createElement('div');
  box.innerHTML = String(html || '').replace(/\s*<a [^>]*data-(?:fact|held)-link[^>]*>[^<]*<\/a>/g, '').replace(/<p class="rv-noprint rv-fact-link"[^>]*>\s*<\/p>/g, '');
  return box.textContent.replace(/\s+/g, ' ');
}

async function pageOf(c) {
  try {
    const P = await reviewPage(c.plan, { now: c.now, mcRuns: 20, stride: 120 });
    // 7.30.0's two quiet lines ("What you take from your pension", "Try a sale after a fall") are taken out: they are new
    // text on a gilt ladder plan, pinned by tests/whatYouTake.identity.slow.test.js; then the quiet links to the facts card
    // (unlinkedText); the rest of the page is held to 7.27.0 here
    const { JSDOM } = await import('jsdom');
    const d = new JSDOM('<div id="b">' + P.html + '</div>').window.document;
    d.querySelectorAll('[data-rv-take], [data-rv-try]').forEach((x) => x.remove());
    cannotRowsAsBefore(d, P.rv);   // (7.29.0) a row that cannot be bought says so in words: as 7.27.0 printed it, for the digest
    d.querySelectorAll(HOW_SHORT).forEach((x) => x.remove());
    // (7.32.0) the line of what was taken this tax year back in its earlier words (tests/helpers/takenWordsBefore.js): only its words moved
    return { text: takenWordsBefore(unlinkedText(d.getElementById('b').innerHTML)), heldJobs: P.jobs.filter((j) => j.held).length };
  } catch (e) { return { threw: String(e && e.message) }; }
}

const CASES = cases();

if (process.env.UPDATE_7280_BEFORE === '1') {
  it('writes what 7.27.0 draws', async () => {
    const out = {};
    for (const c of CASES) { const P = await pageOf(c); out[c.name] = { page: sha(P.threw ? P : P.text), heldJobs: P.heldJobs || 0 }; }
    writeFileSync(process.env.UPDATE_7280_OUT || FIXTURE, JSON.stringify(out, null, 1) + '\n');
  }, 1800000);
}

const BEFORE = process.env.UPDATE_7280_BEFORE === '1' ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));

/** The pages that move, and why. Every other page is 7.27.0's, and no test on what is held is asked for it. */
const RECORD = 'a gilt ladder plan, drawing, whose last record holds shares beyond the margin: the Review tests it on what is held too';
const STATEMENT = 'on a gilt ladder way, drawing, a statement of what is held, newer than any record, holds shares beyond the margin: the Review tests it on what is held too';
const CANNOT = '7.29.0: the gilt ladder cannot be bought on these figures, said in the one sentence every page says';
export const MOVED = Object.freeze({
  'corpus 12-lumpy-db-gia.json (full-il-gilt)': STATEMENT,
  'corpus 12-lumpy-db-gia.json (gilt-rotation)': STATEMENT,
  'corpus 18-moved-to-new-plan-next.json (full-il-gilt)': STATEMENT,
  'corpus 18-moved-to-new-plan-next.json (gilt-rotation)': STATEMENT,
  'stored saved-list.json (full-il-gilt)': STATEMENT,
  'stored saved-list.json (gilt-rotation)': STATEMENT,
  'stored successor.json (full-il-gilt)': STATEMENT,
  'stored successor.json (gilt-rotation)': STATEMENT,
  'corpus 13-stopped-drawing-since.json (own)': RECORD,
  'walk households-a.json locked 0 (own)': RECORD,
  'walk households-b.json ladder 1 (own)': RECORD,
  'Jo, shares recorded': RECORD,
  'Pat, shares recorded': 'the schedule bought up front with shares recorded: one sentence, that this way of drawing cannot be tested on what is held yet; no test is run',
  // (7.29.0) a way that cannot be bought from today's figures: the Review says it in the one sentence every page says
  // (src/ui/fromHereUi.js fromHereCannotWords) instead of the engine's bare reason; no test on what is held is run
  'walk households-a.json home 1 (full-il-gilt)': CANNOT,
  'walk households-a.json home 1 (gilt-rotation)': CANNOT
});
const RUNS = Object.keys(MOVED).filter((k) => !/^Pat/.test(k) && MOVED[k] !== CANNOT);

if (process.env.UPDATE_7280_BEFORE !== '1') describe('7.28.0: every page 7.27.0 drew, on every plan, except the moves named', () => {
  it('every case here was read on 7.27.0 too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
  for (const c of CASES) {
    const held = onHeld(c);
    const why = held ? HELD_732 : MOVED[c.name];
    const f1b = why || PUT_RIGHT[c.name] ? null : reviewMoveOf(c.name);   // (F1b) one figure for the step, and the words named
    // (F2) a saver whose months to the stop are not whole years: the Review's test starts from the pot at the stop counted to the month
    const py = !why && partYearOf(c.plan, c.now);
    it(c.name + (why ? ' (moves: ' + why + ')' : f1b ? ' (moves: ' + f1b + ')' : py ? ' (may move: ' + PART_YEAR + ')' : ''), async () => {
      const P = await pageOf(c);
      expect(P.threw, P.threw).toBeUndefined();
      const was = BEFORE[c.name];
      expect(was.heldJobs).toBe(0);
      if (why) expect(sha(P.text), 'moves').not.toBe(was.page);
      else if (PUT_RIGHT[c.name]) expect(sha(P.text), 'moves: ' + PUT_RIGHT[c.name]).not.toBe(was.page);
      else if (f1b) expect(sha(P.text), 'moves: ' + f1b).not.toBe(was.page);
      else if (!py) expect(sha(P.text)).toBe(was.page);
      if (held) expect(P.heldJobs).toBeGreaterThan(0);
      else expect(P.heldJobs).toBe(RUNS.includes(c.name) ? 1 : 0);
    }, 300000);
  }
});

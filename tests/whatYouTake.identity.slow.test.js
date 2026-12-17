/**
 * 7.30.0: nothing said, nothing new.
 *
 * Every made-up plan under tests/ (tests/helpers/heldCorpus.js: the plan corpus, the stored shapes, the walks' households),
 * on its own way and, for a plan not locked, on the full gilt ladder and the ladder with rotation; and the made-up people of
 * 7.28.0 (tests/helpers/joHeld.js). No `takingNow` on any of them, no try: each is opened in the Review as the page opens it
 * (src/ui/reviewUi.js on a made-up page, a fake engine worker running the real engine on fewer futures, the same on both
 * trees) and read as text, with the two quiet lines taken out — "What you take from your pension" and "Try a sale after a
 * fall", each a closed line that opens its form (elements [data-rv-take] and [data-rv-try]). The rest of every page is
 * identical to 7.28.0's, and no job beyond 7.28.0's is posted (none carries `pensionDraw`).
 * tests/fixtures/whatYouTake-before.json holds a digest of each page as 7.28.0's code drew it (written by this file with
 * UPDATE_7300_BEFORE=1 on that release's tree, commit a6dc5c19). The quiet lines are held apart: present only on a gilt
 * ladder way in its drawing years (when its run is back), never anywhere else.
 * Every person and figure is made up.
 */
import { PUT_RIGHT } from './helpers/drawingYearsMoves.js';
import { reviewMoveOf } from './helpers/oneFigureMoves.js';
import { describe, it, expect } from 'vitest';
import { takenWordsBefore } from './helpers/takenWordsBefore.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { variants, CORPUS_NOW } from './helpers/heldCorpus.js';
import { joPlan, withMonth, samPlan, patPlan, reviewPage, JO_NOW } from './helpers/joHeld.js';
import { cannotRowsAsBefore } from './helpers/cannotRows.js';
import { testTodayOf } from '../src/reading/testToday.js';
import { contextFor } from '../src/reading/context.js';
import { enginePlanOf } from '../src/reading/gather.js';
import { partYearOf, PART_YEAR } from './helpers/partYearMoves.js';

const FIXTURE = 'tests/fixtures/whatYouTake-before.json';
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
  out.push({ name: 'Jo, the full ladder, shares left empty', plan: withMonth(joPlan('full-il-gilt'), { total: 430000, cash: 60000 }), now: JO_NOW });
  out.push({ name: 'Sam, a statement with no shares', plan: samPlan({ shares: 0, bonds: 290000, cash: 70000, other: 0 }), now: JO_NOW });
  out.push({ name: 'Jo, shares recorded', plan: withMonth(jo, { total: 430000, cash: 20000, shares: 150000 }), now: JO_NOW });
  out.push({ name: 'Pat, shares recorded', plan: patPlan(), now: JO_NOW });
  return out;
}

/** The page's text without the two quiet lines, whether each was there, and the jobs that tested what is held or taken. */
async function pageOf(c) {
  try {
    const P = await reviewPage(c.plan, { now: c.now, mcRuns: 20, stride: 120 });
    const d = new JSDOM('<div id="b">' + P.html + '</div>').window.document;
    const take = d.querySelectorAll('[data-rv-take]').length, tryLine = d.querySelectorAll('[data-rv-try]').length;
    d.querySelectorAll('[data-rv-take], [data-rv-try]').forEach((x) => x.remove());
    d.querySelectorAll(HOW_SHORT).forEach((x) => x.remove());
    // the quiet links to the facts card on a locked plan ("Not right? You can put it right.", src/ui/factReviewView.js) came
    // (7.32.0) the link "Not right? You can say what you hold." to the card on Settings is taken out the same way (tests/heldSay.test.js).
    // with the same release and are pinned by tests/factsUnderLock.identity.test.js: taken out here, with the space before each
    d.querySelectorAll('a[data-fact-link], a[data-held-link]').forEach((a) => { const b = a.previousSibling; if (b && b.nodeType === 3) b.textContent = b.textContent.replace(/\s+$/, ''); a.remove(); });
    d.querySelectorAll('p.rv-fact-link').forEach((x) => { if (!x.textContent.trim()) x.remove(); });
    cannotRowsAsBefore(d, P.rv);   // (7.29.0) a row that cannot be bought says so in words: as 7.28.0 printed it, for the digest
    // (7.32.0) the line of what was taken this tax year back in its earlier words (tests/helpers/takenWordsBefore.js): only its words moved
    return { text: takenWordsBefore(d.getElementById('b').textContent.replace(/\s+/g, ' ')), heldJobs: P.jobs.filter((j) => j.held).length, drawJobs: P.jobs.filter((j) => j.pensionDraw).length, take, tryLine, rv: P.rv };
  } catch (e) { return { threw: String(e && e.message) }; }
}

const CASES = cases();

if (process.env.UPDATE_7300_BEFORE === '1') {
  it('writes what 7.28.0 draws', async () => {
    const out = {};
    for (const c of CASES) { const P = await pageOf(c); out[c.name] = { page: sha(P.threw ? P : P.text), heldJobs: P.heldJobs || 0 }; }
    writeFileSync(process.env.UPDATE_7300_OUT || FIXTURE, JSON.stringify(out, null, 1) + '\n');
  }, 3600000);
}

const BEFORE = process.env.UPDATE_7300_BEFORE === '1' ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const LADDER = ['full-il-gilt', 'gilt-rotation'];
// (7.29.0) a way that cannot be bought from today's figures: the Review says it in the one sentence every page says
// (src/ui/fromHereUi.js fromHereCannotWords) where 7.28.0 gave the engine's bare reason; the rest is held as before
const CANNOT = ['walk households-a.json home 1 (full-il-gilt)', 'walk households-a.json home 1 (gilt-rotation)'];

if (process.env.UPDATE_7300_BEFORE !== '1') describe('7.30.0: every page 7.28.0 drew, on every plan, but for the two quiet lines', () => {
  it('every case here was read on 7.28.0 too', () => { expect(Object.keys(BEFORE).sort()).toEqual(CASES.map((c) => c.name).sort()); });
  for (const c of CASES) {
    const held = onHeld(c);
    const f1b = held || CANNOT.includes(c.name) || PUT_RIGHT[c.name] ? null : reviewMoveOf(c.name);   // (F1b) one figure for the step, and the words named
    // (F2) a saver whose months to the stop are not whole years: the Review's test starts from the pot at the stop counted to the month
    const py = !held && partYearOf(c.plan, c.now);
    it(c.name + (held ? ' (moves: ' + HELD_732 + ')' : f1b ? ' (moves: ' + f1b + ')' : py ? ' (may move: ' + PART_YEAR + ')' : ''), async () => {
      const P = await pageOf(c);
      expect(P.threw, P.threw).toBeUndefined();
      const was = BEFORE[c.name];
      if (held) { expect(sha(P.text), 'moves').not.toBe(was.page); expect(P.heldJobs).toBeGreaterThan(0); }
      else {
        if (CANNOT.includes(c.name)) { expect(P.text).toContain('So it cannot be bought, and there is no chance to show.'); expect(P.rv.lastsState).toBe('failed'); }
        else if (PUT_RIGHT[c.name]) expect(sha(P.text), 'moves: ' + PUT_RIGHT[c.name]).not.toBe(was.page);
        else if (f1b) expect(sha(P.text), 'moves: ' + f1b).not.toBe(was.page);
        else if (!py) expect(sha(P.text)).toBe(was.page);
        expect(P.heldJobs).toBe(was.heldJobs);
      }
      expect(P.drawJobs).toBe(0);
      // the quiet lines: on a gilt ladder way in its drawing years only, once each at most; nothing is in force or tried
      const rv = P.rv || {};
      const ladderDrawing = LADDER.includes(rv.strategyId) && rv.phase === 'drawing' && rv.lastsState === 'done';
      expect(P.take).toBe(ladderDrawing && rv.take ? 1 : 0);
      if (!ladderDrawing) { expect(rv.take).toBeUndefined(); expect(rv.tryFall).toBeUndefined(); }
      expect(P.tryLine).toBeLessThanOrEqual(1);
      if (rv.take) expect(rv.take.kept).toBe(null);
    }, 300000);
  }
});

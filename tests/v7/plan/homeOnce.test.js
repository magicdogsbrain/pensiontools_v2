/**
 * Each fact once on a plan's home (7.10.0; research/v7/replan-nov-2026.md §6.4: the phase, the next review and at most one
 * thing due — nothing due is nothing in To do):
 *   - nothing due is only the nothing-due line: a plan living on its money and not locked yet says the review's line in To do,
 *     and that its months wait for the lock only on the Month by month tool;
 *   - the line under the headline says only what the headline, the move window's line and To do do not ("Locked {date}."
 *     beside it, or alone): never the phase again ("Inside the move window", "Retired. Plan not locked yet."), never the stop
 *     the window's line or "Did you stop work in …?" says, never a closed plan's month its to-do says;
 *   - a partner's line on the household step reads their plan's phase (LifeStage.stageOf), as their own pages do — a partner
 *     past their stop is never "inside the move window".
 * Fixtures are the committed plans (tests/v7/plan/_plans.js) and the named home states; all fictional.
 */
import { describe, it, expect } from 'vitest';
import { homeOf } from '../../../src/answers/plan/home.js';
import { planPage, stageLine } from '../../../src/answers/plan/read.js';
import { householdOf } from '../../../src/answers/plan/household.js';
import { planStage } from '../../../src/services/PlanReading.js';
import { phasesPatch } from '../../../src/services/Phases.js';
import { HOME } from '../../../src/v7/copy/home.js';
import { PLAN } from '../../../src/v7/copy/plan.js';
import { corpus, entriesAt, entryOf, withTasks, noon, DATES } from './_plans.js';

const C = corpus();
const fill = (text, slots) => String(text).replace(/\{(\w+)\}/g, (m, k) => (slots && slots[k] != null ? String(slots[k]) : m));
/** The words that say the phase or the stop again under a headline that says it already. */
const PHASE_AGAIN = /move window|Still saving|Retired\.|Living on the plan|Plan locked|not locked yet|Still working until/;
/** The dates the stage tests read, and one past 10's stop (January 2030), where it is asked whether work has stopped. */
const DAYS = [...DATES, '2030-10-02'];
/** The words of the line under the headline, as the home draws it. */
const headWords = (h) => [h.headLine ? fill(HOME.headLine[h.headLine.id] || PLAN.stageLines[h.headLine.id], h.headLine.slots) : '', h.lockedOn ? fill(PLAN.page.lockedOn, { date: h.lockedOn }) : ''].filter(Boolean).join(' ');

describe('nothing due is only the nothing-due line (7.10.0)', () => {
  it('a plan living on its money and not locked yet says the review\'s line in To do; its months waiting for the lock are said on the Month by month tool', () => {
    let seen = 0;
    for (const today of DAYS) {
      const entries = entriesAt(today);
      for (const e of entries) {
        const h = homeOf(entries, e.plan.id, { today });
        if (!h.found || h.stage.key !== 'drawing' || h.locked || h.todo.count) continue;
        seen++;
        expect(['review', 'reviewAny'], `${e.plan.id} ${today}`).toContain(h.quiet.id);
        expect(fill(HOME.quiet[h.quiet.id], h.quiet.slots)).toMatch(/^Nothing due\. /);
        const month = h.tools.find((t) => t.id === 'month');
        expect(month && month.result.text, `${e.plan.id} ${today}`).toBe('Months are recorded once the plan is locked');
      }
    }
    expect(seen).toBeGreaterThan(5);
    // no nothing-due line says anything about the lock
    for (const [id, words] of Object.entries(HOME.quiet)) expect(words, id).not.toMatch(/lock/i);
  });
});

describe('the line under the headline says only what nothing above it says (7.10.0)', () => {
  it('every committed plan, at every date: never the phase or the stop again; a ladder\'s first gilt and back to work in their own words', () => {
    const SAID_ABOVE = ['saving', 'approaching', 'committed-saving', 'draft-retired', 'running'];
    for (const today of DAYS) {
      const entries = entriesAt(today);
      for (const e of entries) {
        const h = homeOf(entries, e.plan.id, { today });
        if (!h.found) continue;
        const where = `${e.plan.id} ${today} (${h.line && h.line.id})`;
        expect(headWords(h), where).not.toMatch(PHASE_AGAIN);
        if (h.line && SAID_ABOVE.includes(h.line.id)) expect(h.headLine, where).toBe(null);
        if (h.line && h.line.id === 'running-ladder') expect(h.headLine, where).toEqual({ id: 'ladder', slots: h.line.slots });
        // a closed plan's month and the plan that carries it on are said by its to-do (or its nothing-due line), once
        if (h.todo.items.some((x) => x.id === 'closed.next')) expect(['backToWork', undefined], where).toContain(h.headLine ? h.headLine.id : undefined);
        // a plan locked says when, alone or after the line
        if (h.lockedOn) expect(headWords(h), where).toMatch(new RegExp(`Locked ${h.lockedOn}\\.$`));
      }
    }
    // by name: the ladder still before its first gilt, and the plan closed for going back to work
    const at = entriesAt('2026-10-02');
    expect(headWords(homeOf(at, C['20-locked-start-after-stop'].id, { today: '2026-10-02' }))).toBe('Your ladder’s first gilt pays from April 2029. Locked 1 July 2026.');
    expect(headWords(homeOf(at, C['19-back-to-work'].id, { today: '2026-10-02' }))).toBe('You went back to work. Locked 1 October 2023.');
    expect(headWords(homeOf(at, C['18-moved-to-new-plan'].id, { today: '2026-10-02' }))).toBe('Locked 20 August 2023.');
    expect(headWords(homeOf(at, C['05-saver-committed'].id, { today: '2026-10-02' }))).toBe('Locked 15 July 2026.');
    expect(headWords(homeOf(at, C['02-pnv-draft'].id, { today: '2026-10-02' }))).toBe('');
  });
  it('past the stop on a plan not locked: "Did you stop work in …?" says the stop; put off, the line says it instead', () => {
    const today = '2030-10-02';
    const e = entryOf(C['10-couple-b'], today);
    const h = homeOf([e], e.plan.id, { today });
    expect(h.stage.key).toBe('moving');
    expect(h.todo.items.map((x) => x.id)).toEqual(['plan.confirmStop']);
    expect(h.line).toEqual({ id: 'pastStop', slots: { month: 'January 2030' } });
    expect(h.headLine).toBe(null);
    expect(h.moveWindow).toBe(null);
    const key = h.todo.items[0].key;
    const off = entryOf(withTasks(C['10-couple-b'], [key], { until: '2030-11', at: today + 'T12:00:00.000Z' }), today);
    const h2 = homeOf([off], off.plan.id, { today });
    expect(h2.todo.items.map((x) => x.id)).not.toContain('plan.confirmStop');
    expect(headWords(h2)).toBe('Your plan has you stopping work in January 2030.');
  });
});

describe('a partner\'s line reads their plan\'s phase (7.10.0, LifeStage.stageOf)', () => {
  it('a partner past their stop, not locked: "their plan has them stopping work in …", never "inside the move window" — on the step and on "Your household"', () => {
    const today = '2030-10-02';
    const entries = entriesAt(today);
    const a = entries.find((e) => e.plan.id === C['09-couple-a'].id);
    const b = entries.find((e) => e.plan.id === C['10-couple-b'].id);
    // the placing alone still reads "inside the move window" past the stop: the phase is what the line follows
    expect(stageLine(planStage(b.plan, { now: noon(today) }), b.plan).id).toBe('approaching');
    expect(planPage(entries, b.plan.id, null, { today }).life).toMatchObject({ key: 'moving', confirmStop: true });
    const step = planPage(entries, a.plan.id, 'household', { today }).steps.find((s) => s.id === 'household');
    expect(step.theirLine).toEqual({ id: 'pastStop', slots: { month: 'January 2030' } });
    expect(step.lines.map((l) => l.theirLine)).toEqual([{ id: 'pastStop', slots: { month: 'January 2030' } }]);
    expect(householdOf(entries, a.plan.id, { today }).partner.line).toEqual({ id: 'pastStop', slots: { month: 'January 2030' } });
  });
  it('at every date, every partner\'s line is the line their own plan\'s pages say', () => {
    let seen = 0;
    for (const today of DAYS) {
      const entries = entriesAt(today);
      for (const e of entries) {
        const step = planPage(entries, e.plan.id, 'household', { today }).steps.find((s) => s.id === 'household');
        for (const l of (step && step.lines) || []) {
          const theirs = planPage(entries, l.theirId, null, { today });
          if (theirs.closing) continue;
          expect(l.theirLine, `${e.plan.id} → ${l.theirId} ${today}`).toEqual(theirs.line);
          expect(PLAN.theirLines[l.theirLine.id], l.theirLine.id).toBeTruthy();
          seen++;
        }
      }
    }
    expect(seen).toBeGreaterThan(4);
  });
});

describe('a saver\'s line names the phase, never the placing\'s own five years (7.10.0)', () => {
  it('every committed plan not locked, every window from one to five years, every date: "Still saving." outside the window, the window\'s words inside it', () => {
    const AT = '2026-10-01T12:00:00.000Z';
    const seen = { saving: 0, moving: 0 };
    for (const today of [...DAYS, '2028-10-02', '2029-06-02']) {
      for (const years of [1, 2, 3, 4, 5]) {
        const raws = Object.values(C).map((p) => ({ ...p, ...phasesPatch(p, 'window', years, { at: AT }) }));
        const entries = entriesAt(today, raws);
        for (const e of entries) {
          const pg = planPage(entries, e.plan.id, null, { today });
          if (!pg.found || !pg.life || !pg.line || pg.life.confirmStop) continue;
          const placing = planStage(e.plan, { now: noon(today) }).key;
          if (placing !== 'saving' && placing !== 'approaching') continue;
          const where = `${e.plan.id} ${today} window ${years} (placing ${placing}, phase ${pg.life.key})`;
          if (pg.life.key === 'saving') { seen.saving++; expect(pg.line.id, where).toBe('saving'); }
          if (pg.life.key === 'moving') { seen.moving++; expect(pg.line.id, where).toBe('approaching'); }
        }
      }
    }
    expect(seen.saving).toBeGreaterThan(5);
    expect(seen.moving).toBeGreaterThan(5);
  });
  it('a plan placed only by the Saving tab\'s ages, two years from its stop: the stop has no date, so it reads Saving and says "Still saving."', () => {
    const today = '2026-10-02';
    const raw = C['01-fresh-default'];
    const plan = { ...raw, accumulationTool: { ...(raw.accumulationTool || {}), settings: { ...((raw.accumulationTool || {}).settings || {}), currentAge: 63, retirementAge: 65 } } };
    const entries = entriesAt(today, [plan]);
    const pg = planPage(entries, plan.id, null, { today });
    expect(planStage(entries[0].plan, { now: noon(today) }).key).toBe('approaching');
    expect(pg.life.key).toBe('saving');
    expect(pg.line).toEqual({ id: 'saving', slots: {} });
  });
});

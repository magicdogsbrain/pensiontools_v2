/**
 * The box for what you take, after a person uses it, right on every way: one place decides (src/reading/planMonth.js wayOfPlan's
 * `counts` and `tries`, read from the constants the test itself reads, services/AsHeldInput.js), the box and the page carry them.
 *
 *   counts  the one test counts a sum kept as what is taken (AS_HELD_LADDER_WAYS: the two gilt ladders): "from now on" is offered
 *           only there; on every other way a typed sum is this period's record only, said in one line, and nothing is kept
 *   tries   the test can run on what is held with a sum in pounds (canRunAsHeld: the two ladders, Pots & Valves, Buckets in
 *           order): This period's row at a typed sum is asked for only there
 *
 * A sum already kept on a way whose test does not count it still fills the box and is what the period takes; the hint says the
 * tests count the plan's income, not this sum. Made-up Jo (tests/helpers/joTake.js). Every person and figure is made up.
 */
import { describe, it, expect } from 'vitest';
import { joTakePlan, JO_TAKE_NOW, JO_TAKE_TODAY, at } from './helpers/joTake.js';
import { monthInputsOf, decideMonth } from '../src/services/MonthDecision.js';
import { takeOfYear, takeLeadWords } from '../src/reading/takeFromPension.js';
import { wayOfPlan } from '../src/reading/planMonth.js';
import { AS_HELD_LADDER_WAYS, canRunAsHeld } from '../src/services/AsHeldInput.js';
import { takeBoxOf, drawOfBox, takeChoiceOf, keepOfChoice } from '../src/ui/takeBox.js';
import { installTakeBox } from '../src/ui/takeBoxUi.js';
import { takeSinceHtml } from '../src/ui/components/PlanDocumentView.js';

// every way, by name: [way, its name on screen, counts, tries]
const WAYS = [
  ['pots-and-valves', 'Pots & Valves', false, true],
  ['buckets-in-order', 'Buckets in order', false, true],
  ['ladder-and-ratchet', 'Ladder & Ratchet', false, false],
  ['bridge-and-engine', 'Gilts to State Pension, then shares', false, false],
  ['floor-and-flex', 'Floor & Flex', false, false],
  ['floor-the-schedule', 'Floor the schedule', false, false],
  ['floor-to-age', 'Floor to an age, then decide', false, false],
  ['full-il-gilt', 'Full index-linked gilt ladder', true, true],
  ['gilt-rotation', 'Gilt ladder + rotation', true, true]
];
/** index.html takeLeadFor's answer for a plan on Jo's day (src/ui/takeBoxUi.js). */
function leadOf(plan) {
  const t = takeOfYear({ plan, today: JO_TAKE_TODAY });
  return t ? { taxYear: t.taxYear, ...takeLeadWords(t), planYear: t.planYear || null, monthly: t.monthly, from: t.from, kept: t.kept || null, lastTaxYear: 2054, ...wayOfPlan(plan) } : null;
}
const once = (name, t) => 'This period only: the record says £' + t + '. The tests on ' + name + ' count your plan’s income, so a sum is not kept from here on.';

describe('1. wayOfPlan: counts and tries, read from the test’s own constants', () => {
  for (const [way, name, counts, tries] of WAYS) {
    it(name + ': counts ' + counts + ', tries ' + tries, () => {
      const plan = joTakePlan({ kept: false, way });
      expect(wayOfPlan(plan)).toMatchObject({ way, wayName: name, counts, tries });
      expect([AS_HELD_LADDER_WAYS.includes(way), canRunAsHeld(way)]).toEqual([counts, tries]);
    });
  }
});

describe('2. "From now on" only where the test counts a sum kept; elsewhere the one line and nothing kept', () => {
  for (const [way, name, counts] of WAYS) {
    it(name + ', nothing kept, £2,000 typed', () => at(JO_TAKE_NOW, () => {
      const box = takeBoxOf(leadOf(joTakePlan({ kept: false, way })));
      expect(box.counts).toBe(counts);
      expect(drawOfBox(box, '2000')).toBe(2000);   // the record's draw from the pension is the sum, on every way
      const c = takeChoiceOf(box, '2000');
      const keep = keepOfChoice(box, '2000', 'now');
      if (counts) {
        expect(c.now).toBe('From now on: £2,000 a month becomes what you take from your pension, until 5 April 2027; after that, the next tax year’s set-up. Every test from today counts it.');
        expect(keep).toEqual({ monthly: 2000, rises: 'prices', untilTaxYear: 2026 });
      } else {
        expect(c).toEqual({ once: once(name, '2,000') });
        expect(keep).toBeNull();
        expect(keepOfChoice(box, '2000', 'once')).toBeNull();
      }
    }));
  }
});

describe('4. a sum already kept on a way whose test does not count it', () => {
  for (const [way, name, counts] of WAYS) {
    it(name + ', £1,900 kept: the box filled with it, the period takes it' + (counts ? '' : ', the hint says the tests count the plan’s income'), () => at(JO_TAKE_NOW, () => {
      const plan = joTakePlan({ kept: true, way });
      const box = takeBoxOf(leadOf(plan));
      expect([box.value, box.from]).toEqual([1900, 'kept']);
      expect(box.hint.startsWith('Filled in with what you take, as you said it: £1,900 a month.' + (counts ? '' : ' The tests on ' + name + ' count your plan’s income, not this sum.'))).toBe(true);
      if (counts) expect(box.hint).not.toMatch(/not this sum/);
      const draw = drawOfBox(box, '1900');
      expect(draw).toBe(1900);
      const m = decideMonth(monthInputsOf(plan, { now: JO_TAKE_NOW }), '2026-12', { equity: 120000, bond: 380000, cash: 46000, isa: 9000, diversifier: 0, gia: 0 }, { byKind: true, draw });
      expect(Math.round(m.sippDraw)).toBe(1900);
      // another sum: on a way that does not count, the one line again and nothing kept
      if (!counts) { expect(takeChoiceOf(box, '1700')).toEqual({ once: once(name, '1,700') }); expect(keepOfChoice(box, '1700', 'now')).toBeNull(); }
    }));
  }
});

describe('4. the plan document’s line for a sum kept since it was written says what the tests count', () => {
  for (const [way, name, counts] of WAYS) {
    it(name, () => at(JO_TAKE_NOW, () => {
      const plan = joTakePlan({ kept: true, way });
      const t = takeOfYear({ plan, today: JO_TAKE_TODAY });
      const line = takeSinceHtml(plan.planDocument, t.kept, wayOfPlan(plan)).replace(/<[^>]*>/g, '').replace(/&amp;/g, '&');
      expect(line).toContain('you said you take £1,900 a month from your pension, the same in pounds, until 2029/30. The document is as written; ');
      expect(line.endsWith(counts ? 'every test from today counts what you take.' : 'the tests on ' + name + ' count your plan’s income, not this sum.')).toBe(true);
    }));
  }
});

/** A small stand-in for the page: the form's elements by id, the two radios, the month box. */
function pageOf() {
  const el = (extra = {}) => ({ hidden: true, value: '', textContent: '', innerHTML: '', style: {}, ...extra });
  const nowLabel = el({ hidden: false });
  // a radio group as a browser keeps it: ticking one unticks the other
  const radios = {};
  const radio = (value, on) => { let c = on; return { value, get checked() { return c; }, set checked(v) { c = !!v; if (v) for (const r of Object.values(radios)) if (r.value !== value) r.checked = false; } }; };
  radios.now = radio('now', false); radios.once = radio('once', true);
  const els = { entryTakeRow: el(), entryTake: el(), entryTakeHint: el(), entryTakeChoice: el(), entryTakeNowWords: el({ closest: () => nowLabel }), entryTakeOnceWords: el(), entryMonth: el({ value: '2026-12' }) };
  const doc = {
    getElementById: (id) => els[id] || null,
    querySelector: (q) => {
      if (/:checked/.test(q)) return radios.now.checked ? radios.now : radios.once.checked ? radios.once : null;
      const m = /value="(\w+)"/.exec(q); return m ? radios[m[1]] : null;
    }
  };
  return { els, doc, nowLabel, radios };
}

describe('2 and 3 on the page (src/ui/takeBoxUi.js): the "From now on" choice hidden, the row asked for only where the test tries', () => {
  for (const [way, name, counts, tries] of WAYS) {
    it(name + ': typed £2,000, "From now on" ' + (counts ? 'offered' : 'hidden and "once" ticked') + ', This period’s row ' + (tries ? 'asked for' : 'not asked for'), () => at(JO_TAKE_NOW, () => {
      const { els, doc, nowLabel, radios } = pageOf();
      const calls = [];
      const win = { thisPeriodTake: (said) => { calls.push(said); return Promise.resolve(); } };
      const ui = installTakeBox(win, doc, { getActiveScenarioAsync: async () => null, todayOf: () => JO_TAKE_NOW, dayKeyOf: () => JO_TAKE_TODAY });
      ui.fillTakeBox(leadOf(joTakePlan({ kept: false, way })));
      expect(els.entryTakeRow.hidden).toBe(false);
      radios.now.checked = true;   // a person had ticked "from now on" before typing on
      els.entryTake.value = '2000';
      win.takeTypedChanged();
      expect(els.entryTakeChoice.hidden).toBe(false);
      expect(nowLabel.hidden).toBe(!counts);
      expect(nowLabel.style.display).toBe(counts ? 'flex' : 'none');
      expect(els.entryTakeOnceWords.textContent).toBe(counts ? 'This period only: the record says £2,000; what you take stays as your plan and this tax year’s set-up say.' : once(name, '2,000'));
      if (!counts) expect([radios.now.checked, radios.once.checked]).toEqual([false, true]);
      expect(ui.takeDrawFor('2026-12')).toBe(2000);
      expect(calls.length).toBe(tries ? 1 : 0);
      if (tries) expect(calls[0]).toMatchObject({ monthly: 2000 });
    }));
  }
});

describe('the box drawn again while This period reads the plan keeps what the person typed', () => {
  it('Floor the schedule: filled, typed over, drawn again for the same period: the typed sum stays; another period: filled afresh', () => at(JO_TAKE_NOW, () => {
    const { els, doc } = pageOf();
    const win = {};
    const ui = installTakeBox(win, doc, { getActiveScenarioAsync: async () => null, todayOf: () => JO_TAKE_NOW, dayKeyOf: () => JO_TAKE_TODAY });
    const lead = leadOf(joTakePlan({ kept: false, way: 'floor-the-schedule' }));
    ui.fillTakeBox(lead);
    expect(els.entryTake.value).toBe('2389');
    els.entryTake.value = '2000'; win.takeTypedChanged();
    ui.fillTakeBox(lead);
    expect(els.entryTake.value).toBe('2000');
    expect(els.entryTakeChoice.hidden).toBe(false);
    els.entryMonth.value = '2027-01';
    ui.fillTakeBox(lead);
    expect(els.entryTake.value).toBe('2389');
    expect(els.entryTakeChoice.hidden).toBe(true);
  }));
  it('another plan opened with the same period in the form: the box is filled afresh, the sum typed on the first plan is not left in it', () => at(JO_TAKE_NOW, () => {
    const { els, doc } = pageOf();
    const win = {};
    const ui = installTakeBox(win, doc, { getActiveScenarioAsync: async () => null, todayOf: () => JO_TAKE_NOW, dayKeyOf: () => JO_TAKE_TODAY });
    const lead = leadOf(joTakePlan({ kept: false, way: 'floor-the-schedule' }));
    ui.fillTakeBox({ ...lead, planId: 'one' });
    els.entryTake.value = '2000'; win.takeTypedChanged();
    ui.fillTakeBox({ ...lead, planId: 'one' });
    expect(els.entryTake.value).toBe('2000');
    ui.fillTakeBox({ ...lead, planId: 'two' });
    expect(els.entryTake.value).toBe('2389');
    expect(els.entryTakeChoice.hidden).toBe(true);
    ui.fillTakeBox({ ...lead, planId: 'one' });
    expect(els.entryTake.value).toBe('2389');
  }));
});

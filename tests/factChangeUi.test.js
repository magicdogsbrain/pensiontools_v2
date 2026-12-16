/**
 * The card "Facts you can put right without unlocking" (src/ui/factChangeUi.js, its words src/ui/factChangeView.js) and the
 * Review's quiet links to it (src/ui/factReviewView.js): every control it draws is one the page's handler grammar can read
 * (inlineHandlers.js) and one the card installs; opening the card, opening a form and Cancel write nothing; Save writes the
 * one patch and says what was put right; the copies, the close, the download, an opened file and the upgrade treat the list
 * of facts put right exactly as they treat the way's. Made-up plans only (Jo, a locked gilt ladder with rotation; 02, a draft).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { handlersOf } from './helpers/handlers.js';
import { upgradeScenario } from '../src/firebase/scenarioMigration.js';
import { installFactChange } from '../src/ui/factChangeUi.js';
import { factCardHtml, draftOf, FACT_WORDS } from '../src/ui/factChangeView.js';
import { factLink, factWhereHtml } from '../src/ui/factReviewView.js';
import { factChangePatch, factLogOf, KIND_ORDER, FACT_LOG } from '../src/services/FactChange.js';
import { LOG_ROOT } from '../src/services/WayChange.js';
import { applyPatch } from '../src/answers/plan/about.js';
import { copyOf } from '../src/services/PlanCopy.js';
import { successorOf } from '../src/services/PlanClose.js';
import { planExportJson } from '../src/services/PlanExport.js';
import { lockedPlanWriteRefusal } from '../src/services/LockedPlanGuard.js';
import { getDefaultStressSettings } from '../src/storage/stressDefaults.js';

const NOW = new Date(2026, 11, 14, 12);
const raw = (name) => JSON.parse(readFileSync('tests/fixtures/plans/' + name + '.json', 'utf8'));
const load = (name) => upgradeScenario(raw(name), { now: NOW }).scenario;
const jo = load('facts-jo-final-salary');
const PAID = { dbAmount: 4080, dbStartYear: 0, dbStartAge: 63, dbIndexation: 'lpi5', dbInPayment: true };
const joAfter = applyPatch(jo, factChangePatch(jo, { kind: 'finalSalary', values: PAID, at: '2026-12-14T10:00:00.000Z' }).patch);

function page(plan) {
  document.body.innerHTML = '<div id="ssFactCard" style="display:none;"></div>';
  const win = {};
  let current = JSON.parse(JSON.stringify(plan));
  const deps = {
    getActiveScenarioAsStored: vi.fn(async () => JSON.parse(JSON.stringify(current))),
    saveActiveFactChange: vi.fn(async (patch) => { const keys = lockedPlanWriteRefusal(current, patch, getDefaultStressSettings()); if (keys) throw new Error('refused ' + keys); current = applyPatch(current, patch); }),
    repaint: vi.fn(async () => {}), todayOf: () => NOW, goToSettings: vi.fn(async () => {}), showToast: vi.fn()
  };
  installFactChange(win, document, deps);
  return { win, deps, card: () => document.getElementById('ssFactCard'), stored: () => current };
}

describe('every control the card and the Review\'s links draw is read by the page\'s grammar and installed', () => {
  it('the card, closed and with each form open; the links', () => {
    const { win } = page(jo);
    const html = [factCardHtml({ stress: jo.stressTool.settings, now: NOW, plan: jo }),
      ...KIND_ORDER.map((k) => factCardHtml({ stress: jo.stressTool.settings, now: NOW, plan: jo, open: k, draft: { ...draftOf(k, jo.stressTool.settings, { now: NOW }), rows: k === 'lumpSums' || k === 'otherIncome' ? [{ i: null, label: '', amount: '', annual: '', year: '0', startYear: '0', endYear: '', wrapper: 'cash', rises: 'lpi5' }] : undefined } })),
      factLink({ facts: { canPutRight: true } }, 'finalSalary'), factWhereHtml({ facts: { canPutRight: true, inPayment: { amount: 1 }, notice: { monthly: 1, from: 2027 } } })].join('');
    const names = handlersOf(html);
    expect([...names].sort()).toEqual(['factAgeTyped', 'factCancel', 'factPutRight', 'factRowAdd', 'factRowRemove', 'factSave', 'factSpKindPicked', 'factWhenPicked', 'openFactCard']);
    for (const n of names) expect(typeof win[n], n).toBe('function');
  });
  it('no link on a plan that cannot put a fact right (not locked, or closed)', () => {
    expect(factLink({ facts: { canPutRight: false } }, 'finalSalary')).toBe('');
    expect(factLink(null, 'finalSalary')).toBe('');
  });
});

describe('the card on Jo\'s locked plan', () => {
  it('opening the card, opening a form and Cancel write nothing', async () => {
    const { win, deps, card } = page(jo);
    await win.paintFactCard();
    expect(card().style.display).toBe('');
    expect(card().textContent).toContain(FACT_WORDS.title);
    expect(card().querySelector('[data-fact-line="finalSalary"]').textContent).toBe('£4,080 a year before tax, starting at 64 (2027/28), rising with prices up to 5%');
    for (const k of KIND_ORDER) { await win.factPutRight(k); expect(card().querySelector('[data-fact-form="' + k + '"]')).toBeTruthy(); win.factCancel(); }
    expect(card().querySelector('[data-fact-form]')).toBeNull();
    expect(deps.saveActiveFactChange).not.toHaveBeenCalled();
  });

  it('"It is already being paid", Save: one write of one kind and one entry, and the line that says what was put right', async () => {
    const { win, deps, card, stored } = page(jo);
    await win.paintFactCard();
    await win.factPutRight('finalSalary');
    card().querySelector('input[name="fcDbWhen"][value="paid"]').checked = true;
    win.factWhenPicked();
    expect(document.getElementById('fcDbAge').disabled).toBe(true);
    await win.factSave();
    expect(deps.saveActiveFactChange).toHaveBeenCalledTimes(1);
    const patch = deps.saveActiveFactChange.mock.calls[0][0];
    expect(Object.keys(patch).sort()).toEqual(['factLog', 'stressTool.settings']);
    expect(factLogOf(stored())).toHaveLength(1);
    expect(card().querySelector('[data-fact-saved]').textContent).toBe('Put right on 14 December 2026: Final-salary pension: was £4,080 a year before tax, starting at 64 (2027/28), rising with prices up to 5%; now £4,080 a year before tax, being paid, rising with prices up to 5%.');
    expect(card().querySelector('[data-fact-line="finalSalary"]').textContent).toBe('£4,080 a year before tax, being paid, rising with prices up to 5%');
    expect(deps.repaint).toHaveBeenCalledWith('lock');
  });

  it('Save with nothing changed says so and writes nothing; a problem in a box is said and nothing is written', async () => {
    const { win, deps, card } = page(jo);
    await win.paintFactCard();
    await win.factPutRight('lumpSums');
    await win.factSave();
    expect(card().querySelector('[data-fact-problem]').textContent).toBe(FACT_WORDS.nothing);
    await win.factPutRight('finalSalary');
    document.getElementById('fcDbAge').value = '';
    await win.factSave();
    expect(card().querySelector('[data-fact-problem]').textContent).toBe('Final-salary pension: Enter the age this pension starts.');
    expect(deps.saveActiveFactChange).not.toHaveBeenCalled();
  });

  it('a lump sum added and one taken off, in the form, before Save', async () => {
    const { win, card, stored } = page(jo);
    await win.paintFactCard();
    await win.factPutRight('lumpSums');
    win.factRowAdd();
    expect(card().querySelectorAll('[data-fact-lump]').length).toBe(2);
    document.getElementById('fcLumpAmount1').value = '12000';
    document.getElementById('fcLumpLabel1').value = 'Car sold';
    win.factRowRemove(0);
    expect(card().querySelectorAll('[data-fact-lump]').length).toBe(1);
    expect(document.getElementById('fcLumpLabel0').value).toBe('Car sold');
    await win.factSave();
    expect(stored().stressTool.settings.windfalls).toEqual([{ label: 'Car sold', amount: 12000, year: 0, wrapper: 'cash' }]);
  });

  it('hidden on a plan that is not locked, and on a closed one', async () => {
    const a = page(load('02-pnv-draft')); await a.win.paintFactCard(); expect(a.card().style.display).toBe('none');
    const b = page({ ...jo, closedAt: '2026-11-30', nextPlanId: 'x' }); await b.win.paintFactCard(); expect(b.card().style.display).toBe('none');
  });
});

describe('the list goes where the way\'s log goes', () => {
  const withBoth = { ...joAfter, [LOG_ROOT]: [{ at: '2026-12-01T09:00:00.000Z', was: {}, now: {} }] };
  it('a copy locked anew with the records keeps both; a draft copy and the plan that carries a closed one on keep neither', () => {
    const c = copyOf(withBoth, 'Copy', { carryHistory: true, now: NOW });
    expect(c.decisionTool.settings.locked).toBe(true);
    expect(c[FACT_LOG]).toEqual(withBoth[FACT_LOG]); expect(c[LOG_ROOT]).toEqual(withBoth[LOG_ROOT]);
    // a copy with no records at all (no months, no tax years) is a draft: neither list
    const bare = { ...withBoth, decisionTool: { ...withBoth.decisionTool, history: [], taxYears: {} } };
    const d = copyOf(bare, 'Draft', { carryHistory: false, now: NOW });
    expect(d.decisionTool.settings.locked).toBe(false);
    expect(d[FACT_LOG]).toBeUndefined(); expect(d[LOG_ROOT]).toBeUndefined();
    const s = successorOf(withBoth, { month: '2027-01', name: 'Next', now: NOW });
    expect(s[FACT_LOG]).toBeUndefined(); expect(s[LOG_ROOT]).toBeUndefined();
  });
  it('the download carries both; an opened file (the copy\'s rules, its records carried) keeps both; the upgrade keeps both byte for byte', () => {
    const file = JSON.parse(planExportJson(withBoth));
    expect(file[FACT_LOG]).toEqual(withBoth[FACT_LOG]); expect(file[LOG_ROOT]).toEqual(withBoth[LOG_ROOT]);
    const opened = copyOf(upgradeScenario(file, { now: NOW }).scenario, 'Opened', { carryHistory: true, now: NOW });
    expect(opened[FACT_LOG]).toEqual(withBoth[FACT_LOG]); expect(opened[LOG_ROOT]).toEqual(withBoth[LOG_ROOT]);
    const up = upgradeScenario({ ...raw('facts-jo-final-salary'), [FACT_LOG]: withBoth[FACT_LOG], [LOG_ROOT]: withBoth[LOG_ROOT] }, { now: NOW }).scenario;
    expect(JSON.stringify(up[FACT_LOG])).toBe(JSON.stringify(withBoth[FACT_LOG]));
    expect(JSON.stringify(up[LOG_ROOT])).toBe(JSON.stringify(withBoth[LOG_ROOT]));
  });
});

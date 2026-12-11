/**
 * 7.12.0, lead decision 11 (the second walk: the full view's first Settings screen opened on "Your 25% tax-free cash …
 * UFPLS … Money Purchase Annual Allowance" before a pot or an income was typed). Settings now opens on what everyone has
 * — age and income (the income strategy block), the pot, the State Pension and other income — and the rest sits under a
 * closed "More detail". 7.13.0: one block, "The figures the test needs", then closed groups each with a one-line
 * summary. Read from index.html's own markup.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { orderStressSettingsSections, refreshSettingsSummaries, openSettingsGroupOf, NEEDS, GROUPS, RISK_BY_LIST } from '../src/ui/settingsLayout.js';

let doc;
beforeAll(() => {
  const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8').replace(/<script\b[\s\S]*?<\/script>/g, '');
  doc = new DOMParser().parseFromString(html, 'text/html');
  orderStressSettingsSections(doc);
  orderStressSettingsSections(doc);   // safe to call again
});
const title = (sec) => (sec.querySelector(':scope > .section-title') || sec.querySelector('.section-title') || { textContent: '' }).textContent.trim();

describe('Stress tester → Settings, in the order a first visit needs', () => {
  it('opens on one block, "The figures the test needs": the income strategy block (timing, income and its steps), the pots and risk, the State Pension, other income', () => {
    const card = doc.getElementById('stress-stresssettings').querySelector('.card');
    const needs = doc.getElementById('ssNeeds');
    expect(needs.parentElement).toBe(card);
    expect(needs.querySelector('.section-title').textContent).toBe(NEEDS.title);
    const inNeeds = [...needs.children].filter((c) => c.classList.contains('settings-section'));
    expect(inNeeds.map(title).map((t) => t.split(' — ')[0].split(' (')[0])).toEqual(['Income strategy', 'Your allocation', 'State Pension', 'Other income']);
    // (7.13.0) the eight that matter: timing, pension pots, ISAs and savings, income with steps, State Pension amount and
    // start, other income, the age to plan to, the three risk presets
    for (const sel of ['#ssTimingBlock', '#tmAge', '#ssPot', '#ssIsaBalance', '#incomeStepsEditor', '#ssSpStartDate', '#ssSpWeeklyAmount', '#ssOther', '#ssEndAge', '#ssRisks']) {
      expect(needs.querySelector(sel), sel).not.toBeNull();
    }
  });

  it('everything else is in closed groups after it, each with a one-line summary of what it holds', () => {
    const card = doc.getElementById('stress-stresssettings').querySelector('.card');
    const groups = [...card.querySelectorAll(':scope > details.ss-group')];
    expect(groups.map((d) => d.id)).toEqual(GROUPS.map((g) => g.id));
    for (const d of groups) {
      expect(d.open, d.id).toBe(false);
      expect(d.querySelector('.ss-group-summary').textContent, d.id).toMatch(/^— \S/);
    }
    const holds = { ssGroupTaxFree: ['#ssAccessMethod', '[data-access="ufpls"]'], ssGroupInvest: ['#ssModeRisk', '#ssModeFunds', '#ssFundsMode', '#ssFundSearch', '#ssFundRows', '#ssDiversifiers', '#ssModelPortfolio', '#ssLongevityAge', '#ssLongevityPct', '#ssBedAndIsa', '#ssTaxableStart', '#ssEquityGlide', '#ssIsaGrowthCash', '#ssChargesPct'], ssGroupTax: ['#ssPA', '#ssBRL'], ssGroupCuts: ['#ssConsecutiveLimit', '#ssDisableProtection'], ssGroupReserve: ['#ssHodlEnabled', '#ssHodlValue'] };
    for (const [id, sels] of Object.entries(holds)) for (const sel of sels) expect(doc.getElementById(id).querySelector(sel), id + ' ' + sel).not.toBeNull();
    expect(doc.getElementById('ssGroupTax').querySelector('.ss-group-summary').textContent).toBe('— Personal allowance £12,570 · basic rate to £50,270 · higher rate to £125,140');
    expect(doc.getElementById('ssMoreDetail')).toBeNull();
    const outside = [...card.children].filter((c) => !c.classList.contains('ss-group')).map((c) => c.textContent).join(' ');
    expect(outside).not.toMatch(/bed-and-ISA/);
  });

  it('a group opens by itself for a warning in it, or a link into it; the summary follows what is typed', () => {
    const d = doc.getElementById('ssGroupReserve');
    expect(openSettingsGroupOf(doc, 'ssHodlValue')).toBe(true);
    expect(d.open).toBe(true);
    d.open = false;
    doc.getElementById('ssHodlEnabled').checked = true; doc.getElementById('ssHodlValue').value = '12000';
    refreshSettingsSummaries(doc);
    expect(d.querySelector('.ss-group-summary').textContent).toBe('— On: £12,000');
    const tf = doc.getElementById('ssGroupTaxFree');
    // an assumption is not an error (fix round): the group stays shut and its summary says what was assumed
    doc.getElementById('ssAccessMethod').value = 'ufpls';
    doc.getElementById('ssAccessAssumed').textContent = 'We assumed this; you can change it.';
    refreshSettingsSummaries(doc);
    expect(tf.open).toBe(false);
    expect(tf.querySelector('.ss-group-summary').textContent).toBe('— assumed: a quarter of each payment tax-free');
    expect(openSettingsGroupOf(doc, 'ssAccessMethod')).toBe(true);   // a link into it still opens it
    doc.getElementById('ssAccessAssumed').textContent = ''; doc.getElementById('ssAccessMethod').value = 'drawdown'; tf.open = false;
  });

  it('the first block keeps the risk levels, the plan-to age and the pots; a plan on a list of funds opens the group and says so', () => {
    const needs = doc.getElementById('ssNeeds');
    for (const sel of ['#ssRisks', '#ssEndAge', '#ssPot', '#ssIsaBalance', '#ssIsaPolicy']) expect(needs.querySelector(sel), sel).not.toBeNull();
    for (const sel of ['#ssModeFunds', '#ssFundsMode', '#ssDiversifiers', '#ssLongevityAge']) expect(needs.querySelector(sel), sel).toBeNull();
    const note = doc.getElementById('ssRiskByList');
    expect(needs.contains(note)).toBe(true);
    refreshSettingsSummaries(doc, { fill: true });
    expect(note.style.display).toBe('none');
    expect(doc.getElementById('ssGroupInvest').open).toBe(false);
    doc.getElementById('ssModeRisk').classList.remove('active'); doc.getElementById('ssModeFunds').classList.add('active');
    refreshSettingsSummaries(doc, { fill: true });
    expect(note.style.display).toBe('');
    expect(note.textContent).toBe(RISK_BY_LIST);
    expect(doc.getElementById('ssGroupInvest').open).toBe(true);
    expect(doc.getElementById('ssGroupInvest').querySelector('.ss-group-summary').textContent).toMatch(/^— allocation set by your list of funds · /);
    doc.getElementById('ssModeFunds').classList.remove('active'); doc.getElementById('ssModeRisk').classList.add('active'); doc.getElementById('ssGroupInvest').open = false;
    refreshSettingsSummaries(doc);
  });

  it('the Decision tool\'s own settings stay where they are', () => {
    const ss = doc.getElementById('stress-stresssettings');
    expect(ss.querySelector('[data-on-click="setAccessMethod(\'ds\',\'ufpls\')"]')).toBeNull();
    expect(ss.querySelector('#dsTaxableBlock, #dsPA, #dsBedAndIsa')).toBeNull();
    expect(ss.querySelector('[data-on-click="setAccessMethod(\'ss\',\'ufpls\')"]')).not.toBeNull();
  });

  it('every box keeps its id, once', () => {
    for (const id of ['ssPot', 'ssIsaBalance', 'ssSpStartDate', 'ssOther', 'ssBedAndIsa', 'ssAccessMethod', 'ssHodlValue']) expect(doc.querySelectorAll('#' + id).length, id).toBe(1);
  });
});

/**
 * "Kinds of investment" (7.23.0, src/ui/kindsView.js): the classes and every kind under each, in plain sentences; figures
 * only where the Assumptions page already reads them, in its words; no product, fund, index product or ticker; the two
 * plain statements (kinds of share move with world shares; two ways read the mix beyond shares); the places the mix is set.
 */
import { describe, it, expect } from 'vitest';
import { JSDOM } from 'jsdom';
import { kindsHtml, KIND_WORDS, KIND_CLASSES } from '../src/ui/kindsView.js';
import { SUB_ASSET_PROFILES, FUND_CATALOGUE } from '../src/services/SubAssetModel.js';
import { CLASSES, CLASS_WORDS } from '../src/services/MovingByClass.js';
import { assumptionsFacts } from '../src/services/AssumptionsFacts.js';
import { PNV_FAMILY } from '../src/services/NamedStarts.js';
import { STRATEGY_NAME } from '../src/services/MonthDecision.js';
import { installTools } from '../src/ui/toolsUi.js';
import { handlersOf } from './helpers/handlers.js';

const text = (html) => new JSDOM('<body>' + html + '</body>').window.document.body.textContent.replace(/\s+/g, ' ');

describe('the page', () => {
  it('every class in the mix editor’s words, every kind the planner knows under its class, each with a sentence', () => {
    expect(KIND_CLASSES.map((c) => c.name)).toEqual(CLASSES.map((c) => CLASS_WORDS[c]));
    const listed = KIND_CLASSES.flatMap((c) => c.kinds);
    expect(listed.sort()).toEqual(Object.keys(SUB_ASSET_PROFILES).sort());
    for (const k of listed) expect(KIND_WORDS[k] && KIND_WORDS[k][1].length > 20, k).toBe(true);
  });
  it('figures only from the Assumptions page’s reader: shares’ growth above prices and their worst year', () => {
    const f = assumptionsFacts();
    const t = text(kindsHtml());
    expect(t).toContain('shares grew ' + (f.shares.real * 100).toFixed(2) + '% a year above prices');
    expect(t).toContain('The worst year was ' + f.shares.worstYear + ' (' + (f.shares.worst * 100).toFixed(1) + '%)');
    expect(t).toContain('a real return of about −1% a year');
  });
  it('names no product, fund or ticker', () => {
    const t = text(kindsHtml({ links: { allocation: true, saving: true, moving: true } }));
    for (const fund of FUND_CATALOGUE) {
      if (fund.ticker && fund.ticker.length >= 3) expect(t.includes(' ' + fund.ticker + ' '), fund.ticker).toBe(false);
      if (fund.name) expect(t.includes(fund.name), fund.name).toBe(false);
    }
    expect(t).not.toMatch(/NS&I|S&P|FTSE|MSCI|ETF/);
  });
  it('says plainly how kinds of share move, and which two ways read the mix beyond shares', () => {
    const t = text(kindsHtml());
    expect(t).toContain('Every kind of share rests on a stated assumption about how it moves with world shares');
    expect(t).toContain('every kind of share moves with world shares, year for year');
    expect(t).toContain('Only two ways of drawing, ' + PNV_FAMILY.map((id) => STRATEGY_NAME[id]).join(' and ') + ', read the mix beyond shares');
  });
  it('links to where the mix is set, in the planner only; each link opens its place', () => {
    expect(kindsHtml()).not.toContain('toolsGo');
    const html = kindsHtml({ links: { allocation: true, saving: false, moving: true } });
    expect([...handlersOf(html)]).toEqual(['toolsGo']);
    expect(html).toContain("toolsGo(this, 'allocation')");
    expect(html).not.toContain("toolsGo(this, 'saving')");
    const dom = new JSDOM('<!doctype html><body><div id="toolsPage"></div></body>');
    const win = dom.window, went = [];
    win.switchToTab = (t) => went.push('tab:' + t);
    win.openToolSettingsTab = (t) => went.push('settings:' + t);
    installTools(win, win.document, { runInWorker: async () => null, readPlan: async () => null });
    win.toolsGo(null, 'allocation'); win.toolsGo(null, 'moving'); win.toolsGo(null, 'saving');
    expect(went).toEqual(['tab:stress', 'settings:stress', 'tab:transition', 'tab:accumulation']);
  });
});

/**
 * The order of Stress tester → Settings (moved out of index.html's inline script; 7.12.0, lead decision 11; 7.13.0: the
 * figures that matter first).
 *
 * The page opens on one block, "The figures the test needs": when the plan starts and your age (the Timing block), the
 * strategy and the income you want with its steps (the income strategy block), your pension pots and ISAs and savings, the
 * age to plan to and the three risk presets (the allocation), the State Pension's amount and start, and other income.
 * Everything else sits in closed groups after it, each with a one-line summary of what it holds now: how the tax-free part
 * is taken; investments in more detail (the risk-level / list-of-funds switch and the list, the diversifiers, the example
 * portfolio, the longevity suggestion, a taxable account and bed-and-ISA, the glide, how the ISA grows, charges); the tax
 * thresholds; cuts in a slump; the emergency reserve. A group opens by itself when something in it is wrong (a box the
 * browser says is wrong, an error written into it) or when a link or a press points into it (openSettingsGroupOf); an
 * assumption is said in the group's summary, not opened. A plan whose allocation is its list of funds opens "Investments
 * in more detail" when the form is drawn, and the first block says the risk level is set by the list.
 * Nothing is created or copied: the same boxes, with the same ids, are moved; the one Save (saveStressSettingsUI) reads them.
 *
 *   orderStressSettingsSections(doc)   arranges the sections once; safe to call again
 *   refreshSettingsSummaries(doc)      the groups' one-line summaries, from the boxes as they are now
 *   openSettingsGroupOf(doc, idOrEl)   opens the closed group holding a box (a link into it); true when one was opened
 *   NEEDS, GROUPS                      the words
 */
export const NEEDS = Object.freeze({
  title: 'The figures the test needs',
  hint: 'Start here: when your plan starts, the income you want and its steps, your pension pots, ISAs and savings, the age to plan to, how much risk, the State Pension and any other income. The groups below start as most people have them; you can open any you need.'
});

const sectionOf = (doc, id) => { const el = doc.getElementById(id); return el ? el.closest('.settings-section') : null; };
const groupOf = (doc, id) => { const el = doc.getElementById(id); return el ? (el.closest('.form-group') || el) : null; };
const val = (doc, id) => { const el = doc.getElementById(id); return el ? el.value : ''; };
const on = (doc, id) => { const el = doc.getElementById(id); return !!(el && el.checked); };
const gbp = (v) => '£' + Math.round(+v || 0).toLocaleString('en-GB');

/** How the tax-free part is taken, in the buttons' own plain words. */
const ACCESS_WORDS = Object.freeze({ drawdown: 'kept separate, or already taken', ufpls: 'part of your income' });
const ASSUMED_WORDS = Object.freeze({ drawdown: 'the tax-free part kept separate, or already taken', ufpls: 'a quarter of each payment tax-free' });
/** The plan's allocation is its list of funds (the "Test on a list of funds" switch pressed). */
export const fundsMode = (doc) => { const b = doc.getElementById('ssModeFunds'); return !!(b && b.classList.contains('active')); };
/** The parts of the allocation that only some people set (7.13.0 fix round): moved into "Investments in more detail". */
const allocExtras = (doc) => {
  const lon = doc.getElementById('ssLongevityAge');
  const mode = doc.getElementById('ssModeRisk');
  const div = doc.getElementById('ssDiversifiers');
  const port = doc.getElementById('ssModelPortfolio');
  return [mode && mode.closest('[data-pnv-only]'), doc.getElementById('ssFundsMode'), div && div.closest('.form-group'), port && port.closest('details'),
    lon && lon.closest('.row-flex'), doc.getElementById('ssLongevityNote')];
};

/** The closed groups, in order: what each holds (found by a box inside it) and its one-line summary. */
export const GROUPS = Object.freeze([
  { id: 'ssGroupTaxFree', title: 'How you take the tax-free part', parts: (doc) => [sectionOf(doc, 'ssAccessMethod')],
    summary: (doc) => {
      const v = val(doc, 'ssAccessMethod') || 'drawdown';
      // an assumption is said here, never opened as if it were an error (7.13.0 fix round)
      const assumed = ((doc.getElementById('ssAccessAssumed') || {}).textContent || '').trim() !== '';
      return (assumed ? 'assumed: ' + (ASSUMED_WORDS[v] || ASSUMED_WORDS.drawdown) : (ACCESS_WORDS[v] || ACCESS_WORDS.drawdown)) + (on(doc, 'ssBandFillRecycle') ? ' · basic-rate band filled into the ISA' : '');
    } },
  { id: 'ssGroupInvest', title: 'Investments in more detail', parts: (doc) => [...allocExtras(doc), doc.getElementById('ssTaxableBlock'), groupOf(doc, 'ssEquityGlide'), doc.getElementById('ssIsaGrowthGroup'), doc.getElementById('ssChargesGroup')],
    summary: (doc) => {
      const bits = [fundsMode(doc) ? 'allocation set by your list of funds' : 'allocation set by the risk level', 'charges ' + (val(doc, 'ssChargesPct') || '0') + '% a year'];
      bits.push(on(doc, 'ssIsaGrowthCash') ? 'ISA and savings mostly in cash' : 'ISA and savings invested');
      bits.push(+val(doc, 'ssTaxableStart') > 0 ? 'taxable account ' + gbp(val(doc, 'ssTaxableStart')) : 'no taxable account');
      if (doc.getElementById('ssEquityGlide')) bits.push('glide ' + (on(doc, 'ssEquityGlide') ? 'on' : 'off'));
      return bits.join(' · ');
    } },
  { id: 'ssGroupTax', title: 'Tax thresholds', parts: (doc) => [sectionOf(doc, 'ssPA')],
    summary: (doc) => 'Personal allowance ' + gbp(val(doc, 'ssPA')) + ' · basic rate to ' + gbp(val(doc, 'ssBRL')) + ' · higher rate to ' + gbp(val(doc, 'ssHRL')) },
  { id: 'ssGroupCuts', title: 'Cuts in a slump', parts: (doc) => [sectionOf(doc, 'ssConsecutiveLimit')],
    summary: (doc) => {
      if (on(doc, 'ssDisableProtection')) return 'Off: paid in full until the money runs out';
      const m = +val(doc, 'ssProtectionMult');
      const cut = Number.isFinite(m) && m > 0 && m <= 1 ? Math.round((1 - m) * 100) : null;
      return 'On' + (cut != null ? ': a ' + cut + '% cut' : '') + ' after ' + (val(doc, 'ssConsecutiveLimit') || '?') + ' months in a row of falls';
    } },
  { id: 'ssGroupReserve', title: 'Emergency reserve', parts: (doc) => [sectionOf(doc, 'ssHodlEnabled')],
    summary: (doc) => (on(doc, 'ssHodlEnabled') ? 'On: ' + gbp(val(doc, 'ssHodlValue')) : 'Off') }
]);

function makeGroup(doc, g) {
  const d = doc.createElement('details');
  d.id = g.id;
  d.className = 'settings-section ss-group';
  d.setAttribute('data-testid', 'settings.group');
  const sum = doc.createElement('summary');
  sum.className = 'section-title';
  sum.style.cssText = 'cursor:pointer; display:list-item;';   // the browser's own open/closed marker
  sum.append(doc.createTextNode(g.title + ' '));
  const line = doc.createElement('span');
  line.className = 'hint ss-group-summary';
  line.style.fontWeight = 'normal';
  sum.appendChild(line);
  d.appendChild(sum);
  return d;
}

export function orderStressSettingsSections(doc) {
  try {
    const strat = sectionOf(doc, 'ssStrategyPick');
    if (!strat || !strat.parentElement) return;
    const parent = strat.parentElement;
    const alloc = doc.getElementById('ssAllocation');
    const sp = sectionOf(doc, 'ssSpStartDate');
    const oth = sectionOf(doc, 'ssOther');
    // the figures the test needs, first: one block, the sections in it in the order a first visit fills them
    let needs = doc.getElementById('ssNeeds');
    if (!needs) {
      needs = doc.createElement('div');
      needs.id = 'ssNeeds';
      needs.setAttribute('data-testid', 'settings.needs');
      const h = doc.createElement('div');
      h.className = 'section-title';
      h.style.fontSize = '16px';
      h.textContent = NEEDS.title;
      const p = doc.createElement('p');
      p.className = 'hint';
      p.style.margin = '0 0 10px';
      p.textContent = NEEDS.hint;
      needs.append(h, p);
      strat.before(needs);
    }
    for (const s of [strat, alloc, sp, oth]) if (s && s.parentElement !== needs) needs.appendChild(s);
    // the rest, each group closed, after it
    let at = needs;
    for (const g of GROUPS) {
      let d = doc.getElementById(g.id);
      if (!d) d = makeGroup(doc, g);
      at.after(d); at = d;
      const parts = g.parts(doc).filter(Boolean);
      for (const part of parts) {
        if (d.contains(part)) continue;
        // a part moved out of a box only Pots & Valves and Buckets use keeps that mark itself
        if (part.parentElement && part.parentElement.closest('[data-pnv-only]') && !part.hasAttribute('data-pnv-only')) part.setAttribute('data-pnv-only', '');
        d.appendChild(part);
      }
      // a group of boxes only Pots & Valves and Buckets use is hidden with them (index.html's [data-pnv-only] switch)
      if (parts.length && parts.every((x) => x.hasAttribute('data-pnv-only'))) d.setAttribute('data-pnv-only', '');
    }
    // the old single fold (7.12.0), if a page still has it: emptied by the groups
    const old = doc.getElementById('ssMoreDetail'); if (old) old.remove();
    // the first block says when the risk level is set by the list of funds (the list is in "Investments in more detail")
    const riskMode = doc.getElementById('ssRiskMode');
    if (riskMode && !doc.getElementById('ssRiskByList')) {
      const note = doc.createElement('p');
      note.id = 'ssRiskByList';
      note.className = 'hint';
      note.style.cssText = 'display:none; margin:12px 0 0;';
      note.textContent = RISK_BY_LIST;
      riskMode.before(note);
    }
    installGroupOpeners(doc);
    refreshSettingsSummaries(doc);
  } catch (e) { /* layout only */ }
}

export const RISK_BY_LIST = 'Your risk level is set by your list of funds, under “Investments in more detail” below.';

/**
 * The one-line summaries, and any group with something wrong in it opened. `fill` (the form just drawn from the plan): a plan
 * whose allocation is its list of funds opens "Investments in more detail", where the list is.
 */
export function refreshSettingsSummaries(doc, { fill = false } = {}) {
  const list = fundsMode(doc);
  const note = doc.getElementById('ssRiskByList'); if (note) note.style.display = list ? '' : 'none';
  if (fill && list) { const inv = doc.getElementById('ssGroupInvest'); if (inv) inv.open = true; }
  for (const g of GROUPS) {
    const d = doc.getElementById(g.id);
    if (!d) continue;
    const line = d.querySelector('.ss-group-summary');
    let words = '';
    try { words = g.summary(doc); } catch (e) { words = ''; }
    if (line) line.textContent = words ? '— ' + words : '';
    if (needsALook(d)) d.open = true;
  }
}

/** Something in the group the person has to see: a box the browser marks wrong, or an error line with words in it (an assumption is not one). */
function needsALook(d) {
  if (d.querySelector('input:invalid, select:invalid')) return true;
  return [...d.querySelectorAll('.field-error, [data-error]')].some((el) => (el.textContent || '').trim() !== '');
}

/** Opens the closed group holding a box (by id or element). True when a group was opened. */
export function openSettingsGroupOf(doc, idOrEl) {
  const el = typeof idOrEl === 'string' ? doc.getElementById(idOrEl.replace(/^#/, '')) : idOrEl;
  const d = el && el.closest ? el.closest('details.ss-group') : null;
  if (!d || d.open) return false;
  d.open = true;
  return true;
}

function installGroupOpeners(doc) {
  const root = doc.getElementById('ssNeeds') && doc.getElementById('ssNeeds').parentElement;
  if (!root || root.__ssGroupOpeners) return;
  root.__ssGroupOpeners = true;
  // the browser's own check of a box (a Save that finds a box out of range): its group opens so the message can be seen
  root.addEventListener('invalid', (e) => { openSettingsGroupOf(doc, e.target); }, true);
  // what is typed: the summaries say it at once
  root.addEventListener('input', () => refreshSettingsSummaries(doc));
  root.addEventListener('change', () => refreshSettingsSummaries(doc));
  root.addEventListener('click', () => setTimeout(() => refreshSettingsSummaries(doc), 0));   // a switch pressed (risk level or list)
  // a link into a group (href="#ssPA" and the like, anywhere on the page) opens it first
  doc.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href^="#ss"]') : null;
    if (a) openSettingsGroupOf(doc, a.getAttribute('href'));
  }, true);
}

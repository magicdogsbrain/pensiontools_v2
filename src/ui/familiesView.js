/**
 * The three families of strategies, and the two questions (7.13.0, Strategies tab; src/strategies/families.js). Every
 * strategy keeps its button: the family the answers point to is marked, never the only one shown. Pure: HTML.
 *
 *   familiesCardHtml({ secured, until, names, active })   names: id → name; active: the plan's own strategy id
 */
import { FAMILIES, SECURED, UNTIL, pointedTo } from '../services/StrategyFamilies.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const select = (id, key, opts, cur) => '<select id="' + id + '" data-on-change="setFamilyAnswer(\'' + key + '\', this.value)">' + opts.map((o) => '<option value="' + o.id + '"' + (o.id === cur ? ' selected' : '') + '>' + esc(o.words) + '</option>').join('') + '</select>';

export function familiesCardHtml({ secured = 'none', until = 'whole', names = {}, active = null } = {}) {
  const pt = pointedTo({ secured, until });
  let h = '<div class="card" id="familiesCard" data-families="1"><h2>Three kinds of strategy</h2>'
    + '<p class="hint" style="margin:0 0 10px;">Two questions point to the kind that fits what you want. Every strategy stays open to you, and the ranking below shows all of them on your plan.</p>'
    + '<div class="form-grid">'
    + '<div class="form-group"><label for="famSecured">How much of your income do you want secured whatever markets do?</label>' + select('famSecured', 'secured', SECURED, secured) + '</div>'
    + (secured === 'none' ? '' : '<div class="form-group"><label for="famUntil">Until when?</label>' + select('famUntil', 'until', UNTIL, until) + '</div>')
    + '</div><div class="sw-grid" style="margin-top:10px;">';
  for (const f of FAMILIES) {
    const on = f.id === pt.family;
    const ids = on ? pt.ids : f.ids;
    h += '<div class="settings-section" style="margin:0;' + (on ? 'border-color:var(--accent);' : '') + '" data-family="' + f.id + '"' + (on ? ' data-pointed="1"' : '') + '>'
      + '<div class="section-title" style="font-size:13px;">' + (on ? '<span aria-hidden="true">&#9654;</span> ' : '') + esc(f.title) + (on ? ' <span class="hint" style="font-weight:normal;">— where your answers point</span>' : '') + '</div>'
      + '<p class="hint" style="margin:0 0 6px;">' + esc(f.line) + '</p>'
      + ids.map((id) => '<button type="button" class="risk-btn" style="display:block;margin:4px 0;width:100%;text-align:left;" data-strategy-id="' + id + '" data-on-click="showStrategyPage(\'' + id + '\')">' + esc(names[id] || id) + (id === active ? ' <span class="hint">(your plan\'s)</span>' : '') + '</button>').join('')
      + '</div>';
  }
  return h + '</div></div>';
}

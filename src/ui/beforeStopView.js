/**
 * Before you stop drawn (7.17.0), from services/BeforeStop.js beforeStopOf: each fact with its tick box (saved on the plan)
 * and a way to dismiss it for good; the gov.uk page where there is one. Pure: HTML strings.
 */
import { rulesAsWords } from '../services/BeforeStop.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function beforeStopHtml(items, { readOnly = false, now, stopped = false } = {}) {
  const R = rulesAsWords(now);   // (7.32.0) said as they stood when read in a later tax year
  // (F2) once work has stopped (the pension not yet drawn), the same facts are for the time you start drawing
  let h = '<div class="settings-section" id="mvBeforeStop" data-testid="beforeStop"><div class="section-title">' + (stopped ? 'Before you draw' : 'Before you stop') + '</div>'
    + '<p class="hint">Facts worth knowing around the time you ' + (stopped ? 'start drawing from your pension' : 'stop') + ', ' + esc(R.charAt(0).toLowerCase() + R.slice(1)) + '. Ticking one is only for your own record; nothing here changes your plan.</p>';
  if (!items.length) return h + '<p class="hint">You have put every fact here away.</p></div>';
  h += '<ul style="list-style:none;margin:0;padding:0;">' + items.map((f) => '<li data-fact="' + esc(f.id) + '" style="margin:0 0 10px;">'
    + '<label style="display:flex;gap:8px;align-items:flex-start;"><input type="checkbox" data-testid="bsTick-' + esc(f.id) + '"' + (f.ticked !== null ? ' checked' : '') + (readOnly ? ' disabled' : '') + ' data-on-change="tickBeforeStop(\'' + esc(f.id) + '\', this.checked)" style="margin-top:3px;width:auto;">'
    + '<span><strong>' + esc(f.title) + '</strong><br>' + esc(f.text)
    + (f.link ? ' <a href="' + esc(f.link.href) + '" target="_blank" rel="noopener">' + esc(f.link.words) + '</a>' : '') + '</span></label>'
    + (readOnly ? '' : '<button type="button" class="secondary" style="margin-left:26px;font-size:12px;padding:2px 8px;" data-testid="bsGone-' + esc(f.id) + '" data-on-click="dismissBeforeStop(\'' + esc(f.id) + '\')">Put this away for good</button>')
    + '</li>').join('') + '</ul>';
  return h + '</div>';
}

/** Every data-on-* an HTML string draws, parsed by the page's own grammar (src/ui/inlineHandlers.js): the names it calls. */
import { JSDOM } from 'jsdom';
import { parse } from '../../src/ui/inlineHandlers.js';

export function handlersOf(html) {
  const d = new JSDOM('<body>' + html + '</body>').window.document;
  const names = new Set();
  for (const el of d.querySelectorAll('*')) {
    for (const a of el.attributes) {
      if (!a.name.startsWith('data-on-')) continue;
      for (const s of parse(a.value).stmts) if (s.type === 'call' && s.callee.type === 'ident') names.add(s.callee.name);
    }
  }
  return names;
}

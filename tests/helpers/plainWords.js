/**
 * Two readers for the planner's words tests (not a test file): the text a person sees in a drawn page, and the banned list
 * (src/v7/copy/banned.js) over some words. The same two the old question pages' screen checker had, kept here for the
 * planner's tests when those pages were retired.
 *
 *   visibleText(node)                     the text a person reads, one block per line; hidden parts, scripts and styles left out
 *   bannedHits(text, scopes, o)           one line per banned phrase found (id, the text, what to say instead)
 */
import { BANNED, QUESTION_EXEMPT } from '../../src/v7/copy/banned.js';

const INLINE = new Set(['SPAN', 'A', 'B', 'STRONG', 'EM', 'I', 'SMALL', 'ABBR']);
const BOXES = new Set(['INPUT', 'SELECT', 'TEXTAREA']);

export function visibleText(node) {
  let out = '';
  const walk = (n) => {
    if (n.nodeType === 3) { out += n.nodeValue; return; }
    if (n.nodeType !== 1) return;
    if (n.hasAttribute('hidden') || n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
    if (BOXES.has(n.tagName)) { out += n.type === 'radio' || n.type === 'checkbox' ? '' : ' [ ] '; return; }
    const block = !INLINE.has(n.tagName);
    if (block) out += '\n';
    for (const c of n.childNodes) walk(c);
    if (block) out += '\n';
  };
  walk(node);
  return out.replace(/[ \t]+/g, ' ').replace(/ ?\n[\n ]*/g, '\n').trim();
}

/** One sentence (or one line of a band) at a time — `allow` and `double-about` are tested that way. */
const sentencesOf = (text) => text.split(/\n|(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);

/**
 * The banned list over some words. `scopes` says which entries apply; `context` is the whole page (for the entries that
 * need their explanation on the same page); `question: true` for words the person is quoted saying.
 * @returns {string[]} one line per hit: id, the text found, what to say instead
 */
export function bannedHits(text, scopes, { context = text, question = false, skip = [] } = {}) {
  const hits = [];
  for (const entry of BANNED) {
    if (!scopes.includes(entry.scope) || skip.includes(entry.id)) continue;
    if (question && QUESTION_EXEMPT.includes(entry.id)) continue;
    if (entry.kind === 'explain') {
      const m = entry.re.exec(text);
      if (m && !entry.needs.test(context)) hits.push(`${entry.id}: "${m[0]}" needs its explanation (${entry.needs}) on the same screen`);
      continue;
    }
    for (const sentence of sentencesOf(text)) {
      const m = entry.re.exec(sentence);
      if (!m) continue;
      if ((entry.allow || []).some((a) => a instanceof RegExp && a.test(sentence))) continue;
      hits.push(`${entry.id}: "${m[0]}" in "${sentence}" — say: ${entry.say}`);
    }
  }
  return hits;
}

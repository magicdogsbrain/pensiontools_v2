/**
 * "These fund values look low" (src/ui/monthlyEntry.js confirmFundsIfLow): the question is asked through the dialog each caller
 * hands in. Until 7.25.1 Stress tester → Settings → Save Settings called it without the dialog, so every save with shares, bonds
 * and cash each under £10,000 (every young saver) stopped on a page error. Every caller in the page and the source must pass it.
 * Made-up figures.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { confirmFundsIfLow } from '../src/ui/monthlyEntry.js';

/** The top-level arguments of each call `name(` in `text` (strings, brackets and nested calls kept whole). */
function callsOf(text, name) {
  const out = [];
  const re = new RegExp('(?<![\\w.])' + name + '\\(', 'g');
  let m;
  while ((m = re.exec(text))) {
    let depth = 0, i = m.index + name.length, arg = '', args = [], q = null;
    for (; i < text.length; i++) {
      const ch = text[i];
      if (q) { arg += ch; if (ch === q && text[i - 1] !== '\\') q = null; continue; }
      if (ch === '"' || ch === "'" || ch === '`') { q = ch; arg += ch; continue; }
      if (ch === '(' || ch === '[' || ch === '{') { depth++; if (depth === 1) continue; }
      if (ch === ')' || ch === ']' || ch === '}') { depth--; if (depth === 0) { args.push(arg.trim()); break; } }
      if (ch === ',' && depth === 1) { args.push(arg.trim()); arg = ''; continue; }
      arg += ch;
    }
    out.push({ at: m.index, args: args.filter((a) => a !== '') });
  }
  return out;
}

function sourceFiles(dir) {
  const out = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...sourceFiles(p));
    else if (/\.js$/.test(f)) out.push(p);
  }
  return out;
}

describe('confirmFundsIfLow: every caller hands in the dialog', () => {
  const files = ['index.html', ...sourceFiles('src')];
  const calls = [];
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const c of callsOf(text, 'confirmFundsIfLow')) {
      const line = text.slice(0, c.at).split('\n').length;
      const head = text.slice(c.at - 40, c.at);
      if (/function\s+$/.test(head)) continue;   // the definition
      calls.push({ where: f + ':' + line, args: c.args });
    }
  }
  it('finds the callers (Monthly Entry and Save Settings in the page)', () => {
    expect(calls.filter((c) => c.where.startsWith('index.html')).length).toBeGreaterThanOrEqual(2);
  });
  it('each passes four arguments, the fourth the dialog', () => {
    for (const c of calls) {
      expect(c.args.length, c.where + ' ' + c.args.join(', ')).toBe(4);
      expect(c.args[3], c.where).toMatch(/appConfirm/);
    }
  });
});

describe('confirmFundsIfLow: what it asks', () => {
  it('a saver with £4,000 in all is asked whether the low figures are right; yes goes on, no stops', async () => {
    const asked = [];
    const yes = async (msg) => { asked.push(msg); return true; };
    expect(await confirmFundsIfLow(2400, 1200, 400, yes)).toBe(true);
    expect(asked[0]).toMatch(/These fund values look low — Shares £2,400, Bonds £1,200, Cash £400/);
    expect(await confirmFundsIfLow(2400, 1200, 400, async () => false)).toBe(false);
  });
  it('nothing asked with any figure of £10,000 or more, or all at zero', async () => {
    const never = async () => { throw new Error('asked'); };
    expect(await confirmFundsIfLow(250000, 90000, 20000, never)).toBe(true);
    expect(await confirmFundsIfLow(0, 0, 0, never)).toBe(true);
    expect(await confirmFundsIfLow(12000, 0, 0, never)).toBe(true);
  });
  it('without the dialog, a low save fails (the fault 7.25.1 puts right at its caller)', async () => {
    await expect(confirmFundsIfLow(2400, 1200, 400)).rejects.toThrow();
  });
});

// @vitest-environment node
/**
 * index.html's inline script parses (7.12.0). It is the whole full view: one syntax error and nothing on the page works. The
 * unit tests read the file as text, so a stray quote inside a quoted string (a "month's" in '…') passed every one of them.
 * esbuild (Vite's own parser) reads it here as the module the browser loads.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { transformSync } from 'esbuild';
import { Linter } from 'eslint';

describe('index.html\'s inline script', () => {
  it('is JavaScript the browser can parse', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/\bsrc=/.test(m[1]));
    expect(scripts.length).toBe(1);
    let error = null;
    try { transformSync(scripts[0][2], { loader: 'js', format: 'esm' }); } catch (e) { error = e.message.split('\n').slice(0, 3).join(' '); }
    expect(error).toBe(null);
  });

  // 7.15.0: an import was taken out while one line still used its name, so a full-ladder plan with no cash years saved threw
  // where the Settings form is filled and the form stayed as the plan before left it. Nothing caught it: the script parsed,
  // and the page swallows that error. Every bare name the script uses must be declared in it, be the browser's, or be one of
  // the page's own functions put on `window` (the script assigns those as `window.name = …`; the four named below are put
  // there by a module or are function declarations a handler string calls).
  it('uses no name that is not defined', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    const code = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/\bsrc=/.test(m[1]))[0][2];
    const onWindow = new Set([...code.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)].map((m) => m[1]));
    const KNOWN = new Set(['loadHouseholdUI', 'prefillGiaBasis', 'renderLockedStart', 'updateEntryTagPrompt']);
    const messages = new Linter().verify(code, { parserOptions: { ecmaVersion: 2022, sourceType: 'module' }, env: { browser: true, es2022: true }, rules: { 'no-undef': 'error' } }, { allowInlineConfig: false });
    expect(messages.filter((m) => m.fatal).map((m) => m.message)).toEqual([]);
    const undefinedNames = [...new Set(messages.filter((m) => m.ruleId === 'no-undef').map((m) => /'([^']+)'/.exec(m.message)[1]))].filter((n) => !onWindow.has(n) && !KNOWN.has(n));
    expect(undefinedNames).toEqual([]);
  });
});

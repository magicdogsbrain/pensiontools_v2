/**
 * Rules for the browser tests, checked by reading the files (V7 build brief, package 5; test plan 7.2, 8.2, 11).
 * Nothing here starts a browser or imports Playwright, so this file runs in the ordinary suite whether or not any
 * browser is installed.
 *
 *  1. No browser test waits for a length of time: `waitForTimeout` is banned in e2e/. Wait for the ready mark.
 *  2. Playwright is pinned to one exact version, and every workflow's container tag names that version
 *     (the pictures are tied to the container, so the two must never drift).
 *  3. The `browser` job is a separate job. The existing `test` job is as it was, and the data update's
 *     workflow does not mention Playwright at all: a browser problem cannot stop the data update.
 *  4. The static server sends what public/_headers says: the security policy on every page, "noindex" on /classic/ (and the old /v7/).
 *  5. No test is retried, none is marked `.only`, none opens the live site.
 *  6. Pictures are not compared unless the gate is switched on.
 *  7. Every browser test file the brief lists exists.
 *  8. Step 4 (questions A and B): the five journeys exist and run where the plan says (published build for the
 *     counted first answer to A and the hand-over to B; sizes and night engines as test plan A–B 11.1, 14.2),
 *     the counted budgets are the brief's, the night run may take 150 minutes (60 until 6.43.0; the V7 suite at FC_RUNS 2000 passed an hour), `v7:cases` writes all three
 *     lists, and RELEASING.md has a stopwatch line for each question.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseHeaders, headersFor } from '../../e2e/helpers/serve.mjs';

const ROOT = process.cwd();
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function filesUnder(dir, out = []) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return out;
  for (const name of readdirSync(abs)) {
    const p = join(dir, name);
    if (statSync(join(ROOT, p)).isDirectory()) { if (!name.endsWith('-snapshots')) filesUnder(p, out); } else out.push(p);
  }
  return out;
}

/** The code without its comments (strings kept), so a rule may be described in a comment without breaking it. */
function code(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/' && src[i - 1] !== ':') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i = src.indexOf('*/', i + 2); i = i === -1 ? src.length : i + 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; j++; }
      out += src.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** One job's text from a workflow file: from its "  name:" line to the next job or the end. */
function jobText(workflow, name) {
  const lines = workflow.split('\n');
  const start = lines.findIndex((l) => l === `  ${name}:`);
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) if (/^ {2}[A-Za-z0-9_-]+:\s*$/.test(lines[i])) { end = i; break; }
  return lines.slice(start, end).join('\n');
}

const E2E = filesUnder('e2e').filter((f) => /\.(js|mjs)$/.test(f));
const SPECS = E2E.filter((f) => f.endsWith('.spec.js'));
const pkg = JSON.parse(read('package.json'));
const WORKFLOWS = filesUnder('.github/workflows').filter((f) => /\.ya?ml$/.test(f));

describe('browser tests: rules kept by reading the files', () => {
  it('every browser test file the brief lists exists', () => {
    const wanted = [
      'playwright.config.js',
      'e2e/helpers/serve.mjs', 'e2e/helpers/app.js', 'e2e/helpers/answerInNode.js',
      'e2e/c-forum-guest.spec.js', 'e2e/c-couple.spec.js', 'e2e/c-retired.spec.js', 'e2e/crawl.spec.js',
      'e2e/production.spec.js', 'e2e/full-view-unchanged.spec.js', 'e2e/keyboard.spec.js', 'e2e/screens.spec.js',
      'e2e/sameness.spec.js', 'e2e/axe-exceptions.json',
      '.github/workflows/nightly.yml', '.github/workflows/screenshots.yml',
      // Step 4 (brief 3, P6)
      'e2e/a-stop-soon.spec.js', 'e2e/a-couple.spec.js', 'e2e/a-from-savings.spec.js', 'e2e/b-my-number.spec.js', 'e2e/b-coast.spec.js',
      'tests/v7/cross/questions.test.js',
      // road-to-7.md step 11: the plan menu, the account page and What's new
      'e2e/plans-actions.spec.js', 'e2e/whats-new.spec.js', 'tests/v7/shell/plans.test.js', 'tests/v7/shell/account.test.js', 'tests/v7/shell/guest.test.js', 'tests/v7/shell/whatsNew.test.js'
    ];
    expect(wanted.filter((f) => !existsSync(join(ROOT, f)))).toEqual([]);
  });

  it('no browser test waits for a length of time (waitForTimeout is banned in e2e/)', () => {
    expect(E2E.length).toBeGreaterThan(5);
    const bad = E2E.filter((f) => /waitForTimeout|\bsetTimeout\s*\(\s*(?:resolve|r)\b/.test(code(read(f))));
    expect(bad).toEqual([]);
  });

  it('no test is marked .only, skipped without a reason, or pointed at the live site', () => {
    const only = SPECS.filter((f) => /\b(?:test|describe|it)\.only\b/.test(code(read(f))));
    expect(only).toEqual([]);
    const bare = SPECS.filter((f) => /\btest\.(?:skip|fixme)\(\s*\)/.test(code(read(f))));
    expect(bare).toEqual([]);
    const live = E2E.filter((f) => /pensiontools\.uk|github\.io|pages\.dev/.test(code(read(f))));
    expect(live).toEqual([]);
  });

  it('RELEASING.md names the scenario run (npm run e2e:scenarios) as a step of every release, with its 13-minute limit', () => {
    const rel = read('RELEASING.md');
    expect(rel).toMatch(/npm run e2e:scenarios/);
    expect(rel).toMatch(/13 minutes/);
    expect(pkg.scripts['e2e:scenarios']).toBe('node scripts/e2e-signed-in.mjs --scenarios');
  });

  it('Playwright is pinned to one exact version', () => {
    const v = pkg.devDependencies['@playwright/test'];
    expect(v).toMatch(/^\d+\.\d+\.\d+$/);
    const installed = JSON.parse(read('node_modules/@playwright/test/package.json')).version;
    expect(installed).toBe(v);
  });

  it('every Playwright container tag in the workflows is that version', () => {
    const v = pkg.devDependencies['@playwright/test'];
    const tags = [];
    for (const f of WORKFLOWS) for (const m of read(f).matchAll(/mcr\.microsoft\.com\/playwright:v([0-9.]+)-/g)) tags.push({ f, tag: m[1] });
    // The picture workflow, the night run and (since 6.45.0) the browser shards use the container; if any stops, this count says so.
    expect(tags.map((t) => t.f).sort()).toEqual(['.github/workflows/nightly.yml', '.github/workflows/screenshots.yml', '.github/workflows/test.yml']);
    expect(tags.filter((t) => t.tag !== v)).toEqual([]);
  });

  it('every workflow runs Node 24 (7.15.0, the Node of the identity pins); the suite on London time, the browser shards with room on the heap', () => {
    const versions = [];
    for (const f of WORKFLOWS) for (const m of read(f).matchAll(/node-version:\s*(\S+)/g)) versions.push({ f, v: m[1] });
    expect(versions.length).toBe(6);   // test.yml three, nightly.yml two, screenshots.yml one
    expect(versions.filter((x) => x.v !== '24')).toEqual([]);
    const yml = read('.github/workflows/test.yml');
    const job = (name, next) => yml.slice(yml.indexOf('\n  ' + name + ':'), next ? yml.indexOf('\n  ' + next + ':') : undefined);
    expect(job('test', 'build')).toMatch(/TZ: Europe\/London/);
    expect(job('browser')).toMatch(/NODE_OPTIONS: --max-old-space-size=4096/);
    expect(yml).not.toMatch(/repository is private/);
  });

  it('the browser job is separate, and the suite and the build are their own jobs', () => {
    const yml = read('.github/workflows/test.yml');
    const testJob = jobText(yml, 'test');
    const buildJob = jobText(yml, 'build');
    const browserJob = jobText(yml, 'browser');
    expect(testJob).not.toBeNull();
    expect(buildJob).not.toBeNull();
    expect(browserJob).not.toBeNull();
    // The vitest job: six shards of the whole suite (four from 7.14.0, six from 7.20.0), and no word of Playwright; the build in its own job.
    const stepsOf = (job) => job.split('\n').filter((l) => /^ {6}- /.test(l)).map((l) => l.trim());
    expect(stepsOf(testJob)).toEqual(['- uses: actions/checkout@v4', '- uses: actions/setup-node@v4', '- run: npm ci', '- run: npx vitest run --shard=${{ matrix.shard }}/6']);
    expect(testJob).toMatch(/shard: \[1, 2, 3, 4, 5, 6\]/);
    expect(testJob).toMatch(/fail-fast: false/);
    expect(testJob).not.toMatch(/playwright|e2e/i);
    expect(stepsOf(buildJob)).toEqual(['- uses: actions/checkout@v4', '- uses: actions/setup-node@v4', '- run: npm ci', '- run: npm run build']);
    // No job waits for another.
    for (const job of [testJob, buildJob, browserJob]) expect(job).not.toMatch(/^\s+needs:/m);
    // Limits with headroom: the one suite job outran 45 minutes and three browser shards outran 30 (7.14.0); a quarter of
    // the suite outran 40 (7.20.0).
    expect(testJob).toMatch(/timeout-minutes: 50\b/);
    expect(browserJob).toMatch(/timeout-minutes: 40\b/);
    // Split across runners; each runs its share.
    expect(browserJob).toMatch(/shard: \[1, 2, 3, 4, 5, 6\]/);
    expect(browserJob).toMatch(/--shard=\$\{\{ matrix\.shard \}\}\/6/);
    // In Playwright's container since 6.45.0 (the browsers and their libraries come with it; nothing from Ubuntu's mirror),
    // with HOME set for Firefox; no install step, no cache, no apt.
    expect(browserJob).toMatch(/container:\s*\n\s+image: mcr\.microsoft\.com\/playwright:v/);
    expect(browserJob).toMatch(/HOME: \/root/);
    const browserSteps = browserJob.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');   // the comments may say why
    expect(browserSteps).not.toMatch(/playwright install|install-deps|apt-get|actions\/cache/);
    expect(browserJob).toMatch(/npm run e2e:build/);
    expect(browserJob).toMatch(/npx playwright test/);
  });

  it('there is no nightly price update any more (7.15.0), and this file needs no browser', () => {
    expect(existsSync(join(ROOT, '.github/workflows/update-gilt-data.yml'))).toBe(false);
    // This file runs in the unit suite, which needs no browser: it imports only vitest, Node's own modules and the header
    // reader.
    const imports = [...code(read('tests/v7/e2eRules.test.js')).matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(imports.filter((i) => !(i === 'vitest' || i.startsWith('node:') || i.endsWith('serve.mjs')))).toEqual([]);
  });

  it('no workflow drops a screen problem (E2E_IGNORE is a local aid only)', () => {
    for (const f of WORKFLOWS) expect(read(f), f).not.toMatch(/E2E_IGNORE/);
  });

  it('only the picture workflow may write to the repository', () => {
    for (const f of WORKFLOWS) {
      const y = read(f);
      if (f.endsWith('screenshots.yml')) { expect(y).toMatch(/contents: write/); expect(y).toMatch(/workflow_dispatch/); expect(y).not.toMatch(/^\s+push:|^\s+schedule:|pull_request/m); }
      if (f.endsWith('nightly.yml') || f.endsWith('test.yml')) expect(y).not.toMatch(/contents: write/);
    }
  });

  it('no test is retried, and the two builds are served by the header-sending server', () => {
    const cfg = code(read('playwright.config.js'));
    expect(cfg).toMatch(/retries:\s*0/);
    expect(cfg).toMatch(/testDir:\s*'e2e'/);
    expect(cfg).toMatch(/serviceWorkers:\s*'block'/);
    // one named spec lets workers run: the kill switch clearing an old worker (public/sw.js; switch-readiness.md §3) — no other
    const allowing = SPECS.filter((f) => /serviceWorkers:\s*'allow'/.test(code(read(f))));
    expect(allowing).toEqual(['e2e/old-worker.spec.js']);
    expect(code(read('e2e/old-worker.spec.js'))).toMatch(/startServer\(/);
    expect(cfg).toMatch(/locale:\s*'en-GB'/);
    expect(cfg).toMatch(/timezoneId:\s*'Europe\/London'/);
    expect(cfg.match(/helpers\/serve\.mjs/g).length).toBeGreaterThanOrEqual(1);
    expect(cfg).not.toMatch(/vite preview/);
  });

  it('pictures are compared only when the gate is on (baselines wait for our approval)', () => {
    const spec = code(read('e2e/screens.spec.js'));
    expect(spec).toMatch(/SCREENS_GATE/);
    // The one place a picture is compared sits behind the switch.
    const uses = [...spec.matchAll(/toHaveScreenshot/g)].length;
    expect(uses).toBe(1);
    expect(spec).toMatch(/if \(COMPARE\)[^\n]*toHaveScreenshot/);
    // No workflow that runs on a push switches the gate on.
    expect(read('.github/workflows/test.yml')).not.toMatch(/SCREENS_GATE:\s*['"]?1/);
  });

  it('the static server sends what public/_headers says', () => {
    const rules = parseHeaders(read('public/_headers'));
    const classic = headersFor(rules, '/classic/');
    const classicAsset = headersFor(rules, '/classic/assets/main-abc.js');
    const v7 = headersFor(rules, '/v7/');
    const asset = headersFor(rules, '/v7/assets/index-abc.js');
    const home = headersFor(rules, '/');
    const homeAsset = headersFor(rules, '/assets/index-abc.js');
    for (const h of [classic, classicAsset, v7, asset, home, homeAsset]) {
      expect(h['Content-Security-Policy']).toMatch(/^default-src 'self'; script-src 'self' /);
      expect(h['Content-Security-Policy']).not.toMatch(/unsafe-eval/);
      expect(h['X-Content-Type-Options']).toBe('nosniff');
      expect(h['X-Frame-Options']).toBe('SAMEORIGIN');
    }
    // 7.0: the classic page is never indexed, and the old /v7/ address (a forward; in a rollback build, the preview) neither
    expect(classic['X-Robots-Tag']).toBe('noindex');
    expect(classicAsset['X-Robots-Tag']).toBe('noindex');
    expect(v7['X-Robots-Tag']).toBe('noindex');
    expect(asset['X-Robots-Tag']).toBe('noindex');
    expect(home['X-Robots-Tag']).toBeUndefined();
    expect(homeAsset['X-Robots-Tag']).toBeUndefined();
    expect(headersFor(rules, '/classic')['X-Robots-Tag']).toBeUndefined();   // Cloudflare's /classic/* does not match /classic; the server forwards it to /classic/
    expect(headersFor(rules, '/v7')['X-Robots-Tag']).toBeUndefined();
  });

  it('the header reader follows Cloudflare\'s rules: comments, splats, and every matching block', () => {
    const rules = parseHeaders('# note\n/*\n  A: 1\n  B: x: y\n\n/a/*\n  C: 3\n/exact\n  D: 4\n');
    expect(headersFor(rules, '/a/b')).toEqual({ A: '1', B: 'x: y', C: '3' });
    expect(headersFor(rules, '/exact')).toEqual({ A: '1', B: 'x: y', D: '4' });
    expect(headersFor(rules, '/exact/no')).toEqual({ A: '1', B: 'x: y' });
  });

  describe('step 4: questions A and B', () => {
    const JOURNEYS = { 'a-stop-soon': 'prod', 'b-my-number': 'prod', 'a-couple': 'test', 'a-from-savings': 'test', 'b-coast': 'test' };
    const cfg = code(read('playwright.config.js'));
    /** The config's named lists (`const X = [ 'a', ...Y ]`), resolved, read from its text (the config imports Playwright). */
    const lists = {};
    for (const m of cfg.matchAll(/const (\w+) = \[([^\]]*)\]/g)) lists[m[1]] = m[2];
    const resolve = (body, seen = new Set()) => {
      const out = [...body.matchAll(/'([\w-]+)'/g)].map((x) => x[1]);
      for (const [, v] of body.matchAll(/\.\.\.(\w+)/g)) if (lists[v] !== undefined && !seen.has(v)) out.push(...resolve(lists[v], new Set([...seen, v])));
      return out;
    };
    /** The specs a project runs: its `testMatch: only(…)`, a list name or a list written in place. */
    const project = (name) => {
      const m = new RegExp(`name: '${name}'[^\\n]*testMatch: only\\((\\w+|\\[[^\\]]*\\])\\)`).exec(cfg);
      if (!m) return null;
      return m[1].startsWith('[') ? resolve(m[1]) : resolve(lists[m[1]] || '');
    };

    it('each journey runs on the build the plan names: the counted first answer to A and the hand-over on the published build', () => {
      for (const [name, build] of Object.entries(JOURNEYS)) {
        const spec = code(read(`e2e/${name}.spec.js`));
        expect(spec, name).toMatch(new RegExp(`v7\\(page, '${build}'`));
        if (build === 'test') expect(spec, name).not.toMatch(/v7\(page, 'prod'/);
      }
    });

    it('each journey runs at the sizes of the plan, and the night runs J4 and J7 in WebKit and J4 in Firefox', () => {
      const where = (n) => ['phone-390', 'ipad-744', 'wide-1024', 'desktop-1440'].filter((p) => (project(p) || []).includes(n));
      expect(where('a-stop-soon')).toEqual(['phone-390', 'desktop-1440']);
      expect(where('b-my-number')).toEqual(['phone-390', 'desktop-1440']);
      expect(where('a-couple')).toEqual(['phone-390', 'desktop-1440']);
      expect(where('a-from-savings')).toEqual(['phone-390', 'desktop-1440']);
      expect(where('b-coast')).toEqual(['phone-390', 'ipad-744']);
      for (const p of ['nightly-webkit-390', 'nightly-webkit-744']) for (const n of ['a-stop-soon', 'a-from-savings']) expect(project(p), `${n} in ${p}`).toContain(n);
      expect(project('nightly-firefox')).toContain('a-stop-soon');
    });

    // (7.8.0: the final figure and the every-age step count the weighted run — 15 s → 20 s, 30 s → 40 s)
    // (lead4.md R6, Nov 2026: no 100-future first figure is shown — the page says it is working the answer out until the
    // 1,000-future run lands — so the first figure IS the final one and its budget is the final figure's: 3 s → 20 s)
    it('the counted first answers keep the brief\'s budgets: A 4 things, B 5; 4 screens (the budget step adds one); 8 clicks; the first figure is the final one, 20 s, 40 s more', () => {
      const helper = code(read('e2e/helpers/app.js'));
      expect(helper).toMatch(/a: \{ mustFill: 4, screens: 4, clicks: 8, firstMs: 20_000, finalMs: 20_000, optionalMs: 40_000/);
      expect(helper).toMatch(/b: \{ mustFill: 5, screens: 4, clicks: 8, firstMs: 20_000, finalMs: 20_000, optionalMs: 40_000/);
      // A phone four times slower than the reference machine: 4 there, scaled by this machine's measured speed
      // elsewhere, never above 4 and never below 1.
      expect(helper).toMatch(/SLOWDOWN = Number\(process\.env\.E2E_SLOWDOWN\) \|\| 4\b/);
      expect(code(read('playwright.config.js'))).toMatch(/globalSetup: '\.\/e2e\/global-setup\.js'/);
      const cal = code(read('e2e/helpers/calibrate.mjs'));
      expect(cal).toMatch(/Math\.min\(4, Math\.max\(1, 4 \* reference \/ measured\)\)/);
      // The counted journeys type one key at a time and write their counts down.
      for (const name of ['a-stop-soon', 'b-coast']) {
        const spec = code(read(`e2e/${name}.spec.js`));
        expect(spec, name).toMatch(/delay: KEY_DELAY/);
        expect(spec, name).toMatch(/record\(testInfo, `first-answer-[ab]\//);
      }
    });

    it('the night run is four jobs since 6.46.0: the suite in three parts on the plain runner (A, C, the rest), each allowed 180 minutes (one job of 150 from 6.44.0, which A alone outran from 25 Oct 2026), the browsers in the container 90, none waiting for another', () => {
      const yml = read('.github/workflows/nightly.yml');
      const suite = jobText(yml, 'nightly');
      const browsers = jobText(yml, 'nightly-browsers');
      expect(suite).not.toBeNull();
      expect(browsers).not.toBeNull();
      expect(suite).toMatch(/timeout-minutes: 180\b/);
      expect(browsers).toMatch(/timeout-minutes: 90\b/);
      // The suite needs no browser: no container, no Playwright (in the steps; the comments may say why); the browsers' job runs no suite file but the timing checks.
      const steps = (txt) => txt.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
      expect(steps(suite)).not.toMatch(/container:|playwright/i);
      expect(suite).toMatch(/FC_RUNS: '2000'/);
      // the three parts cover tests/v7 once between them: A's folder, C's folder, and the rest with those two excluded — none stops the others
      expect(suite).toMatch(/fail-fast: false/);
      expect(suite).toMatch(/run: 'npx vitest run tests\/v7\/a' \}/);
      expect(suite).toMatch(/run: 'npx vitest run tests\/v7\/c' \}/);
      expect(suite).toMatch(/run: "npx vitest run tests\/v7 --exclude 'tests\/v7\/\{a,c\}\/\*\*'" \}/);   // one glob: vitest 1.6 takes a single --exclude (the first hand-started run, 2 Nov 2026)
      expect(suite).toMatch(/- run: \$\{\{ matrix\.part\.run \}\}$/m);
      expect(browsers).toMatch(/container:/);
      expect(browsers).toMatch(/npx playwright test --project='sameness-\*' --project='nightly-\*'/);
      expect(browsers).not.toMatch(/npx vitest run tests\/v7$/m);
      expect(suite).not.toMatch(/^\s+needs:/m);
      expect(browsers).not.toMatch(/^\s+needs:/m);
    });

    it('v7:cases writes all three case lists', () => {
      const script = pkg.scripts['v7:cases'];
      for (const f of ['tests/v7/gen/build-cases.mjs', 'tests/v7/gen/dimensionsA.mjs', 'tests/v7/gen/dimensionsB.mjs']) expect(script).toContain(f);
    });

    it('RELEASING.md has a stopwatch line for each question and the real-phone look for A and B', () => {
      const text = read('RELEASING.md');
      for (const q of ['C:', 'A (', 'B (']) expect(text).toMatch(new RegExp(`- ${q.replace('(', '\\(')}[^\\n]*stopwatch: __ s`));
      expect(text).toMatch(/For A and B, the same on a real phone and iPad/);
    });

    it('no A or B journey and no cross-question check is skipped without saying why', () => {
      for (const name of Object.keys(JOURNEYS)) {
        const spec = code(read(`e2e/${name}.spec.js`));
        expect(spec, name).toMatch(/waitsFor\(/);                                  // skips say which part they wait for
        expect(spec, name).not.toMatch(/\btest\.(?:skip|fixme)\(\s*\)/);
      }
      const cross = code(read('tests/v7/cross/questions.test.js'));
      const skips = [...cross.matchAll(/skipIf\([^\n]*/g)].map((m) => m[0]);
      expect(skips.length).toBeGreaterThan(0);
      for (const line of skips) expect(line, 'a skipped block names what it waits for').toMatch(/WAIT_|waiting\(/);
    });
  });
});

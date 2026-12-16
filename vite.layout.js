/**
 * Where the build writes the site, and the two old addresses it keeps working (src/appLayout.js holds the addresses the
 * page itself uses). Read by vite.config.js when it builds or serves; Node only, never in a bundle.
 *
 *   the planner   <site>/          with the public folder (the privacy policy, the market data, sw.js, the manifest, _headers)
 *   /classic/     a forward to the planner at /, for old links (the planner's address from 7.0 to 7.12)
 *   /v7/          a forward to the planner at /, for old links (the question pages, retired after 7.32.0)
 *
 * <site> is SITE_OUT: docs/ by default (the published folder), dist/prod for the browser tests and dist/emu for the
 * signed-in tests. The build empties its folder first (emptyOwnFolder), refusing a folder that is not a built site's.
 *
 * The page and its engine worker read the market files from the site's one data folder (/data/, which the nightly job keeps
 * fresh): the page hands its worker the folder (src/reading/market.js).
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * True when the build is the signed-in browser tests' (VITE_EMULATORS=1): its Firebase is the local emulators of a demo-
 * project (src/firebase/projectConfig.js). Refused for the published folder, so docs/ can never be built against the
 * emulators by a stray variable: that build goes to its own SITE_OUT (dist/emu).
 */
export function emulatorsWanted(env = process.env) {
  if (env.VITE_EMULATORS !== '1') return false;
  if (siteFolder(env) === resolve(here, 'docs')) throw new Error('vite.layout.js: VITE_EMULATORS=1 builds the signed-in tests\' site; give it its own SITE_OUT (dist/emu), never docs/.');
  return true;
}

/** The folder the site's root is built into: SITE_OUT, or docs/ (the published folder). */
export const siteFolder = (env = process.env) => resolve(here, env.SITE_OUT || 'docs');

/**
 * Why a folder must not be emptied as a build's output, or null when it may be. SITE_OUT is taken as it is typed, so a
 * slip (`SITE_OUT=.`, `SITE_OUT=..`, a path to another project) would hand emptyOwnFolder the repository, a folder that
 * holds it, or someone else's work; Vite's own emptyOutDir only warns about an output folder outside the project, but
 * this one deletes, so it refuses. A built site never holds a .git or a package.json, so a folder that does is a
 * project's, wherever it is (a scratch folder outside the repository is fine).
 */
export function refuseToEmpty(outDir, repo = here) {
  const out = resolve(outDir);
  const up = relative(out, resolve(repo));
  if (up === '' || (!isAbsolute(up) && up.split(sep)[0] !== '..')) return `${out} is the repository or holds it`;
  for (const name of ['.git', 'package.json']) if (existsSync(join(out, name))) return `${out} holds ${name}: it is a project's folder, not a built site`;
  return null;
}

/**
 * Empties the build's folder before it is written, in place of Vite's emptyOutDir. Runs at the start of a build, before
 * Vite copies the public folder. It stops the build, deleting nothing, when the folder is not a site's (refuseToEmpty),
 * and never deletes a .git.
 */
export function emptyOwnFolder(outDir) {
  return {
    name: 'pt:empty-own-folder',
    apply: 'build',
    buildStart() {
      if (!existsSync(outDir)) return;
      const why = refuseToEmpty(outDir);
      if (why) throw new Error(`vite.layout.js: will not empty the output folder: ${why}. Check SITE_OUT.`);
      for (const name of readdirSync(outDir)) if (name !== '.git') rmSync(join(outDir, name), { recursive: true, force: true });
    }
  };
}

/**
 * The old /classic/ address (the planner's from 7.0 to 7.12): a page that forwards to the planner at /, the query and the
 * #… part kept. A page of its own so it works on both hosts (the GitHub Pages mirror reads no redirect file); on Cloudflare
 * Pages the redirect file sends every address under /classic/ to / as well, so a deep or bookmarked address under it (an
 * asset of an old tab among them) never gets the planner's page at the wrong folder.
 */
export const CLASSIC_FORWARD_PAGE = `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>PensionTools</title>
  <script src="./forward.js"></script>
</head>
<body>
  <p><a href="../">PensionTools is now on the site's front page.</a></p>
</body>
</html>
`;
export const CLASSIC_FORWARD_SCRIPT = `// The old address of the planner (/classic/): the planner at the site's root, the query and the #... part kept.
location.replace('../' + location.search + location.hash);
`;

/**
 * The old /v7/ address (the question pages, the "simple view", retired after 7.32.0): the same forward to the planner at /,
 * the query and the #… part kept as /classic/ keeps them (the planner reads neither an old #/… address nor most queries, so
 * they change nothing; ?signin=1 and ?signup=1 still open the sign-in screen). The same redirect lines on Cloudflare Pages.
 */
export const V7_FORWARD_PAGE = `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>PensionTools</title>
  <script src="./forward.js"></script>
</head>
<body>
  <p><a href="../">PensionTools is now on the site's front page.</a></p>
</body>
</html>
`;
export const V7_FORWARD_SCRIPT = `// The old address of the question pages (/v7/): the planner at the site's root, the query and the #... part kept.
location.replace('../' + location.search + location.hash);
`;

/** Cloudflare Pages' redirect file: everything under /classic/ and /v7/ to the site's root (302, so a later change of mind is never held back by a remembered redirect). */
export const OLD_REDIRECTS = `/classic  /  302
/classic/*  /  302
/v7  /  302
/v7/*  /  302
`;

/** Writes the two forward pages and the redirect file into the built site. */
export function oldAddressForwards(outDir) {
  return {
    name: 'pt:old-address-forwards',
    apply: 'build',
    closeBundle() {
      for (const [folder, page, script] of [['classic', CLASSIC_FORWARD_PAGE, CLASSIC_FORWARD_SCRIPT], ['v7', V7_FORWARD_PAGE, V7_FORWARD_SCRIPT]]) {
        const at = join(outDir, folder);
        mkdirSync(at, { recursive: true });
        writeFileSync(join(at, 'index.html'), page);
        writeFileSync(join(at, 'forward.js'), script);
      }
      writeFileSync(join(outDir, '_redirects'), OLD_REDIRECTS);
    }
  };
}

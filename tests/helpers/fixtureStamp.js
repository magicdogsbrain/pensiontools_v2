/**
 * A made-up fixture is a plan locked on the day it was written: its plan document keeps the app version and the engine version
 * of that day. The check that a fixture is what the app's own code makes today reads the build with those stamps in place of
 * today's, so a release's version bump is not a change to any fixture, and every other field is still held exactly (a change
 * to the arithmetic that moves a fixture's figures still fails its check).
 *   buildAsStamped(built, fixture)   the build (any JSON value), its "appVersion" and "engineVersion" of today read as the
 *                                    fixture's own
 */
import { VERSION } from '../../src/constants.js';
import { ENGINE_VERSION } from '../../src/strategies/version.js';

export function buildAsStamped(built, fixture) {
  const was = JSON.stringify(fixture === undefined ? null : fixture);
  let text = JSON.stringify(built === undefined ? null : built);
  for (const [key, today] of [['appVersion', VERSION], ['engineVersion', ENGINE_VERSION]]) {
    const m = new RegExp('"' + key + '":"([^"]+)"').exec(was);
    if (m) text = text.split('"' + key + '":"' + today + '"').join('"' + key + '":"' + m[1] + '"');
  }
  return JSON.parse(text);
}

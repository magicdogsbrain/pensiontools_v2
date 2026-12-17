/**
 * A made-up fixture is a plan locked on the day it was written: its plan document keeps the app version of that day. The
 * check that a fixture is what the app's own code makes today reads the build with that stamp in place of today's version, so
 * a release's version bump is not a change to any fixture, and every other field is still held exactly.
 *   buildAsStamped(built, fixture)   the build (any JSON value), its "appVersion" of today read as the fixture's own
 */
import { VERSION } from '../../src/constants.js';

export function buildAsStamped(built, fixture) {
  const m = /"appVersion":"([^"]+)"/.exec(JSON.stringify(fixture === undefined ? null : fixture));
  const text = JSON.stringify(built === undefined ? null : built);
  return JSON.parse(m ? text.split('"appVersion":"' + VERSION + '"').join('"appVersion":"' + m[1] + '"') : text);
}

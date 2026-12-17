/**
 * The home headline with the walk-through's new way of being put away (tests/savingAndMovingTrue.test.js, item 6) put back
 * as it was, so the older "reads as before" checks can prove that nothing else in it moved: a walk-through headline is now
 * marked `walk` and its ✕ puts it away for good in the plan's tasks, where before the ✕ only hid the banner for the visit.
 * The words, the button and what it opens are unchanged. Every plan is made up.
 *
 *   bannerAsBefore(banner)   the headline as it read before, from the headline as it reads now
 */
export function bannerAsBefore(b) {
  if (!b || typeof b !== 'object' || !b.walk) return b;
  const { walk, dismiss, ...rest } = b;
  const out = {};
  for (const [k, v] of Object.entries(rest)) { out[k] = v; if (k === 'action') out.dismiss = { kind: 'banner' }; }
  return out;
}

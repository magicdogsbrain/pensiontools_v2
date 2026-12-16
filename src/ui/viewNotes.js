/**
 * The notes the retired question pages (the "simple view", /v7/, until 7.32.0) and the old choice of view left in this
 * browser. The site no longer has two views, so nothing reads or writes a choice of view any more; these notes are taken
 * away when the planner's page loads, so none is left behind. Only the browser's own notes: the choice an account once
 * saved in its settings (users/{uid}/profile/settings `view`) is left as it is, never read, and goes with the account.
 *
 *   OLD_VIEW_NOTES      { local: [...], session: [...] }: the keys, by storage
 *     local     'pt_v7_signed_in' (someone signed in here), 'pt_view' (the copy of the choice of view), 'pt_view_asked'
 *               (the "Not now" of a strip retired in 7.11.1)
 *     session   'pt_view_switch' (the one-shot note of a press between the views), 'pt_v7_place' and 'pt_v7_return' (the
 *               question pages' place in this tab), 'pt_v7_draft' (what was typed on the question pages, in this tab),
 *               'pt_guest_offer_declined' (the question pages' "No, leave them here")
 *   clearOldViewNotes(local, session)   removes them; a browser that refuses its storage is left as it is
 */
export const OLD_VIEW_NOTES = Object.freeze({
  local: Object.freeze(['pt_v7_signed_in', 'pt_view', 'pt_view_asked']),
  session: Object.freeze(['pt_view_switch', 'pt_v7_place', 'pt_v7_return', 'pt_v7_draft', 'pt_guest_offer_declined'])
});

function storageOf(name) {
  try { return typeof globalThis[name] !== 'undefined' ? globalThis[name] : null; } catch (e) { return null; }
}

export function clearOldViewNotes(local = storageOf('localStorage'), session = storageOf('sessionStorage')) {
  for (const [store, keys] of [[local, OLD_VIEW_NOTES.local], [session, OLD_VIEW_NOTES.session]]) {
    if (!store) continue;
    for (const key of keys) {
      try { if (store.getItem(key) !== null) store.removeItem(key); } catch (e) { /* private mode */ }
    }
  }
}

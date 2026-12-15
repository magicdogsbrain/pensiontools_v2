/**
 * A file saved on the person's own computer (moved here from src/v7/effects/download.js in 7.25.0, so both views save a file
 * the same way): a Blob and an anchor, the object URL let go once the browser has it. Nothing leaves the page.
 *   saveFile(win, name, text, type?)   true when the browser was handed the file
 */
/** `type`: the file's media type (a plan's JSON by default). */
export function saveFile(win, name, text, type = 'application/json') {
  try {
    if (!win || typeof win.Blob !== 'function' || !win.URL || typeof win.URL.createObjectURL !== 'function' || !win.document) return false;
    const blob = new win.Blob([text], { type });
    const url = win.URL.createObjectURL(blob);
    const a = win.document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    (win.document.body || win.document.documentElement).appendChild(a);
    a.click();
    a.remove();
    if (typeof win.setTimeout === 'function') win.setTimeout(() => { try { win.URL.revokeObjectURL(url); } catch { /* gone already */ } }, 1000);
    else { try { win.URL.revokeObjectURL(url); } catch { /* gone already */ } }
    return true;
  } catch {
    return false;
  }
}


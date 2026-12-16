/**
 * "Download everything (JSON)" in the planner's plan menu and the phone's menu: one file on the person's own computer with
 * every plan in the account and the account's settings document (services/PlanExport.js everythingJson). A read through the
 * existing repositories: nothing is sent anywhere and nothing is written.
 *   installDownloadEverything(win, { loadAllScenarios, loadUserProfile, saveFile, version, now, toast })
 *     sets win.downloadEverything(); returns it (for tests)
 */
import { everythingFileName, everythingJson } from '../services/PlanExport.js';

export function installDownloadEverything(win, { loadAllScenarios, loadUserProfile, saveFile, version, now, toast }) {
  const say = (m, t, d) => { try { if (typeof toast === 'function') toast(m, t, d); } catch { /* no toast */ } };
  async function downloadEverything() {
    try {
      const dd = win.document && win.document.getElementById('scenarioDropdown'); if (dd) dd.classList.remove('open');
      const plans = await loadAllScenarios();
      if (!Array.isArray(plans) || !plans.length) { say('There is no plan to download yet.', 'warning'); return false; }
      let profile = null; try { profile = await loadUserProfile(); } catch { profile = null; }
      const day = now();
      const name = everythingFileName(day);
      if (!saveFile(win, name, everythingJson(plans, profile, { version, now: day }))) { say('Could not download your plans.', 'error'); return false; }
      say('Saved ' + name + ' to your downloads. It contains every plan\'s figures — keep it private.', 'success', 6000);
      return true;
    } catch (e) {
      say('Could not download your plans: ' + (e && e.message ? e.message : 'the plans could not be read'), 'error');
      return false;
    }
  }
  win.downloadEverything = downloadEverything;
  return downloadEverything;
}

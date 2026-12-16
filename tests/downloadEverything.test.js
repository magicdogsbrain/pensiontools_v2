/**
 * "Download everything (JSON)" in the planner: one file with every plan in the account and the account's settings
 * document, identity fields removed (services/PlanExport.js everythingJson; the browser part src/ui/downloadEverything.js).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { everythingFileName, everythingJson, EVERYTHING_FILE_PREFIX } from '../src/services/PlanExport.js';
import { installDownloadEverything } from '../src/ui/downloadEverything.js';

const DAY = new Date(2031, 3, 7, 15, 30, 0);
const plans = [
  { id: 'p1', name: 'Alex retires', uid: 'u-1', stressTool: { settings: { pot: 250000 } }, email: 'alex@example.test' },
  { id: 'p2', name: 'Alex works on', stressTool: { settings: { pot: 260000, owner: { userId: 'u-1', keep: true } } } }
];
const profile = { lastSeenVersion: '7.32.0', lastLocation: { scenarioId: 'p1', tab: 'review' }, view: 'full', uid: 'u-1' };

describe('everythingJson: the one file', () => {
  const file = JSON.parse(everythingJson(plans, profile, { version: '7.33.0', now: DAY }));
  it('says what it is, which version wrote it and when', () => {
    expect(file.app).toBe('PensionTools');
    expect(file.version).toBe('7.33.0');
    expect(file.exportedAt).toBe(DAY.toISOString());
  });
  it('holds every plan as stored, in order, with no account identity at any depth', () => {
    expect(file.plans.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(file.plans[0].stressTool.settings.pot).toBe(250000);
    expect(file.plans[1].stressTool.settings.owner).toEqual({ keep: true });
    expect(JSON.stringify(file)).not.toMatch(/u-1|alex@example\.test/);
  });
  it('holds the settings document, a saved choice of view included, identity removed', () => {
    expect(file.profile).toEqual({ lastSeenVersion: '7.32.0', lastLocation: { scenarioId: 'p1', tab: 'review' }, view: 'full' });
  });
  it('no settings document: profile is null; no plans: an empty list', () => {
    const f = JSON.parse(everythingJson(null, null, { version: '7.33.0', now: DAY }));
    expect(f.plans).toEqual([]);
    expect(f.profile).toBeNull();
  });
  it('is named for the local day', () => {
    expect(everythingFileName(DAY)).toBe(EVERYTHING_FILE_PREFIX + '2031-04-07.json');
    expect(EVERYTHING_FILE_PREFIX).toBe('pensiontools-everything-');
  });
});

describe('installDownloadEverything: the control', () => {
  function rig({ list = plans, prof = profile, saved = true, failRead = false } = {}) {
    const said = []; const files = [];
    const win = { document: { getElementById: () => null } };
    const run = installDownloadEverything(win, {
      loadAllScenarios: async () => { if (failRead) throw new Error('offline'); return list; },
      loadUserProfile: async () => prof,
      saveFile: (w, name, text) => { files.push({ name, text }); return saved; },
      version: '7.33.0', now: () => DAY,
      toast: (m, t) => said.push([t, m])
    });
    return { win, run, said, files };
  }
  it('is put on the window for the menus to call', () => {
    const r = rig();
    expect(r.win.downloadEverything).toBe(r.run);
  });
  it('saves one file with both plans and the settings, and says so', async () => {
    const r = rig();
    expect(await r.run()).toBe(true);
    expect(r.files).toHaveLength(1);
    expect(r.files[0].name).toBe('pensiontools-everything-2031-04-07.json');
    const f = JSON.parse(r.files[0].text);
    expect(f.plans).toHaveLength(2);
    expect(f.profile.lastSeenVersion).toBe('7.32.0');
    expect(r.said[0][0]).toBe('success');
  });
  it('no plans: nothing saved, said plainly', async () => {
    const r = rig({ list: [] });
    expect(await r.run()).toBe(false);
    expect(r.files).toHaveLength(0);
    expect(r.said[0][0]).toBe('warning');
  });
  it('a read refused: nothing saved, an error said', async () => {
    const r = rig({ failRead: true });
    expect(await r.run()).toBe(false);
    expect(r.files).toHaveLength(0);
    expect(r.said[0][0]).toBe('error');
  });
  it('a browser that will not take the file: an error said', async () => {
    const r = rig({ saved: false });
    expect(await r.run()).toBe(false);
    expect(r.said[0][0]).toBe('error');
  });
});

describe('the planner offers it', () => {
  const html = readFileSync(resolve(__dirname, '..', 'index.html'), 'utf8');
  it('in the plan menu beside "Download this plan (JSON)", and in the phone menu', () => {
    expect(html).toMatch(/id="everythingExportBtn"[^>]*data-on-click="downloadEverything\(\)">Download everything \(JSON\)</);
    expect(html).toMatch(/downloadEverything\(\);">&#11015; Download everything \(JSON\)</);
  });
  it('installed once', () => {
    expect(html.match(/installDownloadEverything\(window,/g)).toHaveLength(1);
  });
});

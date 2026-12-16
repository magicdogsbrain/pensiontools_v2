/**
 * One view (the question pages at /v7/ retired after 7.32.0): nothing reads or writes a choice of view any more. The notes
 * the question pages and the old choice of view left in this browser go as the planner's page loads (src/ui/viewNotes.js
 * clearOldViewNotes); every other item in the browser stays. The choice an account once saved in its settings document
 * (profile `view`) is never read and never written, and is not deleted either: it goes with the account.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const firebase = vi.hoisted(() => ({ signOut: null }));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: () => () => {},
  GoogleAuthProvider: class {},
  createUserWithEmailAndPassword: vi.fn(), signInWithEmailAndPassword: vi.fn(), signInWithPopup: vi.fn(),
  signOut: (...a) => firebase.signOut(...a),
  sendPasswordResetEmail: vi.fn(), sendEmailVerification: vi.fn(), updateProfile: vi.fn(), deleteUser: vi.fn()
}));
vi.mock('../src/firebase/config.js', () => ({ auth: {}, db: {}, app: null, default: {}, isFirebaseConfigured: () => true }));

import { OLD_VIEW_NOTES, clearOldViewNotes } from '../src/ui/viewNotes.js';
import * as AuthService from '../src/firebase/AuthService.js';

const ROOT = process.cwd();
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

/** A storage stand-in that counts every write. */
function counting(start = {}) {
  const map = new Map(Object.entries(start));
  const writes = [];
  return {
    map, writes,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { writes.push(['set', k]); map.set(k, String(v)); },
    removeItem: (k) => { writes.push(['remove', k]); map.delete(k); }
  };
}
const all = (st) => Object.fromEntries(st.map);

const OTHERS_LOCAL = { pt_lastActivity: '1', pt_lastSeenVersion: '7.10.0', pt_guest_minutes: '12', pt_v7_plan_seed: '{}' };
const OTHERS_SESSION = { pt_guest_scenarios: '[]', pt_open_place: '{}', pt_v7_plan_receipt: '{}' };

describe('the old notes', () => {
  it('are the question pages\' and the old choice of view\'s own keys, by storage', () => {
    expect(OLD_VIEW_NOTES).toEqual({
      local: ['pt_v7_signed_in', 'pt_view', 'pt_view_asked'],
      session: ['pt_view_switch', 'pt_v7_place', 'pt_v7_return', 'pt_v7_draft', 'pt_guest_offer_declined']
    });
    expect(Object.isFrozen(OLD_VIEW_NOTES) && Object.isFrozen(OLD_VIEW_NOTES.local) && Object.isFrozen(OLD_VIEW_NOTES.session)).toBe(true);
  });

  it('clearOldViewNotes removes them and nothing else', () => {
    const local = counting({ pt_v7_signed_in: '1', pt_view: 'full', pt_view_asked: '1', ...OTHERS_LOCAL });
    const session = counting({ pt_view_switch: 'full', pt_v7_place: '{}', pt_v7_return: '{}', pt_v7_draft: '{}', pt_guest_offer_declined: '1', ...OTHERS_SESSION });
    clearOldViewNotes(local, session);
    expect(all(local)).toEqual(OTHERS_LOCAL);
    expect(all(session)).toEqual(OTHERS_SESSION);
    expect(local.writes.every(([w]) => w === 'remove') && session.writes.every(([w]) => w === 'remove')).toBe(true);
  });

  it('a browser that holds none writes nothing', () => {
    const local = counting(OTHERS_LOCAL);
    const session = counting(OTHERS_SESSION);
    clearOldViewNotes(local, session);
    expect(local.writes).toEqual([]);
    expect(session.writes).toEqual([]);
  });

  it('a storage that refuses, or none: nothing breaks', () => {
    const refusing = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } };
    expect(() => clearOldViewNotes(refusing, refusing)).not.toThrow();
    expect(() => clearOldViewNotes(null, null)).not.toThrow();
  });

  it('the page\'s own storage by default', () => {
    localStorage.setItem('pt_view', 'full'); localStorage.setItem('pt_lastActivity', '1');
    sessionStorage.setItem('pt_view_switch', 'simple'); sessionStorage.setItem('pt_guest_scenarios', '[]');
    clearOldViewNotes();
    expect(localStorage.getItem('pt_view')).toBe(null);
    expect(localStorage.getItem('pt_lastActivity')).toBe('1');
    expect(sessionStorage.getItem('pt_view_switch')).toBe(null);
    expect(sessionStorage.getItem('pt_guest_scenarios')).toBe('[]');
  });
});

describe('the planner\'s page', () => {
  it('takes the old notes away as it loads, and names none of their keys itself', () => {
    const html = read('index.html');
    expect(html).toContain("import { clearOldViewNotes } from './src/ui/viewNotes.js'; clearOldViewNotes();");
    for (const key of [...OLD_VIEW_NOTES.local, ...OLD_VIEW_NOTES.session]) expect(html).not.toContain("'" + key + "'");
  });

  it('reads the settings once per sign-in and never reads or writes the choice of view', () => {
    const html = read('index.html');
    expect((html.match(/loadUserProfile\(\)/g) || []).length).toBe(1);
    expect(html).not.toMatch(/saveUserProfile\(\{\s*view\b/);
    expect(html).not.toMatch(/\.view\s*===\s*'(simple|full)'/);
  });
});

describe('sign-in and sign-out', () => {
  beforeEach(() => { localStorage.clear(); });

  it('the sign-out signs out and touches nothing in the browser\'s storage', async () => {
    localStorage.setItem('pt_lastActivity', '1');
    firebase.signOut = vi.fn(async () => {});
    await AuthService.logOut();
    expect(firebase.signOut).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('pt_lastActivity')).toBe('1');
  });

  it('nothing at sign-in follows a choice of view any more', () => {
    expect(AuthService.viewNotesAtSignIn).toBe(undefined);
    expect(read('src/firebase/AuthService.js')).not.toMatch(/viewNotes|viewSwitch|ViewChoice/);
  });
});

describe('no code reads or writes a choice of view', () => {
  const files = [];
  const walk = (dir) => { for (const name of readdirSync(join(ROOT, dir))) { const p = dir + '/' + name; if (statSync(join(ROOT, p)).isDirectory()) walk(p); else if (/\.(js|jsx|mjs)$/.test(name)) files.push(p); } };
  walk('src');

  it('the modules that held the choice and the press between views are gone', () => {
    expect(files).not.toContain('src/services/ViewChoice.js');
    expect(files).not.toContain('src/ui/viewSwitch.js');
  });

  it('no module names them, nor writes a `view` into the settings document', () => {
    for (const f of [...files, 'index.html']) {
      const text = read(f);
      expect(text, f).not.toMatch(/from ['"][^'"]*(ViewChoice|viewSwitch)\.js['"]/);
      expect(text, f).not.toMatch(/saveUserProfile\(\{[^}]*\bview\s*:/);
    }
  });
});

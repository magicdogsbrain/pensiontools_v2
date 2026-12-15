/**
 * The words of "Bring your plans up to date" (7.25.0), for both views: the full view's page (src/ui/upToDatePage.js) and the
 * simple view's screen (src/v7/screens/UpToDateScreen.jsx) draw the reading of src/storage/upToDate.js with them. Tell, never instruct; plain words; nothing about how plans are
 * stored; no "tab" (the simple view has none).
 */
export const UP_TO_DATE = Object.freeze({
  title: 'Bring your plans up to date',
  lead: (n) => (n === 1 ? 'The planner has changed since this plan was last saved.' : 'The planner has changed since these plans were last saved.'),
  why: 'Some of what each plan is tested with was worked out again every time it was opened: from the day it was made, from settings it never saved, from a saved list of investments. Bringing a plan up to date writes those values into the plan, as they are today.',
  noMove: 'No figure moves. Each plan is tested and read exactly as it is now, and its recorded months stay as they are.',
  writesFor: (name) => 'What will be written into ' + name,
  nothingFor: 'Nothing it is tested with changes: it is marked as up to date.',
  cannotHead: 'Cannot be brought up to date',
  cannot: (name, why) => name + ': ' + why,
  whyRead: 'something in it, as saved, cannot be read the way the planner reads plans today, so nothing will be written to it. It is left exactly as it was saved and opens as it does now.',
  whyWrite: 'it could not be saved just now, so nothing was written to it. It is left exactly as it was saved, and this page comes back the next time you sign in.',
  whyRefused: 'what would have been written was not exactly what bringing it up to date writes, so nothing was written to it. It is left exactly as it was saved and opens as it does now.',
  until: 'Until then these plans cannot be opened or changed. Nothing is written until you press the button.',
  downloadNote: 'You can keep a copy first: one file, with each plan exactly as it is saved now. Downloading changes nothing.',
  download: 'Download these plans as they are',
  downloaded: (file) => 'Saved on this device as ' + file + '.',
  downloadFailed: 'The file could not be saved on this device.',
  press: 'Bring my plans up to date',
  pressing: 'Bringing your plans up to date…',
  done: (n) => (n === 1 ? 'Your plan is up to date.' : 'Your plans are up to date.'),
  partDone: 'The rest are up to date.',
  carryOn: 'Carry on',
  readFailed: 'Your plans could not be read just now, so nothing was written. This page stays until they can be.'
});

/** Why a plan was left as stored (storage/upToDate.js upToDateResultOf `problem`), in the person's terms. */
export const whyOf = (problem) => (problem === 'write' ? UP_TO_DATE.whyWrite : problem === 'refused' ? UP_TO_DATE.whyRefused : UP_TO_DATE.whyRead);

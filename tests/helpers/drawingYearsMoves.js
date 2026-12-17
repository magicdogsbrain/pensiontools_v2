/**
 * The Review pages the slow identity checks name as moving with the words put right in the drawing years (F2, F5, F6, F9:
 * tests/drawingYearsTrue.test.js) and the State Pension's day (F1c: tests/statePensionTrue.test.js), each with why. Every other page they read stays exactly as it was. Every plan is made up.
 */
const F2 = 'the Review says which figure of the month this tax year was set up at is from the pension before tax and which after tax';
const F5 = 'the life line says the stop at the age on the last day of the month work stopped';
const F6 = 'the life line says the final-salary pension with its age, and as paid since then once its year has begun';
const F9 = '"What has changed" names the months a taking is counted over';
const both = F2 + '; and ' + F9;
// (F1c, tests/statePensionTrue.test.js) a State Pension with no date saved and an age the plan was given: counted from the day
// the plan's count of the person's age reaches it, not from 6 April, and said with that day and where the age comes from
const F1C = 'the State Pension (no date saved, an age given) is counted from the day the plan\'s count of the person\'s age reaches it, and the page says that day and where the age comes from';

export const PUT_RIGHT = Object.freeze({
  'corpus 04-buckets-running.json (own)': both,
  'corpus 06-pre-6.4-no-timing.json (own)': both,
  'corpus 08-dotted-keys.json (full-il-gilt)': both,
  'corpus 08-dotted-keys.json (gilt-rotation)': both,
  'corpus 08-dotted-keys.json (own)': both,
  'corpus 20-locked-start-after-stop.json (own)': both,
  'stored locked-before-charges.json (own)': both,
  'stored locked-ladder-before-kept-yield.json (own)': both,
  'stored locked-with-months.json (own)': both,
  'Pat, shares recorded': both,
  'corpus 18-moved-to-new-plan.json (own)': F9,
  'corpus 19-back-to-work.json (own)': F9,
  'stored closed.json (own)': F9,
  'corpus 12-lumpy-db-gia.json (own)': F5,
  'stored saved-list.json (own)': F5,
  'walk households-a.json finalsalary 0 (full-il-gilt)': F6,
  'walk households-a.json finalsalary 0 (gilt-rotation)': F6,
  'walk households-a.json finalsalary 0 (own)': F6,
  'walk households-a.json home 0 (full-il-gilt)': F6,
  'walk households-a.json home 0 (gilt-rotation)': F6,
  'walk households-a.json home 0 (own)': F6,
  'corpus 11-guest-demo.json (full-il-gilt)': F1C,
  'corpus 11-guest-demo.json (gilt-rotation)': F1C,
  'corpus 11-guest-demo.json (own)': F1C
});

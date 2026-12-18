/**
 * (7.36.0) The sentences that now tell where they asked, put back as they were said, for the identity tests written before
 * (every string in a value, deep): "Enter this month's values in the Decision tool to compare.", "Add … under What you hold,
 * to compare.", "…: enter this month's values in the Decision tool for a closer reading." and the Saving tab's two; and the
 * Review's new line on what its income step counts, taken out. Their new words are held by the tests of the pages that say
 * them (tests/whereAmIBand.test.js, tests/saverLock.test.js, tests/reviewStepAll.test.js).
 * Not a test file.
 */
const BACK = [
  [/\. This month's values, entered in the Decision tool, would give a closer reading\./g, ': enter this month\'s values in the Decision tool for a closer reading.'],
  [/You can enter this month's values in the Decision tool, and the pot is set against it then\./g, 'Enter this month\'s values in the Decision tool to compare.'],
  [/or you can list what you hold, diversifiers included, under What you hold, and the pot is set against it then\./g, 'or you can list what you hold, diversifiers included, under What you hold, to compare.'],
  [/You can add ([^.]*?) under What you hold, and the pot is set against it then\./g, 'Add $1 under What you hold, to compare.'],
  [/You can record this month's pot on the Saving tab, and it is set against the path then\./g, 'Record this month\'s pot on the Saving tab to compare.'],
  [/You can add your ISA to the monthly record on the Saving tab, and the pot is set against the path then\./g, 'Add your ISA to the monthly record on the Saving tab to compare.'],
  // the Review's line on what its income step counts, which was not said (tests/reviewStepAll.test.js holds it)
  [/ The income step counts all your income together: your pension with the State Pension and any other income\. History and (?:Monthly Entry|This period) say the month from your pension alone\./g, '']
];

export function toldAsBefore(value) {
  if (typeof value === 'string') return BACK.reduce((s, [re, to]) => s.replace(re, to), value);
  if (Array.isArray(value)) return value.map(toldAsBefore);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toldAsBefore(v)]));
  return value;
}

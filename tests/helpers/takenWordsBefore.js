/**
 * (7.32.0, the Decision tool's figures) The Review's line of what was taken this tax year, written back in the words it had
 * before, for the page identity tests that hold every other word of a page to an earlier release. 7.32.0 says the figure under
 * its one label ("Income this tax year before tax", src/reading/takenThisYear.js) with what it is made of; the figure itself,
 * and every other word of the page, are unchanged and still checked. Only that one sentence is rewritten:
 *   "… you have recorded 3 months. Income this tax year before tax: £8,500, all from your pots, the same as …"
 *   → "… you have recorded 3 months: £8,500 taken before tax, the same as …"
 * Every person and figure is made up.
 */
const NEW = /you have recorded (\d+ months?)\. Income this tax year before tax: (£[\d,]+)(?: \(£[\d,]+ from your pots and £[\d,]+ of other income\)|, all from your pots|, all of it other income)?([,.])/g;

export const takenWordsBefore = (text) => String(text).replace(NEW, (m, n, fig, end) => 'you have recorded ' + n + ': ' + fig + ' taken before tax' + end);

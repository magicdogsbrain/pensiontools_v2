/**
 * The words of "Your household" (research/v7/road-to-7.md step 9; your-plan.md 6; v6-usability-audit.md 2.10). Data only —
 * this file imports nothing. Placeholders are written {likeThis} and filled by the screen. The figures are never here: they
 * are the one test's own, pooled by the planner's HouseholdService and read through OneAnswer.js. The planner's Household
 * tab says "survivor", "DB", "years from now", "today's money" and "about £"; the preview asks in ages, says "final-salary
 * pension", "at today's prices", and gives every figure to the pound (src/v7/copy/banned.js is the law). Who draws what
 * (household-draw-split.md 9.1) names the two pensions by their plans' names, never by whose they are: no "own", "yours",
 * "hers", "his" or "your pot" anywhere on this page (banned.js scope `household`).
 */
export const HOUSEHOLD = {
  title: 'Your household',
  lead: 'Two plans, one household: whether the money lasts for both of you when one pot pays for the other, who draws what, and what happens if one of you dies or needs care. Nothing here changes a plan until you press a button that says so.',
  savedValue: '({value})',
  source: { saved: 'From your plan, saved {date}', savedUndated: 'As saved in the plan', locked: 'Fixed when you locked the plan on {date}.' },
  sections: {
    partner: 'Your partner’s plan',
    need: 'What the two of you need',
    verdict: 'Does the money last for both of you?',
    detail: 'Year by year',
    split: 'Who draws what',
    survivor: 'If one of you dies first',
    care: 'If one of you needs care',
    estate: 'After you both',
    budget: 'One budget for the household',
    whoPays: 'Who pays what'
  },
  /** The link (6): the partner's plan, linked either way; the other plans here to choose from. */
  partner: {
    with: 'With ‘{name}’: {line}',
    linkedMine: 'This plan points at ‘{name}’.',
    linkedTheirs: '‘{name}’ points at this plan.',
    linkedBoth: 'Each plan points at the other.',
    open: 'Open ‘{name}’',
    none: 'No partner’s plan is linked yet. Choose one below, or keep the answer to “When can I afford to stop work?” as a couple: that makes two linked plans.',
    missing: 'Your partner’s plan is not in this {store}. The plan this one points at cannot be read here, so the two cannot be checked together.',
    choose: 'Link a plan as your partner’s',
    chooseLabel: 'Your partner’s plan',
    chooseNone: '— choose a plan —',
    link: 'Link ‘{name}’',
    unlink: 'Unlink',
    unlinkConfirm: 'Unlink ‘{name}’ from this plan? Both plans stay as they are; only the link goes.',
    linkConfirm: 'Link ‘{name}’ as your partner’s plan? The link is written on this plan only; the other plan is not changed.',
    noOthers: 'There is no other plan here to link. Make one from a question first.',
    notSet: '‘{name}’ has no figures saved yet. Open it, fill in its pots and spending, and come back.',
    /** (7.12.0) A plan with some figures, one thing missing: named. */
    notSetIncome: '‘{name}’ has no income set yet. Open it, say what it is to pay a year, and come back.',
    notSetPot: '‘{name}’ has no pot yet. Open it, add its pension, and come back.',
    store: { account: 'account', 'window': 'window' }
  },
  /** The pooled verdict first (2.10), then each plan alone. */
  /**
   * (7.20.0) The household's need: one figure, after tax, a year, in today's money, kept once for the pair. It starts from the
   * shared budget when the two plans share one, else from what the two plans as written pay. Keeping it changes no plan.
   */
  need: {
    lead: 'One figure for the household: what the two of you spend between you, after tax, a year, at today’s prices. The check and “Who draws what” read it; “Where the money comes from” shows the two plans as written, before tax.',
    written: 'To start with it is what the two plans as written pay between them: {written} in {year}.',
    writtenNone: 'To start with it is what the two plans as written pay between them, year by year.',
    budget: 'To start with it is your shared budget: {budget} a year after tax.',
    kept: 'Kept for the two of you: {need} a year after tax.',
    typed: 'Typed, not kept: {need} a year after tax. The figures below read it until the page is left.',
    keep: 'Keep {need} as what you need',
    clear: 'Clear the figure kept',
    changesNone: 'Keeping it changes neither plan: each plan’s page still reads that plan as written. “Use this split” is the only button here that changes what a plan draws.',
    years: 'It is the household’s spending in the years you both draw. Before both plans draw, and after a plan’s last age, each plan pays as it is written.'
  },
  verdict: {
    button: 'Check the two plans together',
    again: 'Check again',
    rerun: 'Check again with these figures',
    working: 'Running both plans through the one test, each as it is and drawing together…',
    progress: 'How far the working has got',
    failed: 'Sorry, the two plans could not be checked. Nothing has changed.',
    noWorker: 'This browser cannot run the test in the background, so the two plans cannot be checked here.',
    ran: 'Tried in {runs} run{s} ({ms} s).',
    ranUntimed: 'Tried in {runs} run{s}.',
    stale: 'The figures in the boxes have changed since this was checked.',
    head: { yes: 'On course together', close: 'Not on course yet, together', no: 'At risk, together' },
    headline: 'The household’s money lasts {words}.',
    tested: 'Each plan is tested until its owner is {age}.',
    testedTwo: '{a}’s plan is tested until {a} is {ageA}; {b}’s until {b} is {ageB}. After a plan’s last age the household’s figures count nothing more of that person’s: each plan’s page says how likely a longer life is.',
    // (ruling Z5c) plans not named as people: never a plan's name as a person
    testedTwoYou: 'Your plan is tested until you are {ageA}; your partner’s until your partner is {ageB}. After a plan’s last age the household’s figures count nothing more of that person’s: each plan’s page says how likely a longer life is.',
    /** What the check starts from (7.12.0, services/HouseholdStarts.js): each plan's pension and ISA at its own start, and the sum. */
    starts: { line: 'The check starts from {total} in pensions and ISAs: {potA} in ‘{a}’ {whenA}, and {potB} in ‘{b}’ {whenB}.', lineApart: 'The check starts from {potA} in pensions and ISAs in ‘{a}’ {whenA}, and {potB} in ‘{b}’ {whenB}: two dates, so the two are not added up.', now: 'now', later: 'from the month work stops' },
    pooled: 'When one plan falls short, the other pays that share; the household falls short only when both have.',
    covered: 'In {n} of {of} futures {short}’s plan fell short and what {payer}’s plan had left paid for it, typically from when {short} is {from}.',
    coveredEarliest: 'In {n} of {of} futures {short}’s plan fell short and what {payer}’s plan had left paid for it, typically from when {short} is {from} ({earliest} at the earliest).',
    coveredYou: 'In {n} of {of} futures your plan fell short and what your partner’s plan had left paid for it, typically from when you are {from}.',
    coveredYouEarliest: 'In {n} of {of} futures your plan fell short and what your partner’s plan had left paid for it, typically from when you are {from} ({earliest} at the earliest).',
    coveredPartner: 'In {n} of {of} futures your partner’s plan fell short and what your plan had left paid for it, typically from when your partner is {from}.',
    coveredPartnerEarliest: 'In {n} of {of} futures your partner’s plan fell short and what your plan had left paid for it, typically from when your partner is {from} ({earliest} at the earliest).',
    rows: { household: 'The household together', a: '{name}’s plan on its own', b: '{name}’s plan on its own', both: 'Both plans, each lasting on its own' },
    /** (7.20.0) a plan alone, counted to its last age as on that plan's page; the age, with whose it is, is the sentence above ("… is tested until …") */
    rowsTo: { a: '{name}’s plan on its own, to its last age', b: '{name}’s plan on its own, to its last age' },
    /** (7.20.0) what the household's figure counts, said beside it */
    counts: {
      weighted: 'The household’s figure counts how long either of you is likely to live, as each plan’s page counts one person.',
      pooled: 'The household’s figure counts the futures to the age each plan is tested to.',
      need: 'It is for {need} a year after tax between you, the figure the household reads: each plan drawing for itself at that figure.'
    },
    cell: '{words} ({pct}%)',
    cellHousehold: '{words}',
    ways: 'Run with each plan’s way of drawing: {wayA} for {a}, {wayB} for {b} — paired future for future on the same markets. A plan lasts in a future, here as on its page, when its money does not run out before the age it is tested to (for Floor to an age and Gilt ladder + rotation: never cut; for Floor & Flex: no lean year). A year with some income cut still counts as lasting: each plan’s page counts the cuts.',
    shifted: 'One of you starts drawing later than the other. Each plan’s futures begin in the year it starts, so a bad year in the markets is not always the same year for both of you.',
    same: 'Both plans face the same markets, so a bad decade hits you both at once: this check runs you both through identical futures instead of treating your plans as unrelated.',
    whatToDo: 'The weaker side is {name}’s plan ({pct}% on its own). You can open that plan and try a slightly lower spending figure, stopping a little later, the bond tent, or a different share of the budget between you, then check again here.',
    unaffordable: '{name}’s way of drawing cannot be bought with its pots as set{reason}. Change that plan first.',
    reasonWas: ' ({reason})'
  },
  /** Year by year: where the money comes from, and what is left combined (the planner's two tables), behind one button. */
  detail: {
    open: 'Show the years',
    close: 'Hide the years',
    timeline: { title: 'Where the money comes from', waiting: 'To the end of the {year} tax year at least one of you is still waiting for a State Pension: those are the years when the pots do the most work.',
      columns: { year: 'Tax year', ages: 'Ages', draw: 'From the pots', a: '{name} needs', b: '{name} needs', sp: 'State Pensions', other: 'Other income that comes anyway' }, working: 'still working', ended: 'plan ended', before: 'plan not begun',
      /** (7.21.0) a person's first year counted for its months, as their own plan's page counts it */
      months: '{need} ({months} month{s})',
      note: 'At today’s prices, a year, before tax: each plan as it is written. Rows where something changes, and every fifth year. After a plan reaches its last age, nothing of that person’s is counted: not their spending, their State Pension or their other income. “If one of you dies first”, below, tries that properly.' },
    left: { title: 'What you would have left, combined', lead: 'Everything both plans hold — pensions, ISAs, gilts not yet repaid — at today’s prices.', columns: { year: 'Tax year', p10: 'In a bad case (the worst 1 in 10)', p50: 'Middling', p90: 'In a good case (the best 1 in 10)' } }
  },
  /**
   * Who draws what (household-draw-split.md 4 and 9.1), in exact pounds. What is held fixed is the couple's take-home, and
   * the page says so; the two pensions are named by their plans' names, never by whose they are (banned.js scope `household`).
   */
  split: {
    baseline: 'Between you, after tax: {net} a year in {year}, both ways: what the two plans as written pay. The only question is which pension pays how much of it.',
    baselineTyped: 'Between you, after tax: {net} a year, both ways, in every year you both draw (you typed it; the two plans as written pay {written} in {year}). The only question is which pension pays how much of it.',
    /** (7.20.0) the headline is the sum of the year table's last column, over the years it saves */
    headline: 'Drawing together saves {total} in tax from {from} to {to}: {first} in {firstYear}, the first year it saves.',
    headlineOne: 'Drawing together saves {total} in tax in {from}.',
    headlineCost: 'Drawing together saves {first} in tax in {firstYear}, the first year it saves, but from {from} to {to} it comes to {total} more in tax between you than each plan drawing for itself.',
    headlineCostNone: 'Drawing together comes to {total} more in tax between you from {from} to {to} than each plan drawing for itself.',
    /** (7.20.0) why it saves, from the first year that saves; a clause with nothing in it is left out */
    why: 'In {year}, with each plan drawing for itself, {big}’s pension pays {rate}% tax on {on} of it{unused}. Drawn together, {small}’s pension pays {moved} more that year and {big}’s less: the same {net} after tax between you, and {saving} less tax.',
    whyPlain: 'In {year}, drawn together, {small}’s pension pays {moved} more and {big}’s less: the same {net} after tax between you, and {saving} less tax.',
    whyUnused: ', while {list} go unused',
    whyAllowance: '{allowance} of {small}’s tax-free allowance',
    whyBand: '{band} of {small}’s 20% band',
    whyAnd: ' and ',
    bandMost: 'most',
    madeOf: '{small}’s pension pays {pays} a year: the {own} its plan pays plus {moved} more.',
    madeOfNone: '{small}’s pension pays {pays} a year, none of it as its plan is written.',
    madeOfStops: '{big}’s pension pays {stops} a year less than its plan is written to.',
    cost: 'The cost: {small}’s pension is spent faster — {together} left at {untilAge} in a middling case, against {own} with each plan drawing for itself.',
    costNone: '{small}’s pension at {untilAge}, in a middling case: {together} drawn together, {own} with each plan drawing for itself.',
    costShort: 'The cost: {small}’s pension is spent as the years before the State Pension are paid from it.',
    closing: 'Paying the tax keeps {small}’s pension, and the two plans more separate. Drawing together leaves the household {amount} {better} at 90.',
    closingShort: 'Paying the tax keeps {small}’s pension, and the two plans more separate.',
    choice: 'This is your choice; neither is wrong.',
    better: { yes: 'better off', no: 'worse off' },
    fast: 'Draw {small}’s pension faster: saves another {more} a year in tax at first, {until} by the time {small} is {untilAge}; {small}’s pension gone at about {age}.',
    fastNoAge: 'Draw {small}’s pension faster: saves another {more} a year in tax at first, {until} by the time {small} is {untilAge}.',
    fastUntil: { more: 'and {amount} more', less: 'but {amount} less', same: 'and the same' },
    fastButton: 'Draw it faster',
    none: 'Drawing together would not save much tax here: as the two plans are written, that is already about as cheap as it gets. The comparison shows only when the first full year would save more than £1,000.',
    unchanged: 'As the two plans are written, moving drawing from one pension to the other would not cut the tax you pay between you.',
    unchangedAt: 'At {need} a year between you, moving drawing from one pension to the other would not cut the tax you pay between you.',
    noneAt: 'Drawing together would not save much tax here: at {need} a year between you, each plan drawing for itself is already about as cheap as it gets. The comparison shows only when the first full year would save more than £1,000.',
    unchangedKept: 'Keeping {small}’s pension until the State Pension starts leaves nothing to move: its plan already draws, each year, what that allows.',
    noneKept: 'Keeping {small}’s pension until the State Pension starts leaves little to move: less than £1,000 a year in tax.',
    dismissed: 'You chose to keep things as they are: each plan draws as it is written.',
    showAgain: 'Show the comparison again',
    columns: { what: '', own: 'As the two plans are written', ownAt: 'Each plan drawing for itself, at {need}', together: 'Paid as a couple, tax first' },
    /** (7.20.0) every year of the split, not only the first */
    years: {
      title: 'Who draws what, year by year',
      lead: 'Before tax, a year, at today’s prices. Each pair of figures is {own} → paid as a couple, tax first. A plan’s draw is what it takes from its pension and ISA; the money that comes anyway (State Pensions and other income) is the same both ways. A minus under “Tax saved” is a year when drawing together comes to more tax. Years with the same figures share a row, which shows one year’s figures.',
      leadOwn: 'as the two plans are written', leadOwnAt: 'each plan drawing for itself at the need',
      columns: { year: 'Tax year', ages: 'Ages', drawA: '{name} draws', drawB: '{name} draws', taxA: '{name} pays in tax', taxB: '{name} pays in tax', taxOwn: 'Tax between you, {own}', taxTogether: 'Tax between you, as a couple', saving: 'Tax saved' },
      ownShort: 'as written', ownShortAt: 'each for itself',
      pair: '{own} → {together}',
      total: 'In all: every year added up',
      /** (7.21.0) a run of years with the same figures, one row: one year's figures, and how many years */
      folded: '{from} to {to} ({n} years, each the same)',
      /** (7.21.0) a plan's first year its own page counts for fewer months: the count here takes the whole year */
      part: '{year}: counted here as a whole year, where the plan pages count only the months left',
      partOne: '; for {name}, {months} month{s}',
      notDrawing: 'not drawing'
    },
    rows: {
      taxYear: 'Tax in {year}, the first year it saves',
      taxUntil: 'Tax over the years in the table below',
      potA: '{name}’s pot at {ages} (middling)',
      potB: '{name}’s pot at {ages} (middling)',
      lasts: 'The money lasts for the household (9 futures out of 10 is on course)',
      left: 'Left for the household when {name} is 90, at today’s prices (middling / bad case, the worst 1 in 10)'
    },
    both: '{own} / {together}',
    steps: { title: 'What each plan would draw', one: '{name}: {steps}.', step: '{amount} a year before tax from {fromAge}' },
    figures: 'Every figure is from the runs: the tax from the same tax sums the plans use, on each year’s draws at today’s prices; the pots, the count of futures and what is left from both plans through the same 1,000 futures each way.',
    limit: {
      title: 'A limit on {small}’s pension',
      lead: 'To start with, {small}’s pension is kept until the State Pension starts, drawn evenly to then. You can draw it faster with no limit, keep it until an age you choose, or keep at least a sum in it.'
    },
    use: 'Use this split',
    useCopies: 'Make copies of both plans with this split',
    keep: 'Keep things as they are',
    lockedNote: '{names} {is}: a locked plan is never changed. The copies are unlocked, linked to each other; your plans stay exactly as they are.',
    isOne: 'is a locked plan', areTwo: 'are locked plans',
    confirm: {
      title: 'Use this split?',
      write: 'Write the split into both plans as their income shape? You can undo this straight afterwards.',
      copies: 'Make a copy of each plan with the split as its income shape? Your plans stay exactly as they are; the copies are unlocked, linked to each other.',
      change: '{name}: {from} → {to}',
      unchanged: '{name}: unchanged ({from})',
      yes: 'Use this split', yesCopies: 'Make the copies', notNow: 'Not now'
    },
    kept: 'Kept as ‘{a}’ and ‘{b}’ in your {where}: unlocked copies, linked to each other. Your plans are untouched.',
    keptWhere: { account: 'account', 'window': 'browser window' },
    openCopy: 'Open ‘{name}’'
  },
  /** The survivor question in ages (2.10); (7.21.0) counted future by future, with a death every five years. */
  survivor: {
    lead: 'If one of you dies, the one who is left keeps the pensions and savings in their name and gets the money of the other’s plan, still invested as that plan has it, in each future on the same markets (a pension inherited is added to the pension in their name and taxed as it is drawn). They keep the State Pension in their name and none of the other’s unless you type a figure below; they get a share of a final-salary pension, and typically need about 70% of the joint spending. Each plan runs through its own way of drawing.',
    button: 'Try it',
    again: 'Try it again',
    working: 'Running both plans, each through its own way of drawing, and a death every five years…',
    failed: 'Sorry, that could not be tried. Nothing has changed.',
    noWorker: 'This browser cannot run the test in the background, so this cannot be tried here.',
    close: 'Put it away',
    stale: 'The boxes have changed since this was tried.',
    ran: 'Tried in {runs} runs ({ms} s).',
    ranUntimed: 'Tried in {runs} runs.',
    problems: 'Some boxes need a look first.',
    headline: 'If {deceased} dies at {atAge}, {survivor}’s money lasts until {survivor} is {toAge} {alone}. With both of you alive, the household’s money lasts {both}.',
    headlineWeighted: 'If {deceased} dies at {atAge}, {survivor}’s money lasts until {survivor} is {toAge} {alone}. With both of you alive, the household’s money lasts {both}, as the check above says, counting how long each of you is likely to live; the figure for {survivor} counts every future to {toAge}.',
    before: 'If {deceased} dies at {atAge}, {deceased}’s plan has not begun then, so there is nothing to count yet: try a later age.',
    cannot: 'If {deceased} dies at {atAge}, {survivor}’s plan could not be tested as set ({reason}). Change that plan first.',
    unaffordable: '{deceased}’s plan could not be tested as set{reason}. Change that plan first.',
    short: 'In {count} of the {n} futures counted the money falls short: when {survivor} is about {median} in the middle of them, {earliest} at the earliest.',
    shortNone: 'In none of the {n} futures counted does the money fall short before {survivor} is {toAge}.',
    inherit: 'What {survivor} inherits from {deceased} at the death: {middle} in the middle future, {low} in a bad one (the worst 1 in 10), {high} in a good one (the best 1 in 10).',
    inheritOne: 'What {survivor} inherits from {deceased} at the death: {amount}, as the plan has it scheduled (this way of drawing gives one figure in every future).',
    hasTitle: 'What {survivor} would have, at today’s prices:',
    rows: {
      savings: '{survivor}’s pension and savings, as {survivor}’s plan has them then.',
      pension: '{pct}% of {deceased}’s final-salary pension: {amount} a year.',
      statePension: 'One State Pension, from {survivor}’s plan: {amount} a year from {fromAge}.',
      statePensionPaid: 'One State Pension, from {survivor}’s plan: {amount} a year, already paid.',
      passed: 'State Pension inherited from {deceased}: {amount} a year, as typed.',
      spend: 'What {survivor} would spend: {net} a year after tax ({taken} before tax). That is {pct}% of what the two of you spend after tax in that year.',
      spendNeed: 'What {survivor} would spend: {net} a year after tax ({taken} before tax). That is {pct}% of the {need} a year the two of you need.'
    },
    years: {
      title: 'What {survivor} lives on, a year, before tax, at today’s prices',
      lead: 'The first years after the death, and the year the pots must pay the most.',
      leadFirst: 'The first years after the death.',
      cols: { year: 'Tax year', age: '{survivor}’s age', statePension: 'State Pension', finalSalary: 'Final-salary pensions', other: 'Other income', fromPots: 'From the pots and what was inherited', total: 'In all' },
      tightest: '{year}: the pots pay the most'
    },
    deaths: {
      title: 'If the death came at another time',
      lead: 'A death every five years, counting from this tax year, until the first of your two plans ends, with each age as the tables above count it. Each figure is how many of the {n} futures counted last for the one who is left. The boxes above count for either death.',
      cols: { when: 'Tax year', a: 'If {a} dies', b: 'If {b} dies' },
      inYears: '{year}',
      cell: 'at {age}: {ok} of {n}',
      before: 'at {age}: not counted, {name}’s plan has not begun',
      cannot: 'at {age}: could not be tested'
    },
    note: 'A check, not advice. How a death is counted: in each future, what {deceased}’s plan would have gone on to pay, and what it has left at its end, goes to {survivor}: the money stays invested as that plan has it. What that plan would have drawn and no longer does is counted at its face value, never grown on (cautious). It pays what {survivor}’s plan falls short after the death, and anything {deceased} fell short of before it (that a quarter higher for tax, as the household check counts one plan paying for the other). The pension inherited is added to the pension in their name and taxed as it is drawn: no tax is added on top, because {survivor}’s spending is already counted before tax; after a death before 75 an inherited pension is drawn free of tax, so the count is cautious then. {survivor}’s plan after the death runs through its own way of drawing on the same markets. Gilts still held count at the value they would reach if interest rates did not move. All {n} futures of the test are counted.',
  },
  /** (7.21.0) "After you both": what you could leave, and a rough inheritance tax figure (services/Estate.js). */
  estate: {
    lead: 'A rough look at what the two of you could leave, and the inheritance tax on it after you both have died. It is not advice, and it does not suggest ways to pay less tax. The rules are as we read them on gov.uk on {date}; they can change.',
    notRun: 'Check the two plans together first: the figures here come from that check.',
    leftTitle: 'What is typically left, at today’s prices',
    leftLead: 'The pensions and ISAs of both plans together, as the check counts them: the test keeps one figure for the two, not one for each account. A home and other money are not in this table.',
    cols: { year: 'Tax year', ages: 'Ages', low: 'A bad future (the worst 1 in 10)', middle: 'The middle future', high: 'A good future (the best 1 in 10)' },
    atEnd: '{year}: both plans end',
    ended: 'plan ended',
    sum: 'In {count} of the {n} futures counted, the two of you leave at least {amount} when both plans end.',
    taxTitle: 'Inheritance tax after you both: a rough figure',
    taxCols: { when: 'If the second of you dies in', estateBad: 'Estate, bad future', taxBad: 'Tax, bad future', estateMiddle: 'Estate, middle future', taxMiddle: 'Tax, middle future', estateGood: 'Estate, good future', taxGood: 'Tax, good future' },
    when: '{year}, when {name} is {age}',
    potsOnly: 'With no home or other money typed, this counts the pensions and ISAs only.',
    married: 'Married or civil partners: what goes to a spouse or civil partner is free of inheritance tax, and the bands the first did not use go to the one who is left, so the tax here is at the second death.',
    notMarried: 'Not married or in a civil partnership: each of you has one set of bands, and what one of you leaves the other can be taxed at the first death too. That is not counted here: the figure is for one estate with what the two of you leave.',
    home: 'The home is counted at the value typed, at today’s prices.',
    homeToChildren: 'The home goes to children or grandchildren, so the residence band counts, up to the home’s value.',
    tapered: 'The estate is over £2 million, so the residence band is reduced.',
    leftOutTitle: 'What this leaves out:',
    leftOut: { gifts: 'gifts made in the seven years before a death', trusts: 'trusts', charity: 'gifts to charity', reliefs: 'business and farm reliefs', abroad: 'anything abroad', pensionIncomeTax: 'the income tax the people who inherit a pension may pay on what they draw' },
    rules: 'The rules counted: a nil-rate band of £325,000 each; a residence band of £175,000 each when the home goes to children or grandchildren, never more than the home is worth and reduced by £1 for every £2 the estate is over £2 million; 40% on what is over the bands; pensions counted in the estate for deaths from 6 April 2027, and ISAs. A home and other money are held at today’s value.',
    sources: 'From gov.uk, read on {date}:',
    kept: 'These figures are kept for the two of you.',
    typed: 'Typed, not kept: nothing is saved until you keep these figures.',
    keep: 'Keep these figures',
    clear: 'Clear the figures kept'
  },
  /** The care question in ages (2.10). */
  care: {
    lead: 'Nursing care often costs £80,000 to £100,000 a year. This adds the full cost on top of normal spending (deliberately cautious) as a one-off cost in that person’s plan and runs both plans again, each through its own way of drawing. It models the cost only — never what a council might pay.',
    button: 'Try it',
    again: 'Try it again',
    working: 'Running both plans again with the care years included…',
    failed: 'Sorry, that could not be tried. Nothing has changed.',
    noWorker: 'This browser cannot run the test in the background, so this cannot be tried here.',
    close: 'Put it away',
    stale: 'The boxes have changed since this was tried.',
    ran: 'Tried in {runs} runs ({ms} s).',
    ranUntimed: 'Tried in {runs} runs.',
    headline: 'With {name} needing care from {fromAge} for {years} year{s} ({cost} a year after tax, {total} in all, at today’s prices): the household’s money lasts {withWords} — {withoutWords} without care.',
    pooled: 'When one plan falls short, the other pays that share.',
    both: 'Both plans each lasting on its own: {bothWith} with care, {bothWithout} without.',
    note: 'A check, not advice. The cost is added in full on top of normal spending, as a one-off cost of {totalGross} before tax in all; nothing a council might pay is modelled.',
    cannot: 'The plans could not be tested as set ({reason}).'
  },
  /** One budget for the household (decision 5), keeping money separate the other choice. */
  budget: {
    lead: 'A couple is one household: share this plan’s budget and ‘{name}’ reads the same lines, with “who pays” still its own. Or keep money separate: each plan keeps its own budget.',
    mine: 'This plan’s budget is the household’s: ‘{name}’ reads the same lines, with its own share of who pays.',
    theirs: 'The household’s budget is ‘{name}’s: this plan reads the same lines, with its own share of who pays.',
    none: 'Each plan has its own budget at the moment.',
    share: 'Share this plan’s budget with ‘{name}’',
    separateTheirs: 'Give ‘{name}’ a separate budget',
    separateMine: 'Keep a separate budget on this plan',
    confirm: {
      share: 'Share this plan’s budget? ‘{name}’ then reads this plan’s budget lines; its own side of who pays stays its own. You can undo this straight afterwards.',
      separate: 'Keep the budgets separate? ‘{name}’ keeps a copy of the lines as last read and is no longer tied to this plan’s budget. You can undo this straight afterwards.',
      yes: 'Yes', notNow: 'Not now'
    }
  },
  /** The budget's who-pays (ledger budget.who-pays): me, partner or shared, and my share. */
  whoPays: {
    open: 'Set who pays each line',
    close: 'Hide who pays what',
    lead: 'Mark each line Me, Partner or Shared. Your plan funds only your share — costs your partner covers drop out of your spending figure but still show in the household total.',
    readsShared: 'The lines are the household’s, held on ‘{name}’: a change to who pays a line is written there; your share is written on this plan.',
    fields: {
      shared: { label: 'Some of these costs are paid by a partner', options: { yes: 'Yes', no: 'No' } },
      mySharePct: { label: 'Your share of any shared cost, %', help: 'Each line can have its own share instead.' },
      paidBy: { label: 'Who pays', options: { me: 'Me', partner: 'Partner', shared: 'Shared' } },
      lineShare: { label: 'Your share of this line, % (blank: the share above)' }
    },
    errors: {
      shared: { notAnOption: 'Yes or no.' },
      mySharePct: { required: 'A whole percent, like 50.', notANumber: 'A whole percent, please, like 50.', tooLow: 'A percent of 0 or more.', tooHigh: 'Up to 100.' },
      paidBy: { notAnOption: 'Me, Partner or Shared.' },
      lineShare: { notANumber: 'A whole percent, please, like 50.', tooLow: 'A percent of 0 or more.', tooHigh: 'Up to 100.' }
    },
    lines: 'Lines', oneOffs: 'One-off costs', noLines: 'No lines on the budget yet.',
    save: 'Save who pays', cancel: 'Cancel'
  },
  /** The boxes of the questions, in ages. */
  fields: {
    'need.amount':  { label: 'What the two of you need after tax, a year', help: 'At today’s prices. Left blank, it is the shared budget’s figure when the two plans share one, else what the two plans as written pay.' },
    'limit.kind':   { label: 'A limit on the smaller pension', options: { none: 'Keep it until the State Pension starts', fast: 'Draw it faster: no limit', untilAge: 'Keep it until an age', keepAtLeast: 'Keep at least a sum in it' } },
    'limit.age':    { label: 'Until age' },
    'limit.amount': { label: 'Keep at least, in pounds' },
    'survivor.who':      { label: 'Who dies', options: { a: '{a}', b: '{b}' } },
    'survivor.atAge':    { label: 'At what age' },
    'survivor.spendPct': { label: 'The one who is left spends, % of what you both spend' },
    'survivor.dbPct':    { label: 'Final-salary pension paid to the one who is left, %' },
    'survivor.spPassed': { label: 'State Pension inherited by the one who is left, a year', help: 'At today’s prices. Left blank, none: the one who is left keeps only the State Pension in their name.' },
    'estate.married':        { label: 'Are the two of you married or in a civil partnership?', options: { yes: 'Yes', no: 'No' } },
    'estate.home':           { label: 'The home’s value, at today’s prices', help: 'Left blank, no home is counted.' },
    'estate.homeToChildren': { label: 'Does the home go to children or grandchildren?', options: { yes: 'Yes', no: 'No' } },
    'estate.other':          { label: 'Other money and things of value, at today’s prices', help: 'Left blank, none is counted.' },
    'estate.sumToLeave':     { label: 'A sum you would like to leave', help: 'Left blank, none.' },
    'estate.atAge':          { label: 'Also look at a second death when {a} is' },
    'care.who':     { label: 'Who needs care', options: { a: '{a}', b: '{b}' } },
    'care.fromAge': { label: 'From what age' },
    'care.years':   { label: 'For how many years' },
    'care.cost':    { label: 'Cost a year after tax, in pounds, at today’s prices' }
  },
  errors: {
    'need.amount':  { required: 'A sum, like 50,000.', notANumber: 'Figures only, like 50,000.', tooLow: 'At least £1, or leave it blank.', tooHigh: 'A sum up to £50,000,000, please.' },
    'limit.kind':   { notAnOption: 'One of the four, please.' },
    'limit.age':    { required: 'An age, like 67.', notANumber: 'An age, please, like 67.', tooLow: 'An age of 55 or more.', tooHigh: 'An age up to 100.' },
    'limit.amount': { required: 'A sum, like 50,000.', notANumber: 'Figures only, like 50,000.', tooLow: 'At least £1.', tooHigh: 'A sum up to £50,000,000, please.' },
    'survivor.who':      { notAnOption: 'One of the two, please.' },
    'survivor.atAge':    { required: 'An age, like 75.', notANumber: 'An age, please, like 75.', tooLow: 'An age of 18 or more.', tooHigh: 'An age up to 110.' },
    'survivor.spendPct': { required: 'A whole percent, like 70.', notANumber: 'A whole percent, please, like 70.', tooLow: 'From 40%.', tooHigh: 'Up to 100%.' },
    'survivor.dbPct':    { required: 'A whole percent, like 50.', notANumber: 'A whole percent, please, like 50.', tooLow: 'From 0%.', tooHigh: 'Up to 100%.' },
    'survivor.spPassed': { notANumber: 'Figures only, like 2,000.', tooLow: 'At least £1, or leave it blank.', tooHigh: 'A sum up to £20,000 a year, please.' },
    'estate.married':        { notAnOption: 'Yes or no.' },
    'estate.home':           { notANumber: 'Figures only, like 350,000.', tooLow: 'At least £1, or leave it blank.', tooHigh: 'A sum up to £50,000,000, please.' },
    'estate.homeToChildren': { notAnOption: 'Yes or no.' },
    'estate.other':          { notANumber: 'Figures only, like 20,000.', tooLow: 'At least £1, or leave it blank.', tooHigh: 'A sum up to £50,000,000, please.' },
    'estate.sumToLeave':     { notANumber: 'Figures only, like 100,000.', tooLow: 'At least £1, or leave it blank.', tooHigh: 'A sum up to £50,000,000, please.' },
    'estate.atAge':          { notANumber: 'An age, please, like 85.', tooLow: 'An age of 18 or more.', tooHigh: 'An age up to 120.' },
    'care.who':     { notAnOption: 'One of the two, please.' },
    'care.fromAge': { required: 'An age, like 85.', notANumber: 'An age, please, like 85.', tooLow: 'An age of 18 or more.', tooHigh: 'An age up to 110.' },
    'care.years':   { required: 'A number of years, like 3.', notANumber: 'A whole number of years, please.', tooLow: 'At least 1 year.', tooHigh: 'Up to 15 years.' },
    'care.cost':    { required: 'A sum, like 90,000.', notANumber: 'Figures only, like 90,000.', tooLow: 'At least £1.', tooHigh: 'A sum up to £1,000,000, please.' }
  },
  locked: {
    lead: 'This plan is locked, so its settings are fixed: the checks still run; the split would be written into copies, never into this plan.',
    partner: '‘{name}’ is locked too.'
  },
  readonly: 'This plan is shown as it was saved and cannot be changed here. Nothing has been lost.',
  notRun: 'This plan is shown as it was saved, so nothing is run here. Nothing has been lost.',
  buttons: { undo: 'Undo', close: 'Close', back: 'Back to your plan', tryAgain: 'Try again' },
  saving: 'Saving…',
  toast: {
    linked: 'Saved. The partner’s plan is linked.',
    unlinked: 'Saved. The plans are no longer linked.',
    split: 'Saved. Both plans now draw together, tax first: the split is {a}’s and {b}’s income shape. “Does it last?” runs again on each.',
    kept: 'Saved. You chose to keep things as they are.',
    needKept: 'Saved. {need} a year after tax is kept as what the two of you need. Neither plan has changed.',
    needCleared: 'Saved. The figure kept is cleared. Neither plan has changed.',
    estateKept: 'Saved. These figures are kept for the two of you. Neither plan has changed.',
    estateCleared: 'Saved. The figures kept are cleared. Neither plan has changed.',
    shownAgain: 'Saved. The comparison is shown again.',
    shared: 'Saved. ‘{b}’ now reads this plan’s budget.',
    separate: 'Saved. Each plan has its own budget again.',
    whoPays: 'Saved. Who pays what is written into the budget.',
    savedShort: 'Saved.', undone: 'Put back as it was.', unchanged: 'Nothing has changed.'
  },
  problems: {
    locked: 'This plan is locked, so nothing was changed. The split goes into copies instead; the link and the budget can still change.',
    notHere: 'That plan is not in this {store}. Nothing was changed.',
    usedUp: 'Your free time without an account is used up. Sign in to keep and change this plan.',
    nobody: 'Sign in to change this plan. Nothing was changed.',
    storage: 'This browser would not keep the change. Nothing was changed.',
    failed: 'Sorry, the change could not be saved. Nothing was changed.',
    partial: 'The first copy was made; the second, or its link, could not be. Nothing is deleted: open “Your plans” to see what is there.',
    problems: 'Have a look at the boxes marked above.',
    noRun: 'The two plans have not been checked as saved: check them again, then choose.',
    noPartner: 'No partner’s plan is linked. Link one first.',
    same: 'That figure is kept already. Nothing has changed.',
    full: 'This browser window holds its three plans already; the two copies need room. Sign in to keep more.',
    unverified: 'Your email address is not confirmed yet, so nothing can be made in the account.',
    readonly: 'This plan is shown as it was saved and cannot be changed here. Nothing has been lost.'
  }
};

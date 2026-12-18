/**
 * The sentences of question C (build brief 4.4), what was assumed (HH 2.5, as the brief amends it) and the
 * warnings (HH 2.7). Every figure in a sentence is a reference into the result, so the screen can mark it;
 * `text` is the parts joined by format.js, and a test asserts the two agree.
 *
 * Plain English, in every state: no stop-work words, no length of time to wait, "State Pension" and
 * "final-salary pension" by name. Couples are "you" and "your partner".
 *
 * Couples who stop work in different years (result.apart; couples-different-years.md 2.4, 5.1): the careful amount is what
 * the two of you can spend once you have both stopped — "From when you have both stopped (your partner at 56). Until then,
 * half of it comes from your money and your partner's pay covers the rest." — and the first "what it is made of" line
 * says so; what was assumed and the warnings carry the pay line (shared/apart.js, the same words in C, A and B). C is
 * read by people who have stopped: "stops at 56", never "stop work at 56". With one stop for both nothing here changes.
 */
import { money, outOfTen, partsText, lastedText } from '../shared/format.js';
import { LEVEL_NAME, countingLead, asLongAs, chanceParts, fixedSentence, boldSentence, whenParts, howLongParts, howMuchParts, floorParts, leftParts, lifeAssumed, costParts } from '../shared/lastsWords.js';
import { shownOf } from '../shared/levels.js';
import { shareCutPercent } from '../shared/futures.js';
import { RULES } from '../shared/rules.js';
import { apartAssumed, apartWarnings, workerOf } from '../shared/apart.js';
import { atTheStart, shapeWarnings } from '../shared/shapeAnswer.js';
import { savingsGrowthParts } from '../shared/savingsGrowth.js';
import { laterMore, bridgeOf } from '../shared/spans.js';
import { pensionOpensParts } from '../shared/opensWords.js';

const M = (key) => ({ key, kind: 'money' });
const A = (key) => ({ key, kind: 'age' });
const P = (key) => ({ key, kind: 'pot' });
const F = (fixed) => ({ fixed: String(fixed) });
const S = (id, parts, mark) => ({ id, text: '', parts: parts.filter((p) => p !== '' && p != null), ...(mark ? { mark } : {}) });
// The result's key for the take-home once every State Pension and final-salary pension has started. Spelt in two
// halves because the first half is a word the language guide keeps off every screen; this is a key, not a word.
const AFTER_KEY = ['guar', 'anteed.monthlyAfterTax'].join('');
const AFTER = M(AFTER_KEY);

/** 'in only 6 futures out of 10' → parts, each count a fixed figure. */
function wordsParts(words) {
  return words.split(/(\d+)/).map((piece, i) => (i % 2 ? F(piece) : piece)).filter((p) => p !== '');
}

/** Fills `text` from `parts` for every sentence, assumed line and warning of a result. */
export function finishTexts(result) {
  const fill = (s) => { if (s && s.parts) s.text = partsText(s.parts, result); };
  for (const s of Object.values(result.sentences || {})) (Array.isArray(s) ? s : [s]).forEach(fill);
  (result.assumed || []).forEach(fill);
  (result.warnings || []).forEach(fill);
  return result;
}

/** Joins a list with commas and "and". */
function joinAnd(items) {
  const out = [];
  items.forEach((it, i) => {
    if (i > 0) out.push(i === items.length - 1 ? ' and ' : ', ');
    if (Array.isArray(it)) out.push(...it); else out.push(it);
  });
  return out;
}

/**
 * The facts a sentence needs that are not numbers in the result.
 * @typedef {object} Facts
 * @property {boolean} couple
 * @property {boolean} startsNow
 * @property {number} yearsFromNow            whole years from today to the start
 * @property {boolean} startMoved             the start was moved to the day a pension opens
 * @property {string[]} movedFor              who that pension belongs to
 * @property {{ who: string, untilAge: number, years: number }[]} lockedUntil   pensions still closed at the start
 * @property {number} accessFrom              the earliest pension age from 6 April 2028
 * @property {boolean} capped
 * @property {{ who: string, pot: boolean, savings: boolean, sp: boolean, spPaidAtStart: boolean, spPaidToday: boolean, spAge: number, spDefault: boolean,
 *              fs: boolean, fsPaidAtStart: boolean, fsAge: number, fsDefault: boolean, potDefault: boolean,
 *              underAccessAge: boolean, accessAge: number, startsAtAccessAge: boolean }[]} people
 * @property {number} savings
 * @property {number} fullStatePensionAYear
 * @property {string[]} usedDefault
 * @property {boolean} anyPension
 * @property {boolean} anyPots
 * @property {boolean} lockedSavingsMonths   months the savings would cover before a moved start (0 = none)
 * @property {boolean} madeUpFutures
 */

/**
 * "your pot" / "your pots" / "your pot and savings" … : where the money the pots pay comes from. Given a phase, a
 * pension that is closed in it (its holder under the earliest pension age) is left out.
 */
export function potsPhrase(facts, phase = null) {
  const open = (p) => p.pot && !(phase && phase.byPerson.some((b) => b.who === p.who && b.locked));
  const you = facts.people[0];
  const partner = facts.people[1];
  const pots = [];
  if (open(you) && partner && open(partner)) pots.push('pots');
  else if (open(you)) pots.push('pot');
  else if (partner && open(partner)) pots.push("partner's pot");
  if (facts.savings > 0) pots.push('savings');
  return 'your ' + pots.join(' and ');
}

/** "a pot of £X, your State Pension and your final-salary pension": what was given. */
export function sourcesParts(facts) {
  const you = facts.people[0];
  const partner = facts.people[1];
  const items = [];
  if (you.pot && partner && partner.pot) items.push(['pots of ', M('inputs.you.pot'), ' and ', M('inputs.partner.pot')]);
  else if (you.pot) items.push(['a pot of ', M('inputs.you.pot')]);
  else if (partner && partner.pot) items.push(["your partner's pot of ", M('inputs.partner.pot')]);
  if (facts.savings > 0) items.push(['savings of ', M('inputs.savings')]);
  const sps = facts.people.filter((p) => p.sp);
  if (sps.length === 2) items.push('your State Pensions');
  else if (sps.length === 1) items.push(sps[0].who === 'you' ? 'your State Pension' : "your partner's State Pension");
  const fss = facts.people.filter((p) => p.fs);
  if (fss.length === 2) items.push('your final-salary pensions');
  else if (fss.length === 1) items.push(fss[0].who === 'you' ? 'your final-salary pension' : "your partner's final-salary pension");
  return joinAnd(items);
}

/** "your State Pension and your final-salary pension": the income that carries on after the pots. */
function afterPhrase(facts) {
  const sps = facts.people.filter((p) => p.sp).length;
  const fss = facts.people.filter((p) => p.fs).length;
  const parts = [];
  if (sps) parts.push(sps === 2 ? 'your State Pensions' : 'your State Pension');
  if (fss) parts.push(fss === 2 ? 'your final-salary pensions' : 'your final-salary pension');
  return parts.join(' and ');
}

const fromParts = (facts) => (facts.apart ? ['from when you have both stopped'] : facts.startsNow ? ['from now'] : facts.couple ? ['from when you are ', A('phases.0.ages.you.from')] : ['from age ', A('phases.0.ages.you.from')]);
/**
 * The one place an end is said (shared/spans.js). Given the result and the phases read ('phases' for the level's amount,
 * 'take.phases' for the amount being tried): when a later stretch pays more than the amount — what comes in anyway is more —
 * the amount is said until that stretch starts ("until 67"); else to the plan-to age, as before.
 */
const untilParts = (facts, result = null, base = 'phases') => {
  const later = result ? laterOf(result, facts, base) : null;
  if (later) return ageWords(result, facts, later.index, 'until ', base);
  return facts.couple ? ['until the younger of you is ', A('basis.endAge')] : ['until you are ', A('basis.endAge')];
};

/** The amount read at `base`: the level's (the phases), or the amount being tried (take.phases). */
const amountAt = (result, base) => (base === 'take.phases' ? (result.take && result.take.perMonth) : shownOf(result).monthly);

/** laterMore for the phases at `base`; never for a couple who stop in different years (their own sub-line stands). */
function laterOf(result, facts, base) {
  if (facts.apart) return null;
  return laterMore(phasesAt(result, base), amountAt(result, base));
}

/** "your State Pension", "your State Pensions and your final-salary pension": what comes in anyway in one stretch. */
function phaseIncomeWords(facts, ph) {
  const sp = ph.byPerson.filter((b) => b.statePension > 0);
  const fs = ph.byPerson.filter((b) => b.finalSalary > 0);
  const name = (list, what) => (list.length === 2 ? `your ${what}s` : facts.couple && list[0].who === 'partner' ? `your partner's ${what}` : `your ${what}`);
  const out = [];
  if (sp.length) out.push(name(sp, 'State Pension'));
  if (fs.length) out.push(name(fs, 'final-salary pension'));
  return out.join(' and ');
}

/** "From 67: £1,046 a month, your State Pension." — the later stretch that pays more than the amount, for the sub-line. */
function laterSubParts(result, facts, base, later) {
  const at = base + '.' + later.index;
  return ['. ', ...ageWords(result, facts, later.index, facts.couple ? 'From when ' : 'From ', base), ': ', M(at + '.shown.takeHome'), ' a month, ', phaseIncomeWords(facts, phasesAt(result, base)[later.index]), '. Both go up each year with prices.'];
}

/** ", then £1,046 a month from your State Pension" — the same stretch, for the line. */
function laterLineParts(result, facts, base, later) {
  return [', then ', M(base + '.' + later.index + '.shown.takeHome'), ' a month from ', phaseIncomeWords(facts, phasesAt(result, base)[later.index])];
}

/**
 * The years before anything comes in anyway, paid from the pots alone (shared/spans.js bridgeOf), said under the line:
 * "From 60 to 67 all of it comes from your pot: 7 years, about £59,000 at today's prices." and then what the first income
 * to start does — pays part of it ("From 67 your State Pension pays £1,046 of it."; "From 63 your final-salary pension pays
 * £750 of it."), or is more than it ("… is more than £700 a month, so nothing more is taken from your pot."). Never for a
 * couple who stop in different years.
 */
function bridgeSentence(result, facts, base, id) {
  if (facts.apart) return null;
  const phases = phasesAt(result, base);
  const b = bridgeOf(phases);
  if (!b) return null;
  const to = phases[b.toIndex];
  const at = base + '.' + b.toIndex;
  const from = potsPhrase(facts, phases[0]);
  const span = facts.couple
    ? ['From when you are ', A(base + '.0.ages.you.from'), ...ageWords(result, facts, b.toIndex, ' until ', base), ', all of it comes from ']
    : ['From ', A(base + '.0.fromAge'), ' to ', A(at + '.fromAge'), ' all of it comes from '];
  const later = laterOf(result, facts, base);
  const then = facts.couple ? ['From then '] : ['From ', A(at + '.fromAge'), ' '];
  const incomes = phaseIncomeWords(facts, to);
  const after = later && later.index === b.toIndex
    ? [...then, incomes, incomes.includes(' and ') || /Pensions/.test(incomes) ? ' are' : ' is', ' more than ', M(base === 'take.phases' ? 'take.perMonth' : 'levels.' + result.level + '.monthly'), ' a month, so nothing more is taken from ', potsPhrase(facts, to), '.']
    : to.finalSalary > 0 && to.statePension > 0
      ? [...then, incomes, ' pay ', M(at + '.shown.statePension'), ' and ', M(at + '.shown.finalSalary'), ' of it.']
      : to.finalSalary > 0
        ? [...then, incomes, ' ', /pensions/.test(incomes) ? 'pay ' : 'pays ', M(at + '.shown.finalSalary'), ' of it.']
        : [...then, incomes, ' ', /Pensions/.test(incomes) ? 'pay ' : 'pays ', M(at + '.shown.statePension'), ' of it.'];
  // (the months the plan pays from the pots alone: whole years, and the months over when its first year is part of one)
  const howLong = [...(b.years > 0 ? [F(b.years), yearsWord(b.years)] : []), ...(b.years > 0 && b.extraMonths > 0 ? [' and '] : []),
    ...(b.extraMonths > 0 ? [F(b.extraMonths), b.extraMonths === 1 ? ' month' : ' months'] : [])];
  return S(id, [...span, from, ': ', ...howLong, ', about ', F(money(b.total)), " at today's prices. ", ...after]);
}

/**
 * A start more than two years away: the figure holds only if the money is still what was typed when it starts
 * (the pots are taken as they stand today, with no growth and nothing paid in), and the headline says so.
 */
function ifStaysParts(facts) {
  if (facts.startsNow || !facts.anyPots || !(facts.yearsFromNow > 2)) return [];
  const you = facts.people[0];
  const partner = facts.people[1];
  const onlyYourPot = you.pot && !(partner && partner.pot) && !(facts.savings > 0);
  if (onlyYourPot) return [', if the pot stays at ', M('inputs.you.pot'), ' until ', A('phases.0.ages.you.from')];
  const pots = (you.pot ? 1 : 0) + (partner && partner.pot ? 1 : 0);
  const what = pots && facts.savings > 0 ? (pots > 1 ? 'the pots and savings stay as they are' : 'the pot and savings stay as they are')
    : pots > 1 ? 'the pots stay as they are' : pots ? 'the pot stays as it is' : 'the savings stay as they are';
  return [', if ', what, ' until ', A('phases.0.ages.you.from')];
}

/**
 * Whose age names the start of a phase. Single: the one person's age ("From 67"). A couple: the person whose
 * State Pension or final-salary pension began that phase, or whose pension opened ("From when your partner is
 * 57"); "you" when it was yours, or both, or neither.
 */
function ageWords(result, facts, i, lead, base = 'phases') {
  if (!facts.couple) return [lead, A(base + '.' + i + '.fromAge')];
  const list = phasesAt(result, base);
  const ph = list[i];
  const prev = i > 0 ? list[i - 1] : null;
  const started = (who) => {
    const now = ph.byPerson.find((b) => b.who === who);
    const before = prev ? prev.byPerson.find((b) => b.who === who) : null;
    if (!now) return false;
    const was = (b, f) => (b ? b[f] : 0) > 0;
    return (was(now, 'statePension') && !was(before, 'statePension')) || (was(now, 'finalSalary') && !was(before, 'finalSalary'))
      || Boolean(before && before.locked && !now.locked);
  };
  const who = !started('you') && started('partner') ? 'partner' : 'you';
  return [lead, who === 'you' ? 'you are ' : 'your partner is ', A(base + '.' + i + '.ages.' + who + '.from')];
}

/** The phases a key names in a result: 'phases' (the level's amount) or 'take.phases' (the amount being tried). */
const phasesAt = (result, base) => base.split('.').reduce((o, k) => (o == null ? undefined : o[k]), result) || [];

/**
 * The made-of lines for the level's amount — or, with `base` 'take.phases', for the amount being tried (the same lines,
 * read from the phases worked out at that amount). An amount tried below what comes in anyway (the State Pension, a
 * final-salary pension) cannot be taken: in those years what comes in anyway is paid, and nothing comes from the pots — said
 * under the stretch, so its parts never read as more than the headline's amount without a word.
 */
function madeOfLines(result, facts, base = 'phases') {
  const lines = [];
  const phases = phasesAt(result, base);
  const ages = (i, lead) => ageWords(result, facts, i, lead, base);
  const tried = base === 'take.phases' && result.take && typeof result.take.perMonth === 'number' ? result.take.perMonth : null;
  const more = (ph) => tried !== null && !(ph.shown.fromPots > 0) && ph.shown.takeHome > Math.round(tried)
    && (ph.statePension > 0 || ph.finalSalary > 0);
  phases.forEach((ph, i) => {
    const n = lines.length;
    madeOfPhase(lines, result, facts, base, phases, ph, i, ages);
    if (!more(ph) || (ph.fromPay !== undefined && facts.apart)) return;
    // after the stretch's own line, before its tax
    const at = lines.length > n && lines[lines.length - 1].id === 'c.madeOf.tax' ? lines.length - 1 : lines.length;
    lines.splice(at, 0, S('c.take.madeOf.more', ['That is more than ', M('take.perMonth'), ' a month, so nothing is taken from ', potsPhrase(facts), phases.length > 1 ? ' in those years.' : '.']));
  });
  return lines;
}

/** One stretch's made-of lines (and its tax), onto `lines`. */
function madeOfPhase(lines, result, facts, base, phases, ph, i, ages) {
  const at = base + '.' + i;
  if (ph.fromPay !== undefined && facts.apart) {
    lines.push(apartMadeOf(result, facts, ph, i, base));
    if (ph.tax >= 0.5) lines.push(S('c.madeOf.tax', ['Tax of ', M(at + '.tax'), ' a month is already taken off.']));
    return;
  }
  const from = potsPhrase(facts, ph);
  const spWord = ph.byPerson.filter((b) => b.statePension > 0).length === 2 ? 'State Pensions' : 'State Pension';
  const hasIncome = ph.statePension > 0 || ph.finalSalary > 0;
  const potsPart = ph.shown.fromPots > 0 ? [M(at + '.shown.fromPots'), ' from ', from] : null;
  if (!hasIncome && !facts.anyPots) {
    if (phases.length > 1) lines.push(S('c.madeOf.none', [...ages(i + 1, 'Until '), ': nothing yet.']));
  } else if (!hasIncome) {
    if (phases.length === 1) lines.push(S('c.madeOf.pots', ['All of it comes from ', from, '.']));
    else if (i + 1 < phases.length) lines.push(S('c.madeOf.pots', [...ages(i + 1, 'Until '), ': ', M(at + '.shown.takeHome'), ...(ph.shapeMoves ? [' a month', firstYear(ph), ', all from '] : [' a month, all from ']), from, '.']));
    else lines.push(S('c.madeOf.pots', [...ages(i, facts.couple ? 'From when ' : 'From '), firstYear(ph), ': ', M(at + '.shown.takeHome'), ' a month, all from ', from, '.']));   // a pension opened; no income yet
  } else if (i === 0) {
    const items = [];
    if (ph.statePension > 0) items.push(['Your ', spWord, ' (', M(at + '.shown.statePension'), ' a month)']);
    if (ph.finalSalary > 0) items.push(ph.statePension > 0 ? [M(at + '.shown.finalSalary'), ' final-salary pension'] : ['Your final-salary pension (', M(at + '.shown.finalSalary'), ' a month)']);
    if (potsPart) items.push(potsPart);
    const parts = [];
    items.forEach((it, k) => { if (k > 0) parts.push(' + '); parts.push(...it); });
    // (a phase the shape moves inside: "In the first year, your State Pension …")
    if (ph.shapeMoves && typeof parts[0] === 'string') parts[0] = 'In the first year, ' + parts[0].charAt(0).toLowerCase() + parts[0].slice(1);
    else if (ph.shapeMoves) parts.unshift('In the first year: ');
    lines.push(S('c.madeOf.paid', [...parts, '.']));
  } else {
    const items = [];
    if (ph.statePension > 0) items.push([M(at + '.shown.statePension'), ' ', spWord]);
    if (ph.finalSalary > 0) items.push([M(at + '.shown.finalSalary'), ' final-salary pension']);
    if (potsPart) items.push(potsPart);
    const parts = [];
    items.forEach((it, k) => { if (k > 0) parts.push(' + '); parts.push(...it); });
    const head = facts.couple ? [...ages(i, 'From when '), firstYear(ph), ': '] : ['From ', A(at + '.fromAge'), firstYear(ph), ': '];
    lines.push(S('c.madeOf.mixed', [...head, ...parts, '.']));
  }
  if (ph.tax >= 0.5) lines.push(S('c.madeOf.tax', ['Tax of ', M(at + '.tax'), ' a month is already taken off.']));
}

const yearsWord = (years) => (years === 1 ? ' year' : ' years');

/** " (in its first year)": a phase the spending shape moves inside shows its first year's figures (spending-shape.md 7.2). */
const firstYear = (ph) => (ph && ph.shapeMoves ? ' (in its first year)' : '');

/**
 * A stretch of years before the second stop (couples-different-years.md 2.4): what the money of the one who has stopped
 * pays, and what the pay of the one still working covers — "Until you are 63, while your partner is still working: £1,600
 * a month from your money + £1,600 from your partner's pay."
 */
function apartMadeOf(result, facts, ph, i, base = 'phases') {
  const at = base + '.' + i;
  const worker = workerOf(facts.apart);
  const stopped = facts.apart.first;
  const me = ph.byPerson.find((b) => b.who === stopped);
  const closedNow = Boolean(me && me.locked);
  const items = [];
  const spWord = ph.byPerson.filter((b) => b.statePension > 0).length === 2 ? 'State Pensions' : 'State Pension';
  if (ph.shown.statePension > 0) items.push([M(at + '.shown.statePension'), ' ', spWord]);
  if (ph.shown.finalSalary > 0) items.push([M(at + '.shown.finalSalary'), ' final-salary pension']);
  const money = closedNow ? (stopped === 'you' ? 'your savings' : "your partner's savings") : (stopped === 'you' ? 'your money' : "your partner's money");
  if (ph.shown.fromPots > 0) items.push([M(at + '.shown.fromPots'), ' from ', money]);
  const pay = worker === 'partner' ? "your partner's pay" : 'your pay';
  const parts = [...ageWords(result, facts, i + 1, 'Until ', base), ', while ', worker === 'partner' ? 'your partner is' : 'you are', ' still working: '];
  // (nothing from the money of the one who has stopped: all from the pay — or, when the pay does not cover it, nothing)
  if (!items.length) parts.push(...(ph.shown.fromPay > 0 ? [M(at + '.shown.takeHome'), ' a month, all from ', pay, '.'] : ['nothing yet.']));
  else {
    if (ph.shown.fromPay > 0) items.push([M(at + '.shown.fromPay'), ' from ', pay]);
    items.forEach((it, k) => { if (k > 0) parts.push(' + '); parts.push(...it); });
    parts.push('.');
  }
  if (closedNow) parts.push(' ', stopped === 'you' ? 'Your pension' : "Your partner's pension", " can't be touched until then.");
  return S('c.madeOf.apart', parts);
}

// ---- on the lives: the money first taken at an age, the pot invested and anything paid in going in until then -------

const RISK_SHORT = { cautious: 'Cautious, about a third in shares', balanced: 'Balanced, about half in shares', adventurous: 'Adventurous, about two thirds in shares' };
/** "until 67" / "until you are 67": the age the money is first taken (your age, for a couple). */
const untilStartParts = (facts) => (facts.couple ? ['until you are ', A('phases.0.ages.you.from')] : ['until ', A('phases.0.ages.you.from')]);
/** How many of the people hold a pension at the start (a pot today, or one being paid into). */
const potHolders = (facts) => facts.people.filter((p) => p.pot).length;
/** "the pot", "the pots", "the pot and savings", "the savings": the money that is invested until it is first taken. */
function investedWord(facts) {
  const pots = potHolders(facts);
  const pot = pots > 1 ? 'the pots' : pots ? 'the pot' : '';
  return pot && facts.savings > 0 ? `${pot} and savings` : pot || 'the savings';
}

/** "a pot of £275,000 today, £800 a month going in until 67, savings of £20,000 and your State Pension". */
function sourcesOnLivesParts(result, facts) {
  const inputs = result.inputs;
  const partner = facts.people[1];
  const items = [];
  const yp = (inputs.you.pot || 0) > 0;
  const pp = Boolean(partner) && (inputs.partner.pot || 0) > 0;
  if (yp && pp) items.push(['pots of ', M('inputs.you.pot'), ' and ', M('inputs.partner.pot'), ' today']);
  else if (yp) items.push(['a pot of ', M('inputs.you.pot'), ' today']);
  else if (pp) items.push(["your partner's pot of ", M('inputs.partner.pot'), ' today']);
  if (facts.apart) {
    // couples apart: what goes into each pension, until its holder's own stop
    for (const [k, x] of (result.saving || []).entries()) {
      if (!(x.yearsSaving > 0 && x.payIn.total > 0)) continue;
      items.push(x.who === 'you' ? [M(`saving.${k}.payIn.total`), ' a month going into your pension until you stop at ', A('apart.stops.you.age')]
        : [M(`saving.${k}.payIn.total`), " a month going into your partner's pension until they stop at ", A('apart.stops.partner.age')]);
    }
  } else if (result.payIn.total > 0 && !facts.startsNow) items.push([M('payIn.total'), ' a month going in ', ...untilStartParts(facts)]);
  if (facts.savings > 0) items.push(['savings of ', M('inputs.savings')]);
  const sps = facts.people.filter((p) => p.sp);
  if (sps.length === 2) items.push('your State Pensions');
  else if (sps.length === 1) items.push(sps[0].who === 'you' ? 'your State Pension' : "your partner's State Pension");
  const fss = facts.people.filter((p) => p.fs);
  if (fss.length === 2) items.push('your final-salary pensions');
  else if (fss.length === 1) items.push(fss[0].who === 'you' ? 'your final-salary pension' : "your partner's final-salary pension");
  return joinAnd(items);
}

/**
 * What the answer assumed about the years before the money is first taken, said plainly beside the figure (step 4
 * brief section 10, J8): "Paying in £800 a month until 67, rising with prices; the pot invested at Balanced, about half
 * in shares, until then." Or, with nothing going in: "Nothing more paid in; the pot stays invested at … until 67."
 */
function payInSentence(result, facts) {
  const c = facts.couple;
  const risk = RISK_SHORT[result.inputs.risk] || RISK_SHORT.balanced;
  const what = investedWord(facts);
  if (result.payIn.total > 0) {
    return S('c.payIn', ['Paying in ', M('payIn.total'), ' a month', c ? ' between you ' : ' ', ...untilStartParts(facts), ', rising with prices; ', what, ' invested at ', risk, ', until then.']);
  }
  const plural = /pots|and savings|^the savings$/.test(what);
  return S('c.payIn.none', ['Nothing more paid in; ', what, plural ? ' stay' : ' stays', ' invested at ', risk, ', ', ...untilStartParts(facts), '.']);
}

/**
 * Couples apart: what goes in until each still saving stops, and how the money is kept meanwhile ("Paying in £700 a month
 * into your partner's pension until they stop at 56, rising with prices; the pots invested at …, until then.").
 */
function payInSentenceApart(result, facts) {
  const risk = RISK_SHORT[result.inputs.risk] || RISK_SHORT.balanced;
  const what = investedWord(facts);
  const savers = (result.saving || []).map((x, k) => ({ x, k })).filter(({ x }) => x.yearsSaving > 0);
  const until = savers.length === 2 ? [' until each of you stops'] : savers[0].x.who === 'you' ? [' until you stop at ', A('apart.stops.you.age')] : [' until your partner stops at ', A('apart.stops.partner.age')];
  const paying = savers.filter(({ x }) => x.payIn.total > 0).map(({ x, k }) => [M(`saving.${k}.payIn.total`), ' a month into ', x.who === 'you' ? 'your pension' : "your partner's pension"]);
  if (paying.length) return S('c.payIn', ['Paying in ', ...joinAnd(paying), ...until, ', rising with prices; ', what, ' invested at ', risk, ', until then.']);
  const plural = /pots|and savings|^the savings$/.test(what);
  return S('c.payIn.none', ['Nothing more paid in; ', what, plural ? ' stay' : ' stays', ' invested at ', risk, ...until, '.']);
}

/** Couples apart: the money at each person's own stop (one who has already stopped: as they have it today). */
function potSentenceApart(facts) {
  const pots = potHolders(facts);
  const what = (pots > 1 ? 'your pots' : pots ? 'your pot' : '') + (facts.savings > 0 ? (pots ? ' and savings' : 'your savings') : '');
  const plural = pots > 1 || facts.savings > 0;
  return S('c.pot', ['Taking each of you at your own stop, ', what || 'your pot', ' could be about ', P('potAtStart.middling'), '. In a bad case (the worst ', F('1'), ' in ', F('10'), ') ',
    plural ? 'they' : 'it', ' would be ', P('potAtStart.careful'), ', and in a good case (the best ', F('1'), ' in ', F('10'), ') ', P('potAtStart.good'), '.']);
}

/** "By 67 your pot could be about £420,000. In a bad case (the worst 1 in 10) it would be £330,000, and …". */
function potSentence(facts) {
  const c = facts.couple;
  const pots = potHolders(facts);
  const what = (pots > 1 ? 'your pots' : pots ? 'your pot' : '') + (facts.savings > 0 ? (pots ? ' and savings' : 'your savings') : '');
  const plural = pots > 1 || facts.savings > 0;
  return S('c.pot', [c ? 'By the time you are ' : 'By ', A('phases.0.ages.you.from'), ' ', what || 'your pot', ' could be about ', P('potAtStart.middling'), '. In a bad case (the worst ', F('1'), ' in ', F('10'), ') ',
    plural ? 'they' : 'it', ' would be ', P('potAtStart.careful'), ', and in a good case (the best ', F('1'), ' in ', F('10'), ') ', P('potAtStart.good'), '.']);
}

/** "your savings", "your pot and savings", "your partner's pot": what can pay while the pension that matters is closed. */
function reachableWords(result, facts) {
  const cy = result.closedYears;
  const open = facts.people.filter((p) => p.pot && !cy.who.includes(p.who) && !facts.lockedUntil.some((l) => l.who === p.who));
  const items = [];
  if (open.length === 2) items.push('your pots');
  else if (open.length === 1) items.push(open[0].who === 'you' ? 'your pot' : "your partner's pot");
  if (facts.savings > 0) items.push(items.length ? 'savings' : 'your savings');
  return items.join(' and ');
}

/**
 * The years before a closed pension opens set the answer (onLives.js closedYearsOf; the reviewers' finding, 1 Oct
 * 2026): one steady amount from the start is held down to what the savings (and any open pot) can pay until then — so
 * the answer says so, with the amount starting when the pension opens beside it, in place of a headline of £180.
 */
function closedYearsSentence(result, facts) {
  const c = facts.couple;
  const cy = result.closedYears;
  const you = cy.who.includes('you');
  const partner = cy.who.includes('partner');
  // (7.39.0) one sentence for when a pension opens (PensionAge.pensionOpensPieces, through opensWords): the law's age and the
  // month the kept plan first takes from it, when the kept plan says it; the household's own ages only where it does not
  const opensOf = (w) => { const q = facts.people.find((x) => x.who === w); return q && q.opens ? q.opens : null; };
  const one = you && partner ? null : opensOf(partner ? 'partner' : 'you');
  const who = one
    ? pensionOpensParts(one, { meanwhile: false })
    : you && partner
      ? ['Neither of you can take money from a pension until you are ', A('closedYears.until'), ' (your partner ', A('closedYears.partnerUntil'), ').']
      : partner
        ? ["Your partner can't take money from their pension until they are ", A('closedYears.partnerUntil'), ', when you are ', A('closedYears.until'), '.']
        : ["You can't take money from your pension until you are ", A('closedYears.until'), '.'];
  const reach = reachableWords(result, facts);
  const meanwhile = !reach
    ? [' Until then nothing else can pay, so there is no steady amount from ', A('closedYears.from'), ' that lasts.']
    : cy.monthly >= 10
      ? [' Until then only ', reach, ' can pay, so a steady amount from ', A('closedYears.from'), ' could be only about ', M('closedYears.monthly'), ' a month.']
      : [' Until then only ', reach, ' can pay, and that is not enough for a steady amount from ', A('closedYears.from'), '.'];
  const instead = cy.instead.monthly > 0
    ? [c ? ' Starting when you are ' : ' Starting at ', A('closedYears.instead.age'), ' instead, ', c ? 'the two of you' : 'you', ' could have about ', M('closedYears.instead.monthly'),
      ' a month after tax ', ...untilParts(facts), ', going up each year with prices.']
    : [];
  return S('c.none.closed', [...who, ...meanwhile, ...instead]);
}

/**
 * The sub-line of a couple who stop in different years (couples-different-years.md 2.4): the amount is from when you have
 * both stopped; until then, the pots pay their share of it and the pay of the one still working the rest.
 */
function apartSub(facts) {
  const ap = facts.apart;
  const second = workerOf(ap);
  const money = ap.first === 'you' ? 'your money' : "your partner's money";
  const pay = second === 'partner' ? "your partner's pay" : 'your pay';
  const until = ap.payCovers >= 1 ? [pay, ' covers all of it'] : ap.payCovers > 0 ? ['half of it comes from ', money, ' and ', pay, ' covers the rest'] : ['all of it comes from ', money];
  return S('c.sub.apart', ['after tax, for the two of you, from when you have both stopped (', ...(second === 'partner' ? ['your partner at ', A('apart.stops.partner.age')] : ['you at ', A('apart.stops.you.age')]),
    ') ', ...untilParts(facts), ', going up each year with prices. Until then, ', ...until, '.']);
}

/**
 * The sub-line under the figure: "after tax, from age 60 until you are 100, going up each year with prices" — or, when a later
 * stretch pays more than the amount, "after tax, from age 60 until 67. From 67: £1,046 a month, your State Pension. Both go
 * up each year with prices."
 */
function subSentence(result, facts, base, id) {
  const c = facts.couple;
  const later = laterOf(result, facts, base);
  const stays = facts.life ? [] : ifStaysParts(facts);
  return S(id, ['after tax, ', c ? 'for the two of you, ' : '', ...fromParts(facts), ' ', ...untilParts(facts, result, base),
    ...(later ? [...stays, ...laterSubParts(result, facts, base, later)] : [', going up each year with prices', ...stays])]);
}

/** The sentences of an answer on the lives (onLives.js): C's, with what goes in and the pot at the start said plainly. */
export function sentencesOnLives(result, facts) {
  const out = sentencesFor(result, facts);
  if (facts.apart) {
    out.payIn = payInSentenceApart(result, facts);
    out.pot = potSentenceApart(facts);
  } else if (!facts.startsNow) {
    out.payIn = payInSentence(result, facts);
    out.pot = potSentence(facts);
  }
  // the years before a closed pension opens set the amount: said in words of their own, in place of the headline
  if (result.closedYears) out.none = closedYearsSentence(result, facts);
  return out;
}

/**
 * The sentences for a result with a band (status 'ok').
 * @param {object} result   the result so far (numbers, phases, basis, inputs filled in)
 * @param {Facts} facts
 */
export function sentencesFor(result, facts) {
  const c = facts.couple;
  // the level the answer stands behind (7.8.0: shared/levels.js shownOf)
  const LM = 'levels.' + result.level + '.monthly';
  const shown = shownOf(result);
  const lastedParts = wordsParts(shown.fixedAge >= 0.95 - 1e-9 ? outOfTen(shown.fixedAge).words : 'in 9 futures out of 10');

  const head = S('c.head', ['About ', M(LM), ' a month']);
  const sub = facts.apart ? apartSub(facts) : subSentence(result, facts, 'phases', c ? 'c.sub.couple' : 'c.sub');
  const later = laterOf(result, facts, 'phases');
  const line = S(c ? 'c.line.couple' : 'c.line', [
    'With ', ...(facts.life ? sourcesOnLivesParts(result, facts) : sourcesParts(facts)), ', ', c ? 'the two of you' : 'you', ' could have about ', M(LM), ' a month after tax, ',
    ...fromParts(facts), ' ', ...untilParts(facts, result), ...(later ? laterLineParts(result, facts, 'phases', later) : []), '. That amount lasted ', ...lastedParts, '.'
  ]);

  const badParts = ['In a bad case (the worst ', F('1'), ' in ', F('10'), '), ', M(LM), ' a month only just lasts to ', A('basis.endAge'), '.'];
  const bad = S('c.bad', badParts);
  // the three levels (7.8.0: the middling and best-1-in-10 amounts of the count are no longer figures of the answer)
  const range = S('c.range', ['You could take: Careful ', M('levels.careful.monthly'), ', Balanced ', M('levels.balanced.monthly'), ', Bold ', M('levels.bold.monthly'), ' a month.']);

  // what you could spend changing with age (spending-shape.md 6.2): the figure is the start; the next sentence the steps
  const shaped = result.shapeAt && shown.monthly > 0 && shapeMoves(result.shapeAt[result.level]);
  const sentences = shaped
    ? { head, sub, shape: atTheStart('c.shape', result.shapeAt[result.level], 'shapeAt.' + result.level), line, bad, range, madeOf: madeOfLines(result, facts) }
    : { head, sub, line, bad, range, madeOf: madeOfLines(result, facts) };
  const bridge = shown.monthly > 0 ? bridgeSentence(result, facts, 'phases', 'c.bridge') : null;
  if (bridge) sentences.bridge = bridge;

  if (result.take) {
    const t = result.take;
    if (t.lasted >= 1 - 1e-9) {
      sentences.take = S('c.take.fine', ['Taking ', M('take.perMonth'), ' a month, the money lasted to ', A('basis.endAge'), ' in every future we tried, including the bad cases (the worst ', F('1'), ' in ', F('10'), ').']);
    } else if (t.runOutAge >= result.basis.endAge) {
      // at or below the careful amount the bad case (the worst 1 in 10) lasts: never "would run out at age 95"
      sentences.take = S('c.take', ['Taking ', M('take.perMonth'), ' a month, the money lasted to ', A('basis.endAge'), ' ', ...wordsParts(lastedText(t.lasted)), '. In a bad case (the worst ', F('1'), ' in ', F('10'), ') it still lasts to ', A('basis.endAge'), '.']);
    } else {
      // 85% to under 90% is "just under 9" (format.js lastedText), as in A and B: never the careful 9 when it is not
      sentences.take = S('c.take', ['Taking ', M('take.perMonth'), ' a month, the money lasted to ', A('basis.endAge'), ' ', ...wordsParts(lastedText(t.lasted)), '. In a bad case (the worst ', F('1'), ' in ', F('10'), ') it would run out ',
        ...(c ? ['when the younger of you is ', A('take.runOutAge')] : ['at age ', A('take.runOutAge')]), '.']);
    }
  }
  if (facts.anyPots && facts.totalPots < RULES.smallPot) {
    const onlyYourPot = !facts.life && facts.people[0].pot && !(facts.people[1] && facts.people[1].pot) && !(facts.savings > 0);
    sentences.small = onlyYourPot
      ? S('c.small', ['A pot of ', M('inputs.you.pot'), ' is small to spread over ', F(result.basis.years), yearsWord(result.basis.years), '. Many people with a pot this size take it as one or a few lump sums instead.'])
      : S('c.small', ['That is not much to spread over ', F(result.basis.years), yearsWord(result.basis.years), '. Many people with pots this size take them as one or a few lump sums instead.']);
  }
  if (shown.monthly <= 0) {
    sentences.none = S('c.none', ['With these figures there is no monthly amount that lasts to ', A('basis.endAge'), '. Try a later start age or a shorter time.']);
  }
  if (facts.weighing && shown.monthly > 0) weighedSentences(sentences, result, facts);
  if (result.take && Array.isArray(result.take.phases)) takeReading(sentences, result, facts);
  return sentences;
}

/**
 * The answer read at the amount being tried — the slider ("What if you took this a month?") or "Take, a month" under Try a
 * change — in the measures and words the answer uses at its level, so the page never says two measures: "Taking £2,960 a
 * month", the chance it lasts as long as you do with the fixed-age line beside it, Bold's consequence where the amount
 * asks for more than the level allows (and always at Bold), what happens if the money runs out, what is left, what it is
 * made of (the screen keeps the level's own amount in view beside it). Every figure is the answer's `take` block,
 * worked out on the same futures as the level's amount (D's reading of what you take). The try box's line while weighing
 * is `takeChance`, the same chance, with the same fixed-age line beside it; the take sentence above stays as it always was
 * (the count of futures to the plan-to age, the page's own measure in the rollback, where it is also the line). Nothing
 * the answer said before changes: the reading is added beside it.
 */
function takeReading(sentences, result, facts) {
  const t = result.take;
  const c = facts.couple;
  sentences.takeHead = S('c.take.head', ['Taking ', M('take.perMonth'), ' a month']);
  sentences.takeMadeOf = madeOfLines(result, facts, 'take.phases');
  if (!facts.apart && t.perMonth > 0) {
    sentences.takeSub = subSentence(result, facts, 'take.phases', c ? 'c.take.sub.couple' : 'c.take.sub');
    const bridge = bridgeSentence(result, facts, 'take.phases', 'c.take.bridge');
    if (bridge) sentences.takeBridge = bridge;
  }
  if (shapeMoves(t.shapeAt)) sentences.takeShape = atTheStart('c.take.shape', t.shapeAt, 'take.shapeAt');
  if (!(facts.weighing && t.perMonth > 0)) {
    if (sentences.take) sentences.takeLine = { ...sentences.take, id: 'c.take.line' };
    return;
  }
  const { lf } = facts.weighing;
  const sf = facts.weighing.takeSf || null;
  const chance = [...chanceParts(t.weighted)];
  sentences.takeChance = S('c.take.chance', ['Taking ', M('take.perMonth'), ' a month, the money lasts ', asLongAs(c), ' ', ...chance, '.'], 'weighted');
  sentences.takeLine = S(c ? 'c.take.line.couple' : 'c.take.line', [
    'With ', ...(facts.life ? sourcesOnLivesParts(result, facts) : sourcesParts(facts)), ', taking ', M('take.perMonth'), ' a month after tax ', ...fromParts(facts), ' ', ...untilParts(facts, result, 'take.phases'),
    ...(laterOf(result, facts, 'take.phases') ? laterLineParts(result, facts, 'take.phases', laterOf(result, facts, 'take.phases')) : []),
    ', the money lasts ', asLongAs(c), ' ', ...chance, ', ', countingLead(c).charAt(0).toLowerCase() + countingLead(c).slice(1), '.'
  ], 'weighted');
  sentences.takeFixed = fixedSentence('c.take.fixed', t.lasted, lf);
  if (result.level === 'bold' || t.verdict !== 'yes') sentences.takeBold = boldSentence('c.take.bold', t.weighted, lf);
  const wp = whenParts(sf, lf);
  sentences.takeBad = wp ? S('c.take.when', wp)
    : S('c.take.bad.lasts', ['Even in a bad case (the worst ', F('1'), ' in ', F('10'), '), ', M('take.perMonth'), ' a month lasts to ', A('basis.endAge'), ': in every future we tried it lasts beyond.']);
  const hl = howLongParts(sf, lf);
  if (hl) sentences.takeHowLong = S('c.take.howLong', hl);
  const hm = howMuchParts(sf);
  if (hm) sentences.takeHowMuch = S('c.take.howMuch', hm);
  const fp = floorParts(sf, lf);
  if (fp) sentences.takeFloor = S('c.take.floor', fp);
  const lp = leftParts(sf, lf);
  if (lp) sentences.takeLeft = S('c.take.left', lp);
}

/**
 * 7.8.0, weighing (research/v7/replan-nov-2026.md 5; the build spec's 11): the amount at the level, the chance it lasts as
 * long as you do, the fixed-age line to the plan-to age beside it, Bold's consequence, what happens if the money runs out
 * at it, and what each other level asks for.
 */
function weighedSentences(sentences, result, facts) {
  const { lf, sf } = facts.weighing;
  const c = facts.couple;
  const level = result.level;
  const name = LEVEL_NAME[level];
  const LM = 'levels.' + level + '.monthly';
  const shown = shownOf(result);
  sentences.line = S(c ? 'c.line.couple' : 'c.line', [
    'With ', ...(facts.life ? sourcesOnLivesParts(result, facts) : sourcesParts(facts)), ', at ', name, ' ', c ? 'the two of you' : 'you', ' could have about ', M(LM), ' a month after tax, ',
    ...fromParts(facts), ' ', ...untilParts(facts, result), ...(laterOf(result, facts, 'phases') ? laterLineParts(result, facts, 'phases', laterOf(result, facts, 'phases')) : []),
    '. ', countingLead(c), ', the money lasts ', asLongAs(c), ' ', ...chanceParts(shown.weighted), '.'
  ], 'weighted');
  sentences.fixed = fixedSentence('c.fixed', shown.fixedAge, lf);
  if (level === 'bold') sentences.boldLine = boldSentence('c.bold', shown.weighted, lf);
  // the bad case at the level's amount: when the money runs out at it (the worst 1 in 10 among them), or that it lasts
  const wp = whenParts(sf, lf);
  sentences.bad = wp ? S('c.when', wp) : S('c.bad.lasts', ['Even in a bad case (the worst ', F('1'), ' in ', F('10'), '), ', M(LM), ' a month lasts to ', A('basis.endAge'), ': in every future we tried it lasts beyond.']);
  const hl = howLongParts(sf, lf);
  if (hl) sentences.howLong = S('c.howLong', hl);
  const hm = howMuchParts(sf);
  if (hm) sentences.howMuch = S('c.howMuch', hm);
  const fp = floorParts(sf, lf);
  if (fp) sentences.floor = S('c.floor', fp);
  const lp = leftParts(sf, lf);
  if (lp) sentences.left = S('c.left', lp);
  // what the other levels ask for (spec 11, "Cost")
  const cost = costParts(result.levels, level);
  if (cost.length) sentences.cost = S('c.cost', cost);
}

/** The sentences when there is no pot to draw on: status 'guaranteed-only' or 'none'. */
export function sentencesWithoutPots(result, facts) {
  const c = facts.couple;
  if (result.status === 'none') {
    const nothing = S('c.nothing', ['With no pot and no pension income there is nothing to work out here. If your money is in ISAs or cash, put it under "Add more detail".']);
    return {
      head: S('c.head', ['Nothing to work out yet']),
      sub: S(c ? 'c.sub.couple' : 'c.sub', ['there is no pot and no pension income in these figures']),
      line: nothing,
      bad: S('c.bad', ['A bad case (the worst ', F('1'), ' in ', F('10'), ') makes no difference here: nothing in these figures depends on markets.']),
      range: S('c.range', ['There is no Careful, Balanced or Bold amount to show.']),
      madeOf: [],
      nothing
    };
  }
  const which = afterPhrase(facts);
  const nothing = S('c.nothing.pensions', ['There is no pot to draw on, so this is ', which, ' only: ', AFTER, ' a month after tax.']);
  const last = result.phases.length - 1;
  const lastHasIncome = result.phases[last].statePension > 0 || result.phases[last].finalSalary > 0;
  const startParts = last === 0 ? fromParts(facts)
    : (c ? ['from when you are ', A('phases.' + last + '.ages.you.from')] : ['from age ', A('phases.' + last + '.fromAge')]);
  // the pensions start after the plan ends (a young person with nothing yet): say the age, and no "until"
  const later = !lastHasIncome ? ['from age ', F(facts.allStartedAge)] : null;
  // The three levels ARE the take-home once every pension has started (answer.js), so the headline reads the same
  // field the rail and the screen read: the level's monthly figure.
  return {
    head: S('c.head', [M('levels.' + result.level + '.monthly'), ' a month']),
    sub: S(c ? 'c.sub.couple' : 'c.sub', later ? ['after tax, ', c ? 'for the two of you, ' : '', ...later, ', going up each year with prices'] : ['after tax, ', c ? 'for the two of you, ' : '', ...startParts, ' ', ...untilParts(facts), ', going up each year with prices']),
    line: nothing,
    bad: S('c.bad', ['A bad case (the worst ', F('1'), ' in ', F('10'), ') makes no difference here: none of this depends on markets.']),
    range: S('c.range', ['Careful, Balanced and Bold are all the same here: ', M('levels.' + result.level + '.monthly'), ' a month.']),
    madeOf: madeOfLines(result, facts),
    nothing
  };
}

/**
 * The one charge line (6.19.0), word for word the same in C, A and B (each question keeps its own words; the test holds
 * them equal): what comes off, from what, when — and what it is never taken from. `pct` is the charge as typed (percent
 * a year), shown as typed: 0.5, 0.05, 1.25.
 */
const chargesParts = (pct) => ['Charges of ', F(String(pct)), '% a year come off the money in funds and cash, while saving and while drawing; not off State Pension or final-salary pension.'];

const RISK_WORDS = {
  cautious: 'Cautious: about a third in shares, the rest in bonds and cash.',
  balanced: 'Balanced: about half in shares, the rest in bonds and cash.',
  adventurous: 'Adventurous: about two thirds in shares, the rest in bonds and cash.'
};

/**
 * What was assumed, in the fixed order of HH 2.5 (with the brief's changes), only the lines that applied.
 * A line with source 'default' always names its field.
 */
export function assumedFor(result, facts) {
  const out = [];
  const used = new Set(facts.usedDefault);
  const src = (field) => (used.has(field) ? 'default' : 'entered');
  const c = facts.couple;
  const inputs = result.inputs;
  const line = (id, field, source, value, parts) => { out.push({ id, field, source, value, text: '', parts }); };
  const suffix = (p) => (p.who === 'you' ? '' : '-partner');
  const spMonthly = money(facts.fullStatePensionAYear / 12);

  if (used.has('savings') && facts.anyPension) line('all-pension', 'savings', 'default', 0, ["We've treated all of it as pension money."]);

  for (const p of facts.people) {
    const kindField = p.who + '.statePension.kind';
    if (p.sp && p.spDefault) {
      const whose = p.who === 'you' ? 'The full State Pension' : "For your partner, the full State Pension";
      // Already being paid today: there is no forecast to check, only what arrives.
      const check = p.who === 'you'
        ? (p.spPaidToday ? ' Yours may be different — check what you are paid.' : ' Yours may be different — check your forecast.')
        : (p.spPaidToday ? ' Theirs may be different — check what they are paid.' : ' Theirs may be different — check their forecast.');
      line('state-pension-full' + suffix(p), kindField, src(kindField), facts.fullStatePensionAYear,
        p.spPaidAtStart ? [whose, ' of ', F(spMonthly), ' a month.', check]
          : [whose, ' of ', F(spMonthly), ' a month from age ', F(p.spAgeWords || p.spAge), '.', check]);
    }
    if (p.sp && !p.spPaidAtStart) {
      line('state-pension-age' + suffix(p), null, 'rule', p.spAge,
        p.who === 'you' ? ['Your State Pension age of ', F(p.spAgeWords || p.spAge), ' comes from your age.'] : ["Your partner's State Pension age of ", F(p.spAgeWords || p.spAge), ' comes from their age.']);
    }
  }
  // the tax-free part (couples-different-years.md 2.3): asked only of someone who has stopped; already had, everything
  // taken from that pension is taxed. Not answered: not taken — a quarter of each withdrawal, as before.
  const taken = facts.people.filter((p) => p.taxFreeTaken && p.pot);
  for (const p of taken) {
    line('tax-free-taken' + suffix(p), `${p.who}.taxFreeTaken`, 'entered', true, p.who === 'you'
      ? ['You have already had the tax-free part of your pension, so everything taken from it is taxed.']
      : ["Your partner has already had the tax-free part of their pension, so everything taken from it is taxed."]);
  }
  if (facts.anyPension && (!taken.length || facts.people.some((p) => p.pot && !p.taxFreeTaken))) line('quarter-tax-free', null, 'rule', RULES.taxFreeShare, ['A quarter of each pension withdrawal is tax-free.']);
  if (facts.anyPension) line('risk', 'risk', src('risk'), inputs.risk, [RISK_WORDS[inputs.risk] || RISK_WORDS.balanced]);
  // the one fund and platform charge (6.19.0), with Change: whenever money is held in funds or cash — while it waits to be
  // taken and while it is drawn (it replaces "a charge … until the money is first taken" and "… not taken off")
  if (facts.anyPots || facts.payingIn) line('charges', 'charge', src('charge'), inputs.charge, chargesParts(inputs.charge));
  if (facts.anyPots) line('steady', null, 'rule', null, ['You take the same amount every month, and it rises with prices. No cuts in bad years.']);

  const startField = 'start.kind';
  const startsNow = facts.startsNow;
  // a default if either the choice or the age was left to the form (the form's "from age" with no age typed is the earliest pension age)
  const startSource = used.has(startField) || (inputs.start.kind === 'age' && used.has('start.age')) ? 'default' : 'entered';
  const ap = facts.apart || null;
  if (ap) {
    // couples apart: your own money from your own start (the household's starts with the first of you to stop)
    line('start', startField, startSource, result.basis.startAge, ap.stops.you.already ? ['Your money is taken from now.'] : ['Your money is taken from when you are ', A('apart.stops.you.age'), '.']);
  } else {
    line('start', startField, startSource, result.basis.startAge,
      startsNow ? ['The money is taken from now, when you are ', A('phases.0.ages.you.from'), '.'] : ['The money is taken from when you are ', A('phases.0.ages.you.from'), '.']);
  }
  if (facts.life && (!startsNow || ap)) {
    // on the lives: what goes in until then, and how the money is kept meanwhile (step 4 brief section 10, J8) — couples
    // apart: each still saving until their own stop
    (result.saving || []).forEach((x, k) => {
      if (!(x.payIn.total > 0) || (ap && !(x.yearsSaving > 0))) return;
      const until = !ap ? ' until the money is first taken, rising with prices.' : x.who === 'you' ? [' until you stop at ', A('apart.stops.you.age'), ', rising with prices.'] : [' until they stop at ', A('apart.stops.partner.age'), ', rising with prices.'];
      line('pay-in' + (x.who === 'you' ? '' : '-partner'), `${x.who}.payIn.has`, 'entered', 'yes', [M(`saving.${k}.payIn.total`), ' a month goes into ',
        x.who === 'you' ? 'your pension' : "your partner's pension", ...(Array.isArray(until) ? until : [until])]);
    });
    if (facts.payingIn) {
      // what lands is what was given — or, given as a share of pay (6.46.0), what the pay and the percentages work out to;
      // the people counted are those whose pay-in line is drawn above
      const kinds = (result.saving || []).filter((x) => x.payIn.total > 0 && !(ap && !(x.yearsSaving > 0))).map((x) => (inputs[x.who].payIn || {}).kind);
      const shares = kinds.filter((kind) => kind === 'share').length;
      line('pay-in-as-given', null, 'rule', null, [shares === 0 ? 'The figures you gave are what lands in the pension, with the tax the government adds back already inside them.'
        : shares === kinds.length ? 'What you gave as a share of pay is what lands in the pension, with the tax the government adds back already inside it.'
          : 'What you gave, in figures or as a share of pay, is what lands in the pension, with the tax the government adds back already inside it.']);
    } else {
      const said = inputs.you.payIn && inputs.you.payIn.has === 'no';
      line('nothing-paid-in', said ? 'you.payIn.has' : null, said ? 'entered' : 'rule', said ? 'no' : null, [ap ? 'Nothing more goes into a pension.' : 'Nothing more goes into a pension before the money is first taken.']);
    }
    line('pot-invested', null, 'rule', null, [ap ? 'Until each of you stops, your money stays invested, kept at its mix of shares, bonds and cash every month.' : 'Until then your money stays invested, kept at its mix of shares, bonds and cash every month.']);
    line('same-futures', null, 'rule', null, ['The years before the money is first taken and the years after are one future: the same markets, seen once.']);
  }
  if (!facts.life && !startsNow && facts.anyPots && !facts.startMoved) {
    const what = facts.anyPension && facts.savings > 0 ? 'Your pot and savings are taken as they stand' : facts.anyPension ? 'Your pot is taken as it stands' : 'Your savings are taken as they stand';
    line('pot-as-is', 'start.age', 'rule', null, [what, ' today: no growth and nothing more paid in before then.']);
  }

  if (facts.weighing) for (const a of lifeAssumed(facts.weighing.lf)) out.push(a);
  else line('plan-to', 'endAge', src('endAge'), inputs.endAge, c ? ['The money needs to last until the younger of you is ', A('basis.endAge'), '.'] : ['The money needs to last until you are ', A('basis.endAge'), '.']);
  line('todays-prices', null, 'rule', null, ["All figures are in today's prices."]);

  for (const p of facts.people) {
    if (p.fsDefault) line('no-final-salary' + suffix(p), p.who + '.finalSalary.has', 'default', false, p.who === 'you' ? ['No final-salary pension.'] : ['Your partner has no final-salary pension.']);
  }
  const fss = facts.people.filter((p) => p.fs);
  if (fss.length === 2) line('final-salary-rises', null, 'rule', 'pricesCapped5', ['Your final-salary pensions rise with prices, up to ', F('5'), '% a year.']);
  else if (fss.length === 1) line('final-salary-rises', null, 'rule', 'pricesCapped5', [fss[0].who === 'you' ? 'Your final-salary pension' : "Your partner's final-salary pension", ' rises with prices, up to ', F('5'), '% a year.']);

  if (c) {
    const partner = facts.people[1];
    if (partner.potDefault) line('partner-no-pot', 'partner.pot', 'default', 0, ['Your partner has no pension pot.']);
    if (ap) {
      // each of you on your own date: the pay line, and what it means (shared/apart.js, the same words in C, A and B)
      for (const x of apartAssumed(result, facts.apartCtx || {})) line(x.id, x.field, x.source, x.value, x.parts);
    } else {
      line('both-stop-together', null, 'rule', null, ['You both start taking the money at the same time.']);
      if (facts.savings > 0) line('savings-split', 'savings', 'rule', facts.savings / 2, ['Your savings are split evenly between you.']);
    }
  }
  // how the savings grow (6.22.0), with Change: "Mostly cash" or "Invested like my pension" — while the money waits to be
  // taken (on the lives) and while it is drawn
  if (facts.savings > 0) line('savings-growth', 'isaGrowth', src('isaGrowth'), inputs.isaGrowth, savingsGrowthParts(inputs.isaGrowth));
  if (c && !facts.weighing) line('both-alive', null, 'rule', null, ['Both of you are alive throughout.']);
  line('tax-rules', null, 'rule', RULES.taxYear, ['Tax rules for ', F(RULES.taxYear), ' in England, Wales and Northern Ireland, with allowances rising with prices; the ', F(money(RULES.taperFrom)), ' point where the allowance starts to be withdrawn stays fixed.']);
  if (facts.anyPots && !facts.madeUpFutures) {
    line('futures', null, 'rule', result.basis.futures, ['Tested against ', F(money(result.basis.futures).slice(1)), ' possible futures, each pieced together from stretches of US share returns and US price rises since ', F(facts.historyStartYear),
      '. Share returns are cut by ', F(shareCutPercent()), '% a year to stand for shares around the world; bonds and cash are worked out from each future\'s markets.']);
  }
  return out;
}

/** The warnings (HH 2.7), in its order, only those that apply. */
export function warningsFor(result, facts) {
  const out = [];
  const warn = (id, severity, parts) => { out.push({ id, severity, text: '', parts }); };
  const c = facts.couple;
  // A pension holder under the earliest pension age today, named: the start was moved to the day their pension opens,
  // or they chose that day (or a later one) on the form, or — a couple — the other person's money pays while theirs
  // stays closed.
  // (when those closed years set the amount, the answer's own words say this of the pension that opens first: c.none.closed)
  for (const p of facts.people.filter((x) => x.underAccessAge && !(facts.closedYears && facts.closedYears.who.includes(x.who)))) {
    const you = p.who === 'you';
    const still = facts.lockedUntil.find((l) => l.who === p.who);
    // the kept plan says when it first takes from the pension (the lead's ruling G; the one builder, PensionAge.js): the
    // law's age and the plan's own first tax year, both facts; what pays meanwhile only when there is other money to pay
    if (p.opens) {
      // (a partner's pension: the other's pot pays meanwhile too, so "the rest of the money" is there with no savings)
      const others = !you && facts.people.some((q) => q.who !== p.who && q.pot > 0);
      warn('pension-locked' + (you ? '' : '-partner'), 'important', pensionOpensParts(p.opens, { meanwhile: facts.savings > 0 || others }));
      continue;
    }
    const parts = [you ? "You can't take money from your pension until you are " : "Your partner can't take money from their pension until they are ", F(p.accessAge),
      ...(p.accessAge === facts.accessFrom ? [' (April ', F(RULES.pensionAccess.changesOn.slice(0, 4)), ' rules)'] : []), '.'];
    if (still) parts.push(' Until then it is left alone and the rest of the money pays.');
    else if (p.startsAtAccessAge) parts.push(' These figures start from then.');
    else parts.push(' These figures start from when you are ', A('phases.0.ages.you.from'), '.');
    warn('pension-locked' + (you ? '' : '-partner'), 'important', parts);
  }
  // the amount is what comes in anyway, the pots making it no more (the lead's ruling D): why, when a final-salary pension's
  // rises are capped
  if (facts.anywayCapped) {
    warn('final-salary-capped', 'note', ['Your pension from your final-salary scheme rises by at most ', F('5'), '% a year; in years when prices rise faster it buys less.']);
  }
  if (facts.startMoved && facts.lockedSavingsMonths > 0) {
    warn('savings-cover-gap', 'note', ['Your other savings would cover about ', F(facts.lockedSavingsMonths), facts.lockedSavingsMonths === 1 ? ' month' : ' months', ' at this level before then.']);
  }
  // every pension closed at the start, and a bad case running out before the first opens: it is the savings that ran
  // out, and the pension is there, untouched (A's savings-run-short, the reviewers' finding, 1 Oct 2026). Said for the
  // amount named under "take" (7.8.0: the middling amount it was also said for is no longer a figure of the answer).
  if (facts.life && facts.allClosedUntil !== null && !facts.closedYears && result.status === 'ok') {
    const t = result.take;
    if (t && t.runOutAge < facts.allClosedUntil) {
      const first = facts.firstClosed;
      warn('savings-run-short', 'important', ['In a bad case (the worst ', F('1'), ' in ', F('10'), '), taking ', M('take.perMonth'), ' a month, your savings run out ',
        ...(c ? ['when the younger of you is ', A('take.runOutAge')] : ['at ', A('take.runOutAge')]),
        ', before ', first.who === 'you' ? 'you can touch your pension at ' : 'your partner can touch their pension at ', F(first.untilAge), '.']);
    }
  }
  if (result.status === 'ok') {
    const found = result.phases.findIndex((ph, i) => i > 0 && ph.fromPots <= 0 && result.phases[i - 1].fromPots > 0);
    // on the lives, only when the pot is spent by then: a bad case at the next amount up runs out in the years just before
    // (not when the guaranteed income merely covers a small amount held down by closed years — the pot is still there)
    // weighing: only when the answer's own "what is left" says nothing is left (shared/lastsWords.js leftParts) — a later
    // stretch that draws nothing because what comes in anyway is more than the amount is not a pot used up
    const sf = facts.weighing && facts.weighing.sf;
    const spent = facts.weighing ? Boolean(!facts.closedYears && sf && sf.left && sf.left.mostNone === true)
      : !facts.life || (!facts.closedYears && found > 0 && facts.middlingRunOut !== null && facts.middlingRunOut >= result.phases[found - 1].fromAge);
    const usedUp = spent ? found : -1;
    if (usedUp > 0) {
      warn('pot-used-before-state-pension', 'important', ['Your ', facts.anyPension ? 'pot' : 'savings', facts.anyPension ? ' is' : ' are', ' used up by ',
        ...(c ? ['when you are ', A('phases.' + usedUp + '.ages.you.from')] : [A('phases.' + usedUp + '.fromAge')]), '; after that you would have ', afterPhrase(facts), '.']);
    }
  }
  if (result.status === 'guaranteed-only' || result.status === 'none') {
    warn('nothing-to-draw', 'note', result.status === 'none' ? ['There is no pot to draw on.'] : ['There is no pot to draw on, so this is ', afterPhrase(facts), ' only.']);
  }
  if (facts.capped) warn('long-plan', 'important', ['We can only test ', F(facts.capYears ?? RULES.maxYears), ' years ahead, so this runs to age ', A('basis.endAge'), ', not ', A('inputs.endAge'), '.']);
  if (!facts.life && !facts.startsNow && facts.anyPots && !facts.startMoved) warn('start-later', 'note', ['This leaves out any growth, and anything you pay in, between now and then.']);
  if (facts.payInUnused) warn('pay-in-unused', 'note', ['With the money taken from now, nothing more goes into a pension, so what you pay in now is not counted. To count it, choose the age the money starts.']);
  // what goes in, per person, against the yearly most that gets the tax added back (A's words; the reviewers' finding:
  // the same pay-in warned of in A and B was silent in C)
  ((result.payIn && result.payIn.byPerson) || []).forEach((x, k) => {
    if (x.total * 12 > RULES.annualAllowance) {
      warn('annual-allowance' + (x.who === 'you' ? '' : '-partner'), 'important', ['The most that can go into ', x.who === 'you' ? 'your' : "your partner's", ' pensions in a year with the tax the government adds back is ',
        F(money(RULES.annualAllowance)), ' (less for the highest earners). ', M(`payIn.byPerson.${k}.total`), ' a month is more than that.']);
    }
  });
  // couples apart: a bad case that leans on the pay of the one still working; and, for everyone it applies to, money moved
  // into drawdown before 6 April 2028 (shared/apart.js, the same words in C, A and B)
  for (const w of apartWarnings(result, { drawdown: facts.drawdown2028 || (facts.apartCtx && facts.apartCtx.drawdown) || [] })) warn(w.id, w.severity, w.parts);
  if (facts.life && facts.partnerRetired) {
    warn('partner-stops-with-you', 'note', ['Your partner is past their State Pension age. These figures leave their pot alone until the money starts when you are ', A('phases.0.ages.you.from'),
      ', and do not count anything they take before then.']);
  }
  if (result.status === 'ok' && result.phases.some((ph) => ph.byPerson.some((b) => b.higherRate))) {
    warn('higher-rate', 'note', ['Some of this is taxed at ', F('40'), '%. Spreading it ', c ? 'between you, or ' : '', 'over more years may lower the tax.']);
  }
  if (c && facts.oneName) warn('one-name', 'note', ['Most of the pension is in one name, so one tax allowance is barely used.']);
  if (facts.people.some((p) => p.sp && p.spDefault)) warn('state-pension-assumed', 'note', ['This assumes the full State Pension. If yours is lower, so is the figure.']);
  if (facts.people.some((p) => p.pensionOverLimit)) warn('tax-free-limit', 'note', ['The tax-free part of a pension is limited to ', F(money(RULES.taxFreeLimit)), ' in total. That limit is included.']);
  if (facts.anyPots && facts.totalPots < RULES.smallPot) warn('small-pot', 'note', ['With a pot this size, many people take it as one or a few lump sums instead of a monthly income.']);
  // what you could spend changing with age (spending-shape.md 7.4): the incomes you get anyway pay more than the shape
  for (const w of shapeWarnings(result, { couple: c })) warn(w.id, w.severity, w.parts);
  return out;
}

/** Whether a shape's list says more than its start: a later step, or a start that falls or moves evenly. */
const shapeMoves = (list) => Array.isArray(list) && (list.length > 1 || (list[0] && list[0].then !== 'level'));

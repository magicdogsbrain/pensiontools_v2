/**
 * The sentences of question D (research/v7/answer-D.md 6.2), what was assumed (6.3, a fixed order) and the warnings
 * (6.4). Every figure in a sentence is a reference into the result, so the screen can mark it; `text` is the parts
 * joined by format.js, and a test asserts the two agree. Everything here is read from the result object and a small
 * context of facts the result does not hold (`ctx`) — never from the engine.
 *
 * Plain English for someone who has stopped work (the `retired` scope of src/v7/copy/banned.js): no countdown, no
 * "when you retire", no "years to go"; ages for the future; "lasted in 9 futures out of 10" is the house phrase; "a bad
 * case" always with "(the worst 1 in 10)"; one "about" a sentence; never "will last", "safe" or "guaranteed".
 *
 * @typedef {object} Ctx
 * @property {string[]} usedDefault          paths whose value is the input list's default
 * @property {number} fullStatePensionAYear
 * @property {number} historyStartYear
 * @property {boolean} madeUpFutures         env.futureReturns (tests): the futures line is left out
 * @property {boolean} capped                the drawing years were cut at the cap (capYears: 45, or 60 while weighing)
 * @property {string[]} drawdown2028         who moves money into drawdown before 6 April 2028 at 55 or 56
 * @property {object} [pensionOpens]         per person, a pension still closed as the kept plan takes it: { accessAge,
 *                                           opensTaxYear } (the lead's ruling G)
 */
import { money, outOfTen, partsText, underNine } from '../shared/format.js';
import { shareCutPercent } from '../shared/futures.js';
import { RULES } from '../shared/rules.js';
import { statePensionLawOf } from '../shared/schemaParts.js';
import { savingsGrowthParts } from '../shared/savingsGrowth.js';
import { taxFreeGone } from './toHousehold.js';
import { pensionOpensPieces } from '../../services/PensionAge.js';
import { LEVEL_NAME, countingLead, asLongAs, chanceParts, asksForParts, fixedSentence, boldSentence, whenParts, howLongParts, howMuchParts, floorParts, leftParts, lifeAssumed, costParts } from '../shared/lastsWords.js';

const M = (key) => ({ key, kind: 'money' });
const A = (key) => ({ key, kind: 'age' });
const F = (fixed) => ({ fixed: String(fixed) });
const S = (id, parts, mark) => ({ id, text: '', parts: parts.flat().filter((p) => p !== '' && p != null), ...(mark ? { mark } : {}) });
const BAD_CAP = ['In a bad case (the worst ', F('1'), ' in ', F('10'), ')'];
const NINE = ['in ', F('9'), ' futures out of ', F('10')];

/** 'in only 6 futures out of 10' → parts, each count a fixed figure. */
function wordsParts(words) {
  return words.split(/(\d+)/).map((piece, i) => (i % 2 ? F(piece) : piece)).filter((p) => p !== '');
}
/** "in only 6 futures out of 10" — and "in just under 9 futures out of 10" for 85% to under 90%, so a count never reads as the careful 9. */
const lastedWords = (share) => (underNine(share) ? ['in just under ', F('9'), ' futures out of ', F('10')] : wordsParts(outOfTen(share).words));
/** The bare count after "against": "only 8", "just under 9", "9", "more than 9", "every one", "none", "fewer than 1". */
function shortCount(share) {
  const o = outOfTen(share);
  if (underNine(share)) return ['just under ', F('9')];
  if (o.words === 'in every future we tried') return ['every one'];
  if (o.words === 'in none of the futures we tried') return ['none'];
  if (o.words.startsWith('in more than')) return ['more than ', F('9')];
  if (o.words.startsWith('in fewer than')) return ['fewer than ', F('1')];
  if (o.only) return ['only ', F(o.count)];
  return [F(o.count)];
}
const VERDICT_WORD = { yes: 'yes', close: 'close', no: 'not' };
/** The year the tax year of an ISO day starts in (6 April). */
const taxYearOf = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return m > 4 || (m === 4 && d >= 6) ? y : y - 1; };
/** "Near the end age" (answer-D.md 6.4 d-end-near): the test covers this many years or fewer. */
export const END_NEAR_YEARS = 7;

/** Fills `text` from `parts` for every sentence, assumed line and warning of a result. */
export function finishTexts(result) {
  const fill = (s) => { if (s && s.parts) s.text = partsText(s.parts, result); };
  for (const s of Object.values(result.sentences || {})) (Array.isArray(s) ? s : [s]).forEach(fill);
  (result.assumed || []).forEach(fill);
  (result.warnings || []).forEach(fill);
  return result;
}

/** The facts of a result the sentences need, read from the result itself. */
export function factsOf(result, ctx = {}) {
  const inputs = result.inputs;
  const couple = inputs.household === 'couple' && Boolean(inputs.partner);
  const used = new Set(ctx.usedDefault || []);
  const people = (couple ? ['you', 'partner'] : ['you']).map((who) => {
    const p = inputs[who];
    const sp = p.statePension || { kind: 'full' };
    const fs = p.finalSalary || { has: false };
    // (7.36.0, one clock) the law's age for their age in years and months (StatePensionStart.spLawOf), never a whole year
    const law = statePensionLawOf(p.age, result.basis.today), spAge = law.years;
    const openAge = result.pensionOpens && typeof result.pensionOpens[who] === 'number' ? result.pensionOpens[who] : p.age;
    return {
      who, age: p.age, pot: (p.pot || 0) > 0,
      sp: sp.kind !== 'none', spDefault: sp.kind === 'full', spAge, spAgeWords: law.words, spPaid: sp.kind !== 'none' && law.at <= p.age,
      fs: Boolean(fs.has), fsAge: fs.has ? fs.fromAge : null, fsDefault: used.has(`${who}.finalSalary.has`),
      openAge, closed: (p.pot || 0) > 0 && openAge > p.age,
      // (the kept plan's own first open year, ruling G: null off the plan path)
      opens: ctx.pensionOpens && ctx.pensionOpens[who] ? ctx.pensionOpens[who] : null,
      taxFreeTaken: taxFreeGone(p.taxFreeTaken), taxFreeSome: p.taxFreeTaken === 'some'
    };
  });
  const younger = Math.min(...people.map((x) => x.age));
  const incomes = people.flatMap((x) => [...(x.sp ? [{ who: x.who, age: x.spAge, at: x.spAge - x.age + younger }] : []), ...(x.fs ? [{ who: x.who, age: x.fsAge, at: x.fsAge - x.age + younger }] : [])]);
  return {
    couple, people, used, younger, incomes,
    anySavings: (inputs.savings || 0) > 0,
    anyPension: people.some((x) => x.pot),
    money: result.status === 'ok',
    endAge: result.basis.endAge,
    fullStatePensionAYear: ctx.fullStatePensionAYear || 0, historyStartYear: ctx.historyStartYear || 1871,
    madeUpFutures: Boolean(ctx.madeUpFutures), capped: Boolean(ctx.capped), anywayCapped: Boolean(ctx.anywayCapped),
    ...(Number.isFinite(ctx.capYears) ? { capYears: ctx.capYears } : {}),
    drawdown2028: ctx.drawdown2028 || []
  };
}

/**
 * A pension still closed, as the kept plan takes it (the lead's ruling G; PensionAge.pensionOpensPieces, the one builder):
 * "You can take money from your pension from 57. This plan takes it from April 2031, the first tax year you start at 57 or
 * over" and, with `meanwhile`, "; until then your ISA and savings pay." (else "."). The age is the result's pensionOpens
 * figure when it is the same age; the month is said as it is.
 */
function opensParts(result, x, { meanwhile = true } = {}) {
  const w = pensionOpensPieces(x.opens);
  const age = result.pensionOpens && result.pensionOpens[x.who] === x.opens.accessAge ? A(`pensionOpens.${x.who}`) : F(x.opens.accessAge);
  const map = (list) => list.map((p) => (typeof p === 'string' ? p : p.date ? F(p.date) : age));
  return [...map(w.law), ' ', ...map(w.plan), ...(meanwhile ? map(w.meanwhile) : ['.'])];
}

/** "your State Pension and your final-salary pension": what carries on after the pots. */
function afterPhrase(facts) {
  const sps = facts.people.filter((x) => x.sp).length;
  const fss = facts.people.filter((x) => x.fs).length;
  const out = [];
  if (sps) out.push(sps === 2 ? 'your State Pensions' : 'your State Pension');
  if (fss) out.push(fss === 2 ? 'your final-salary pensions' : 'your final-salary pension');
  return out.join(' and ');
}

/** "your pot", "your pots", "your pot and savings": the money that pays in a phase. */
function potsPhrase(facts, phase) {
  const open = (x) => x.pot && !(phase && phase.byPerson.some((b) => b.who === x.who && b.locked));
  const [you, partner] = facts.people;
  const out = [];
  if (open(you) && partner && open(partner)) out.push('pots');
  else if (open(you)) out.push('pot');
  else if (partner && open(partner)) out.push("partner's pot");
  if (facts.anySavings) out.push('savings');
  return 'your ' + (out.length ? out.join(' and ') : 'savings');
}

const untilEnd = (facts) => (facts.couple ? ['until the younger of you is ', A('basis.endAge')] : ['until you are ', A('basis.endAge')]);
const runOutAt = (facts, key) => (facts.couple ? ['when the younger of you is ', A(key)] : ['at age ', A(key)]);

/** The phase lines: what pays which years, at the spend (`d.madeOf.*`, C's shape). */
function madeOfLines(result, facts) {
  const lines = [];
  const phases = result.phases || [];
  const at = (i) => `phases.${i}`;
  const from = (i) => (facts.couple ? ['From when you are ', A(`${at(i)}.ages.you.from`)] : ['From ', A(`${at(i)}.ages.you.from`)]);
  const span = (i) => (i + 1 < phases.length ? [...from(i), ' until ', A(`${at(i)}.ages.you.to`)] : from(i));
  phases.forEach((ph, i) => {
    if (ph.pensionOpen === false && ph.fromPension <= 0.005) {
      const closed = ph.byPerson.filter((b) => b.locked).map((b) => b.who);
      const whose = closed.length === 2 ? 'Your pensions' : closed[0] === 'partner' ? "Your partner's pension" : 'Your pension';
      // (one person whose plan says when it first takes from the pension: both facts, ruling G)
      const own = closed.length === 1 ? facts.people.find((x) => x.who === closed[0] && x.opens) : null;
      lines.push(S('d.madeOf.locked', [...span(i), ': ', M(`${at(i)}.shown.takeHome`), ' a month, all from your savings. ',
        ...(own ? opensParts(result, own, { meanwhile: false }) : [whose, " can't be touched until then."])]));
    } else {
      const items = [];
      const sp = ph.byPerson.filter((b) => b.statePension > 0).length === 2 ? 'State Pensions' : 'State Pension';
      if (ph.shown.statePension > 0) items.push([M(`${at(i)}.shown.statePension`), ' ', sp]);
      if (ph.shown.finalSalary > 0) items.push([M(`${at(i)}.shown.finalSalary`), ' final-salary pension']);
      if ((ph.shown.fromWork || 0) > 0) items.push([M(`${at(i)}.shown.fromWork`), ' from work']);
      const potsItem = ph.shown.fromPots > 0 ? [M(`${at(i)}.shown.fromPots`), ' from ', potsPhrase(facts, ph)] : null;
      if (!items.length && potsItem) {
        lines.push(S('d.madeOf.pots', phases.length === 1 ? ['All of it comes from ', potsPhrase(facts, ph), '.'] : [...span(i), ': ', M(`${at(i)}.shown.takeHome`), ' a month, all from ', potsPhrase(facts, ph), '.']));
      } else if (items.length || potsItem) {
        if (potsItem) items.push(potsItem);
        const parts = [];
        items.forEach((it, k) => { if (k > 0) parts.push(' + '); parts.push(...it); });
        lines.push(S('d.madeOf.mixed', [...(phases.length === 1 ? [] : [...span(i), ': ']), ...parts, '.']));
      } else {
        lines.push(S('d.madeOf.none', [...span(i), ': nothing yet.']));
      }
    }
    if (ph.tax >= 0.5) lines.push(S('d.madeOf.tax', ['Tax of ', M(`${at(i)}.tax`), ' a month is already taken off.']));
  });
  return lines;
}

/**
 * The sentences of a result (status 'ok', 'guaranteed-only' or 'none').
 * @param {object} result   the result so far: every figure filled in
 * @param {object} facts    factsOf(result, ctx)
 */
export function sentencesFor(result, facts) {
  const c = facts.couple;
  const out = {};
  const yes = result.verdict === 'yes';
  const lasts = result.runOutAge >= result.basis.endAge;

  if (result.status === 'none') {
    out.none = S('d.none', ['With no pot, no savings and no pension income there is nothing to test here. If your money is in ISAs or cash, put it under savings.']);
    return out;
  }
  // the headline: a verdict at the spend (answer-D.md 3.4), word for word A's stop-now row
  out.head = yes ? S('d.head.yes', ['Yes — ', M('spend.perMonth'), ' a month lasted'])
    : result.verdict === 'close' ? S('d.head.close', ['Close — ', M('spend.perMonth'), ' a month is tight'])
      : S('d.head.no', ['Not at ', M('spend.perMonth'), ' a month on these figures']);
  out.sub = S('d.sub', [c ? 'after tax between you, going up with prices, ' : 'after tax, going up with prices, ', ...untilEnd(facts)]);
  out.line = S(underNine(result.lasted) && !yes ? 'd.line.justUnder' : 'd.line',
    ['Spending ', M('spend.perMonth'), ' a month after tax, your money lasted ', ...untilEnd(facts), ' ', ...lastedWords(result.lasted), '.']);
  // the bad case; what carries on after the money has run out
  if (lasts) out.bad = S('d.bad.lasts', [...BAD_CAP, ' it still lasted ', ...untilEnd(facts), '.']);
  else {
    const after = afterPhrase(facts);
    const later = facts.incomes.filter((x) => x.at > result.runOutAge);
    const once = !after ? [] : !later.length ? [] : facts.incomes.length === 1 ? [' once it starts at ', F(later[0].age)] : [' once they have all started'];
    out.bad = S('d.bad', [...BAD_CAP, ' it would run out ', ...runOutAt(facts, 'runOutAge'), '.',
      ...(after && result.guaranteed.monthlyAfterTax > 0 ? [' After that you would have about ', M('guaranteed.monthlyAfterTax'), ' a month from ', after, ...once, '.'] : [])]);
  }
  // the careful amount beside the spend (3.4): more, about, or less — never contradicting the verdict
  const h = result.headroom || { kind: 'about' };
  if (result.status === 'ok') {
    const LM = 'levels.' + result.level + '.monthly';
    // (rulings D and I: the level is what comes in anyway, not an amount that lasted 9 times in 10)
    if (h.kind === 'anyway') out.headroom = S('d.anyway', ['About ', M(LM), ' a month comes in anyway.']);
    else if (h.kind === 'more') out.headroom = S('d.more', ['You could spend about ', M('headroom.perMonth'), ' a month more. About ', M(LM), ' a month lasted ', ...NINE, '.']);
    else if (h.kind === 'less') out.headroom = S('d.less', ['About ', M(LM), ' a month lasted ', ...NINE, '. That is about ', M('headroom.perMonth'), ' a month less than you spend now.']);
    else out.headroom = S('d.about', ['What you spend is about what lasted ', ...NINE, '.']);
    // "Could I spend more?" (3.5): the other two levels (7.8.0: the count's middling and good amounts are no longer
    // figures of the answer)
    out.levels = S('d.levels', ['At Careful, about ', M('levels.careful.monthly'), ' a month. At Bold, about ', M('levels.bold.monthly'), ' a month.']);
  } else {
    out.nothing = S('d.nothing', ['There is no pot to draw on, so this is ', afterPhrase(facts) || 'your pension income', ' only: ', M('guaranteed.monthlyAfterTax'), ' a month after tax once it has all started.']);
  }
  out.madeOf = madeOfLines(result, facts);

  // "Would some work help?" (3.6)
  const w = result.work;
  if (w) {
    const wLasts = w.runOutAge >= result.basis.endAge;
    out.work = S('d.work', ['Working until you are ', A('work.toAge'), ' on ', M('work.yearly'), ' a year before tax, ', M('spend.perMonth'), ' a month lasted ',
      ...lastedWords(w.lasted), ', against ', ...shortCount(result.lasted), ' without it.']);
    out.workBad = wLasts && lasts ? S('d.work.bad.both', [...BAD_CAP, ' it still lasted ', ...untilEnd(facts), ', with or without the work.'])
      : wLasts ? S('d.work.bad.lasts', [...BAD_CAP, ' it still lasted ', ...untilEnd(facts), ', instead of running out ', ...runOutAt(facts, 'runOutAge'), '.'])
        : S('d.work.bad', [...BAD_CAP, ' it would run out ', ...runOutAt(facts, 'work.runOutAge'), lasts ? '' : ' instead of ', ...(lasts ? [] : [A('runOutAge')]), '.']);
    out.workCareful = yes
      ? S('d.work.notNeeded', [M('spend.perMonth'), ' a month already lasted ', ...NINE, '. That work would let you spend about ', M('work.extra'), ' a month more.'])
      : S('d.work.careful', ['With that work, about ', M('work.monthly'), ' a month lasted ', ...NINE, '.']);
    out.workRows = (w.byYears || []).map((r, i) => S('d.work.row', ['Until ', A(`work.byYears.${i}.toAge`), ': lasted ', ...lastedWords(r.lasted), '; ',
      ...(r.runOutAge >= result.basis.endAge ? ['in a bad case (the worst ', F('1'), ' in ', F('10'), ') it still lasted ', ...untilEnd(facts), '.']
        : ['in a bad case (the worst ', F('1'), ' in ', F('10'), ') it would run out ', ...runOutAt(facts, `work.byYears.${i}.runOutAge`), '.'])]));
  }

  // "What if shares fell by a fifth?" (3.7)
  const f = result.fall;
  if (f) {
    const fLasts = f.runOutAge >= result.basis.endAge;
    out.fall = S('d.fall', ['If shares fell by a fifth tomorrow and you kept the same mix, ', M('spend.perMonth'), ' a month lasted ', ...lastedWords(f.lasted), '. ',
      ...(fLasts ? [...BAD_CAP, ' it still lasted ', ...untilEnd(facts), '.'] : [...BAD_CAP, ' it would run out ', ...runOutAt(facts, 'fall.runOutAge'), '.'])]);
    out.fallCareful = f.drop > 0
      ? S('d.fall.careful', ['After such a fall, about ', M('fall.monthly'), ' a month lasted ', ...NINE, ': ', M('fall.drop'), ' a month less than now.'])
      : S('d.fall.careful.same', ['After such a fall, about ', M('fall.monthly'), ' a month lasted ', ...NINE, ', the same as now.']);
    const after = afterPhrase(facts);
    if (after) out.fallUnchanged = S('d.fall.unchanged', [after.charAt(0).toUpperCase() + after.slice(1), ' would not change.']);
  }

  // "Now:" for Before / Now
  if (result.status === 'ok') {
    const count = lastedWords(result.lasted).map((x, i) => (i === 0 && typeof x === 'string' ? x.replace(/^in /, '') : x)).filter((x) => x !== '');
    out.change = S('d.change', ['Now: ', VERDICT_WORD[result.verdict], ' at ', M('spend.perMonth'), ' a month, ', ...count, '.']);
  }
  if (facts.weighing && result.status === 'ok') weighedSentences(out, result, facts);
  return out;
}

/**
 * 7.8.0, weighing (research/v7/replan-nov-2026.md 5; the build spec's 11): the verdict at the level said as a chance the
 * money lasts as long as you do, with the fixed-age line to the plan-to age beside it, Bold's consequence, the level's
 * amount said at its level (never "in 9 futures out of 10"), and what happens if the money runs out.
 */
function weighedSentences(out, result, facts) {
  const { lf, sf } = facts.weighing;
  const c = facts.couple;
  const level = result.level;
  const name = LEVEL_NAME[level];
  const at = level === 'bold' ? 'At Bold: ' : '';
  const v = result.verdict;
  const LM = 'levels.' + level + '.monthly';
  const shown = result.levels[level];
  out.head = v === 'yes' ? S('d.head.yes', [at, 'Yes — ', M('spend.perMonth'), ' a month'])
    : v === 'close' ? S('d.head.close', [at, 'Close — ', M('spend.perMonth'), ' a month is tight'])
      : S('d.head.no', [at, 'Not at ', M('spend.perMonth'), ' a month on these figures']);
  out.line = S('d.line.weighted', [countingLead(c), ', ', M('spend.perMonth'), ' a month after tax lasts ', asLongAs(c), ' ', ...chanceParts(result.chance.weighted),
    ...(v === 'close' ? asksForParts(level) : []), '.'], 'weighted');
  out.fixed = fixedSentence('d.fixed', result.chance.fixedAge, lf);
  if (level === 'bold') out.boldLine = boldSentence('d.bold', result.chance.weighted, lf);
  // the shortfall at the level's amount: when, how long, how much, and what comes in after it
  // (the bad case of the count at the spend gives way to when the money runs out at it: the same worst 1 in 10, and the
  // typical age beside it)
  const wp = whenParts(sf, lf);
  if (wp) out.bad = S('d.when', wp);
  const hl = howLongParts(sf, lf);
  if (hl) out.howLong = S('d.howLong', hl);
  const hm = howMuchParts(sf);
  if (hm) out.howMuch = S('d.howMuch', hm);
  const fp = floorParts(sf, lf);
  if (fp) out.floor = S('d.floor', fp);
  const lp = leftParts(sf, lf);
  if (lp) out.left = S('d.left', lp);
  // what the other levels ask for (spec 11, "Cost"), as C says it
  const cost = costParts(result.levels, level);
  if (cost.length) out.cost = S('d.cost', cost);
  // "Could I spend more?": the level's amount at its level, with its own fixed-age line in the same block
  const h = result.headroom || { kind: 'about' };
  const atLevel = ['At ', name, ', about ', M(LM), ' a month lasts ', asLongAs(c), ' ', ...chanceParts(shown.weighted), '.'];
  // (the level lifted to what comes in anyway, rulings D and I: said plainly as that, with its own chance — the chance it
  // keeps its buying power — never as room to spend more or less)
  out.headroom = h.kind === 'anyway' ? S('d.anyway', ['About ', M(LM), ' a month comes in anyway; it keeps its buying power ', asLongAs(c), ' ', ...chanceParts(shown.weighted), '.'], 'weighted')
    : h.kind === 'more' ? S('d.more', ['You could spend about ', M('headroom.perMonth'), ' a month more. ', ...atLevel], 'weighted')
    : h.kind === 'less' ? S('d.less', [...atLevel, ' That is ', M('headroom.perMonth'), ' a month less than you spend now.'], 'weighted')
      : S('d.about', ['What you spend is about what ', name, ' allows: ', ...chanceParts(shown.weighted), ', ', asLongAs(c), '.'], 'weighted');
  const fx = fixedSentence('x', shown.fixedAge, lf).parts;
  out.headroomFixed = S('d.more.fixed', ['At ', M(LM), ' a month: ', typeof fx[0] === 'string' ? fx[0].charAt(0).toLowerCase() + fx[0].slice(1) : fx[0], ...fx.slice(1)], 'fixed');
  if (result.work && out.workCareful) {
    out.workCareful = v === 'yes'
      ? S('d.work.notNeeded', [M('spend.perMonth'), ' a month is already within ', name, '. That work would let you spend about ', M('work.extra'), ' a month more.'])
      : S('d.work.careful', ['With that work, ', name, ' allows about ', M('work.monthly'), ' a month.']);
  }
  if (result.fall && out.fallCareful) {
    out.fallCareful = result.fall.drop > 0
      ? S('d.fall.careful', ['After such a fall, ', name, ' allows about ', M('fall.monthly'), ' a month: ', M('fall.drop'), ' a month less than now.'])
      : S('d.fall.careful.same', ['After such a fall, ', name, ' allows about ', M('fall.monthly'), ' a month, the same as now.']);
  }
  out.change = S('d.change', ['Now: ', VERDICT_WORD[v], ' at ', M('spend.perMonth'), ' a month, at ', name, '.']);
}

const RISK_WORDS = {
  cautious: 'Cautious, about a third in shares, the rest in bonds and cash.',
  balanced: 'Balanced, about half in shares, the rest in bonds and cash.',
  adventurous: 'Adventurous, about two thirds in shares, the rest in bonds and cash.'
};
const LEVEL_WORDS = { minimum: 'Minimum', moderate: 'Moderate', comfortable: 'Comfortable' };
const chargesParts = (pct) => ['Charges of ', F(String(pct)), '% a year come off the money in funds and cash; not off State Pension or final-salary pension.'];

/** What was assumed (answer-D.md 6.3), in a fixed order, only the lines that apply. A line with source 'default' always names its field. */
export function assumedFor(result, facts) {
  const out = [];
  const inputs = result.inputs;
  const used = facts.used;
  const src = (field) => (used.has(field) ? 'default' : 'entered');
  const line = (id, field, source, value, parts) => { out.push({ id, field, source, value, text: '', parts: parts.flat().filter((p) => p !== '' && p != null) }); };
  const c = facts.couple;
  const suffix = (x) => (x.who === 'you' ? '' : '-partner');

  line('d-from-today', null, 'rule', null, ['Everything is worked out from today, on what you have today.']);
  if (inputs.spend.kind === 'level') {
    line('spend-level', 'spend.level', 'entered', inputs.spend.level, [LEVEL_WORDS[inputs.spend.level], ': ', M('spend.perMonth'), ' a month for ', c ? 'a couple' : 'one person', ', from the Retirement Living Standards.']);
  }
  line('d-spend', 'spend.amount', 'entered', result.spend.perMonth, ['You spend ', M('spend.perMonth'), ' a month after tax, going up with prices, ', ...untilEnd(facts), '. No cuts in bad years.']);
  line('d-tax-year', null, 'rule', null, ['This tax year is worked out as if it started today.']);
  const spMonthly = money(facts.fullStatePensionAYear / 12);
  for (const x of facts.people) {
    const kindField = `${x.who}.statePension.kind`;
    if (x.sp && x.spDefault) {
      const whose = x.who === 'you' ? 'The full State Pension' : 'For your partner, the full State Pension';
      const check = x.who === 'you' ? ' Yours may be different — check your forecast.' : ' Theirs may be different — check their forecast.';
      line('state-pension-full' + suffix(x), kindField, src(kindField), facts.fullStatePensionAYear, x.spPaid ? [whose, ' of ', F(spMonthly), ' a month.', check] : [whose, ' of ', F(spMonthly), ' a month from age ', F(x.spAgeWords), '.', check]);
    }
    if (x.sp && !x.spPaid) line('state-pension-age' + suffix(x), null, 'rule', x.spAge, x.who === 'you' ? ['Your State Pension age of ', F(x.spAgeWords), ' comes from your age.'] : ["Your partner's State Pension age of ", F(x.spAgeWords), ' comes from their age.']);
  }
  // the tax-free part (answer-D.md 3.2): answered, never guessed
  for (const x of facts.people.filter((p) => p.pot)) {
    const field = `${x.who}.taxFreeTaken`;
    if (x.taxFreeSome) line('d-tax-free-some' + suffix(x), field, 'entered', 'some', [x.who === 'you' ? "You've had some of the tax-free part of your pension: " : "Your partner has had some of the tax-free part of their pension: ", "we've counted it as all taken, which is the cautious side."]);
    else if (x.taxFreeTaken) line('tax-free-taken' + suffix(x), field, 'entered', 'yes', x.who === 'you' ? ['You have already had the tax-free part of your pension, so everything taken from it is taxed.'] : ["Your partner has already had the tax-free part of their pension, so everything taken from it is taxed."]);
    else line('quarter-tax-free' + suffix(x), field, 'entered', 'no', x.who === 'you' ? ['A quarter of each withdrawal from your pension is tax-free.'] : ["A quarter of each withdrawal from your partner's pension is tax-free."]);
  }
  for (const x of facts.people.filter((p) => p.closed)) {
    line('pension-closed-until' + suffix(x), null, 'rule', x.openAge, x.opens ? opensParts(result, x) : x.who === 'you'
      ? ['Your pension is left alone until you are ', A('pensionOpens.you'), '; your savings pay until then.']
      : ["Your partner's pension is left alone until they are ", A('pensionOpens.partner'), '; the rest of the money pays until then.']);
  }
  if (facts.money) line('risk-drawing', 'risk', src('risk'), inputs.risk, ['Your money is held ', RISK_WORDS[inputs.risk].charAt(0).toLowerCase() + RISK_WORDS[inputs.risk].slice(1)]);
  if (facts.money) line('charges', 'charge', src('charge'), inputs.charge, chargesParts(inputs.charge));
  if (facts.weighing) for (const a of lifeAssumed(facts.weighing.lf)) out.push(a);
  else if (result.basis.endAgeDefaulted && inputs.endAge > 95) line('d-end-age', 'endAge', 'default', inputs.endAge, ['Your money is tested ', ...untilEnd(facts), ', five years on from ', c ? 'the younger of you' : 'your age today', '.']);
  else line('plan-to', 'endAge', src('endAge'), inputs.endAge, c ? ['The money needs to last until the younger of you is ', A('basis.endAge'), '.'] : ['The money needs to last until you are ', A('basis.endAge'), '.']);
  line('todays-prices', null, 'rule', null, ["All figures are in today's prices."]);
  for (const x of facts.people) {
    if (x.fsDefault) line('no-final-salary' + suffix(x), `${x.who}.finalSalary.has`, 'default', false, x.who === 'you' ? ['No final-salary pension.'] : ['Your partner has no final-salary pension.']);
  }
  const fss = facts.people.filter((x) => x.fs);
  if (fss.length === 2) line('final-salary-rises', null, 'rule', 'pricesCapped5', ['Your final-salary pensions rise with prices, up to ', F('5'), '% a year.']);
  else if (fss.length === 1) line('final-salary-rises', null, 'rule', 'pricesCapped5', [fss[0].who === 'you' ? 'Your final-salary pension' : "Your partner's final-salary pension", ' rises with prices, up to ', F('5'), '% a year.']);
  if (c) {
    if (used.has('partner.pot')) line('partner-no-pot', 'partner.pot', 'default', 0, ['Your partner has no pension pot.']);
    if (facts.anySavings) line('savings-split', 'savings', 'rule', null, ['Your savings are split evenly between you.']);
  }
  if (facts.anySavings) line('savings-growth', 'isaGrowth', src('isaGrowth'), inputs.isaGrowth, savingsGrowthParts(inputs.isaGrowth));
  if (result.work) line('d-work-tax', null, 'rule', null, ['Pay from work is taxed with your other income. National Insurance is not included.']);
  if (result.fall) line('d-fall', null, 'rule', null, ['In "What if shares fell?", shares fall by a fifth tomorrow, you keep the same mix, and the futures then run as usual.']);
  if (c && !facts.weighing) line('both-alive', null, 'rule', null, ['Both of you are alive throughout.']);
  line('tax-rules', null, 'rule', RULES.taxYear, ['Tax rules for ', F(RULES.taxYear), ' in England, Wales and Northern Ireland, with allowances rising with prices; the ', F(money(RULES.taperFrom)), ' point where the allowance starts to be withdrawn stays fixed.']);
  if (facts.money && !facts.madeUpFutures) {
    line('futures', null, 'rule', result.basis.futures, ['Tested against ', F(money(result.basis.futures).slice(1)), ' possible futures, each pieced together from stretches of US share returns and US price rises since ', F(facts.historyStartYear),
      '. Share returns are cut by ', F(shareCutPercent()), '% a year to stand for shares around the world; bonds and cash are worked out from each future\'s markets.']);
  }
  return out;
}

/** The warnings (answer-D.md 6.4), in a fixed order, only those that apply. */
export function warningsFor(result, facts) {
  const out = [];
  const warn = (id, severity, parts) => { out.push({ id, severity, text: '', parts: parts.flat().filter((p) => p !== '' && p != null) }); };
  const c = facts.couple;
  const endAge = result.basis.endAge;

  for (const x of facts.people.filter((p) => p.closed)) {
    // (the law's age and the plan's own first open year when the kept plan says it, ruling G)
    warn('pension-closed' + (x.who === 'you' ? '' : '-partner'), 'important', x.opens ? opensParts(result, x) : x.who === 'you'
      ? ["You can't take money from your pension until you are ", A('pensionOpens.you'), '. Until then your ISA and savings pay.']
      : ["Your partner can't take money from their pension until they are ", A('pensionOpens.partner'), '. Until then the rest of the money pays.']);
  }
  const closed = facts.people.filter((p) => p.closed);
  if (closed.length && result.status === 'ok') {
    const first = closed.reduce((b, x) => (!b || x.openAge - x.age < b.openAge - b.age ? x : b), null);
    // (when the kept plan says when it first takes from the pension, ruling G: the savings pay until that month, the start of
    // its first open tax year, run year `y` — the phases' age startAge + y)
    // (7.39.0) the month the kept plan first takes from the pension, on one clock in months (its first tax year's April when
    // a reading holds only that); `y` the run year it falls in
    const y = first.opens ? first.opens.opensTaxYear - taxYearOf(result.basis.today) : null;
    const until = first.opens ? (first.opens.opensOn ? [F(pensionOpensPieces(first.opens).date)] : ['April ', F(first.opens.opensTaxYear)]) : null;
    if (!facts.anySavings) warn('no-savings-for-gap', 'important', ['You have nothing outside a pension to live on until ', ...(until || [first.who === 'you' ? 'you are ' : 'your partner is ', A(`pensionOpens.${first.who}`)]), '.']);
    else if (result.verdict !== 'yes' && result.runOutAge < facts.younger + (until ? y : first.openAge - first.age)) {
      warn('d-savings-run-short', 'important', [...BAD_CAP, ' your savings run out ', ...runOutAt(facts, 'runOutAge'), ', before ',
        ...(until ? ['this plan takes from your pension, in ', ...until] : [first.who === 'you' ? 'you can touch your pension at ' : 'your partner can touch their pension at ', A(`pensionOpens.${first.who}`)]), '.']);
    }
  }
  // 55 or 56 on 6 April 2028 with the tax-free part not all taken (answer-D.md 6.4 d-2028): the 2028 rise is not modelled
  const d2028 = (facts.drawdown2028 || []).filter((who) => facts.people.some((x) => x.who === who && x.pot && !x.taxFreeTaken));
  if (d2028.length) warn('d-2028', 'important', ['Move into drawdown what you will need before ', F(RULES.pensionAccess.from), ' by ', F('5'), ' April ', F('2028'), ': after that, nothing new can be taken from your pension until you are ', F(RULES.pensionAccess.from), '.']);
  if (facts.capped) warn('long-plan', 'important', ['We can only test ', F(facts.capYears ?? RULES.maxYears), ' years ahead, so this runs to age ', A('basis.endAge'), ', not ', A('inputs.endAge'), '.']);
  if (result.status === 'ok' && (result.phases || []).some((ph) => ph.byPerson.some((b) => b.higherRate))) {
    warn('higher-rate', 'note', ['Some of this is taxed at ', F('40'), '%. Spreading it ', c ? 'between you, or ' : '', 'over more years may lower the tax.']);
  }
  if (c && result.status === 'ok' && (result.phases || []).length) {
    const you = result.inputs.you.pot || 0, partner = result.inputs.partner.pot || 0, total = you + partner;
    const first = result.phases[0];
    const other = (who) => first.byPerson.find((b) => b.who !== who);
    const share = [{ who: 'you', pension: you }, { who: 'partner', pension: partner }];
    if (total > 0 && share.some((x) => x.pension / total > 0.8 && other(x.who) && (other(x.who).statePension + other(x.who).finalSalary) * 12 < RULES.personalAllowance)) {
      warn('one-name', 'note', ['Most of the pension is in one name, so one tax allowance is barely used.']);
    }
  }
  if (facts.anywayCapped) warn('final-salary-capped', 'note', ['Your pension from your final-salary scheme rises by at most ', F('5'), '% a year; in years when prices rise faster it buys less.']);
  if (facts.people.some((x) => x.sp && x.spDefault)) warn('state-pension-assumed', 'note', ['This assumes the full State Pension. If yours is lower, so is the figure.']);
  if (result.status === 'ok' && facts.anyPension && (result.inputs.you.pot || 0) + (c ? result.inputs.partner.pot || 0 : 0) < RULES.smallPot) {
    warn('small-pot', 'note', ['With a pot this size, many people take it as one or a few lump sums instead of a monthly income.']);
  }
  if (result.work && result.work.yearly > 0) warn('d-work-mpaa', 'note', ['Once you have taken money from a pension that is taxed, the most you can pay into pensions and still get tax back is ', F(money(RULES.moneyPurchaseAllowance)), ' a year.']);
  // near the end age (6.4 d-end-near): the test covers seven years or fewer
  if (endAge - facts.younger <= END_NEAR_YEARS) warn('d-end-near', 'note', ['Your money is tested ', ...untilEnd(facts), '. You can test to a later age under more detail.']);
  return out;
}

/**
 * The sentences, what was assumed and the warnings of a result, written onto it and filled in. The result must hold
 * every figure already.
 */
export function textsFor(result, ctx = {}) {
  const facts = factsOf(result, ctx);
  facts.weighing = ctx.weighing || null;
  result.sentences = sentencesFor(result, facts);
  result.assumed = assumedFor(result, facts);
  result.warnings = warningsFor(result, facts);
  return finishTexts(result);
}

/**
 * The tax-year set-up, collapsed (research/v7/v6-usability-audit.md §2.7): it does not ask for tax bands the app
 * already knows (they are shown as "we assume … change"), "target salary" is "income before tax", the State Pension
 * line says the right thing when the pension is already in payment or the date is missing, and the questions sit on
 * as few screens as they allow — none lost.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('../src/firebase/index.js', () => ({ isFirebaseConfigured: () => false, isLoggedIn: () => false }));
const stress = {
  currentAge: 62, currentAgeAsOf: '2026-03-01', retired: true, firstTaxYear: 2027, shapeAgeNow: 64,
  spStartDate: '12 July 2030', spWeeklyAmount: 230, baseSalary: 40000, duration: 30,
  targetSchedule: [40000, 40000, 40000], strategyId: 'pots-and-valves', strategyParams: {}
};
let activePlan = null;   // (7.32.0) the plan open, for what the person said they take; none by default
vi.mock('../src/storage/ScenarioRepository.js', async (orig) => ({ ...(await orig()), getActiveStressSettings: async () => stress, getActiveScenarioAsync: async () => activePlan }));
import { statePensionLine, wizardScreens, bandsAssumptionText } from '../src/services/TaxYearWizardService.js';
import { initTaxYearWizard } from '../src/ui/components/TaxYearSetupWizard.js';
import { parse } from '../src/ui/inlineHandlers.js';

describe('the State Pension line says the right thing', () => {
  it('nothing in the plan: says so, never "0 years until"', () => {
    const t = statePensionLine({ amount: 0, monthly: 0, yearsUntil: 0, isReceiving: false, startDate: null }, '2026-09');
    expect(t).toBe('State Pension: not in your plan. You can add your forecast under Settings.');
    expect(t).not.toMatch(/0 years/);
  });
  it('a date but no amount', () => {
    const t = statePensionLine({ amount: 0, yearsUntil: 10, isReceiving: false, startDate: '12 July 2036' }, '2026-09');
    expect(t).toBe('State Pension: starts 12 July 2036. Your plan has no amount for it yet. You can add your forecast under Settings.');
  });
  it('already in payment', () => {
    const t = statePensionLine({ amount: 11973, monthlyFull: 997.75, yearsUntil: 0, monthsUntil: 0, isReceiving: true, startYm: '2024-05', startDate: '21 May 2024' }, '2026-09');
    expect(t).toBe('State Pension: £998 a month (£11,973 this tax year).');
  });
  it('starts later this tax year', () => {
    const t = statePensionLine({ amount: 4990, monthlyFull: 997.75, isReceiving: true, startYm: '2026-11', startDate: '21 November 2026' }, '2026-09');
    expect(t).toBe('State Pension: starts 21 November 2026, £998 a month (£4,990 this tax year).');
  });
  it('years away, with the months', () => {
    // 7.12.0: one fact with the simple view's: the amount a year and when, and that none is paid this tax year
    expect(statePensionLine({ amount: 11973, yearsUntil: 10, monthsUntil: 7, isReceiving: false, startDate: '12 July 2036' }, '2026-09')).toBe('State Pension: £11,973 a year from 12 July 2036. None is paid in 2026/27.');
    expect(statePensionLine({ amount: 11973, yearsUntil: 1, monthsUntil: 0, isReceiving: false, startDate: '12 July 2028' }, '2027-04')).toBe('State Pension: £11,973 a year from 12 July 2028. None is paid in 2027/28.');
  });
  it('the start month has passed but the year total is not yet counted: still "in payment", never 0 years', () => {
    const t = statePensionLine({ amount: 11973, monthlyFull: 997.75, yearsUntil: 0, monthsUntil: 0, isReceiving: false, startYm: '2026-05', startDate: '21 May 2026' }, '2026-09');
    expect(t).not.toMatch(/0 years/);
    expect(t).toBe('State Pension: £998 a month (£11,973 this tax year).');
  });
});

describe('the screens', () => {
  it('three screens, April or mid-year: this year, the tax-free top-up, confirm', () => {
    expect(wizardScreens({ isApril: true }).map((s) => s.key)).toEqual(['this-year', 'top-up', 'confirm']);
    expect(wizardScreens({ isApril: false }).map((s) => s.key)).toEqual(['this-year', 'top-up', 'confirm']);
  });
  it('the bands read as an assumption, in pounds', () => {
    expect(bandsAssumptionText({ pa: 12570, brl: 50270, hrl: 125140 })).toBe('We assume a tax-free allowance of £12,570, then 20% tax on income up to £50,270, 40% up to £125,140 and 45% above.');
  });
});

describe('the wizard on screen (jsdom)', () => {
  let box;
  beforeEach(() => { document.body.innerHTML = '<div id="w"></div>'; box = document.getElementById('w'); });
  const handlers = () => [...box.innerHTML.matchAll(/data-on-(?:click|change|input)="([^"]*)"/g)].map((m) => m[1]);
  const click = (action) => box.querySelector('[data-action="' + action + '"]').click();

  it('mid-year: one screen holds income so far, last year\'s CPI, income before tax, other income and the State Pension; the bands are an assumption you can change', async () => {
    await initTaxYearWizard(box, '2026-09', () => {});
    const html = box.innerHTML;
    expect(box.querySelectorAll('.wizard-dot').length).toBe(3);
    for (const id of ['wizIncomeToDate', 'wizTaxPaidToDate', 'wizCPI', 'wizSalary', 'wizOther', 'wizCgtUsed', 'wizPA', 'wizBRL', 'wizHRL']) expect(box.querySelector('#' + id), id).not.toBeNull();
    expect(html).toContain('Income before tax');
    expect(html).not.toMatch(/target salary/i);
    expect(html).toContain('We assume a tax-free allowance of £12,570');
    expect(html).toContain('<summary');   // the bands sit behind "change"
    expect(html).toMatch(/[Cc]hange/);
    expect(box.querySelector('#wizPA').value).toBe('12570');
    expect(html).toContain('State Pension');
    expect(html).not.toMatch(/0 years until/);
    for (const e of handlers()) expect(() => parse(e)).not.toThrow();
  });
  it('April: the same screen without the income-so-far boxes', async () => {
    await initTaxYearWizard(box, '2027-04', () => {});
    expect(box.querySelector('#wizIncomeToDate')).toBeNull();
    expect(box.querySelector('#wizSalary')).not.toBeNull();
    expect(box.querySelector('#wizPA')).not.toBeNull();
  });
  it('the words carry no jargon the audit flagged', async () => {
    await initTaxYearWizard(box, '2026-09', () => {});
    const seen = [box.innerHTML];
    click('next'); seen.push(box.innerHTML);
    for (const h of seen) { expect(h).not.toMatch(/\bBRL\b/); expect(h).not.toMatch(/\bUFPLS\b/); expect(h).not.toMatch(/target salary/i); }
  });
  it('screen 2: an income within the 20% band needs no top-up, and Next goes straight to confirm', async () => {
    await initTaxYearWizard(box, '2027-04', () => {});
    box.querySelector('#wizSalary').value = '40000';
    click('next');
    expect(box.innerHTML).toContain('No tax-free top-up is needed');
    expect(box.querySelector('#wizISA')).not.toBeNull();
    click('next');
    expect(box.innerHTML).toContain('Confirm');
    expect(box.innerHTML).toContain('Income before tax');
    expect(box.innerHTML).toContain('£40,000');
  });
  it('screen 2: an income above the band shows the top-up needed; typing less than that shows the choice on the same screen', async () => {
    await initTaxYearWizard(box, '2027-04', () => {});
    box.querySelector('#wizSalary').value = '70000';
    click('next');
    expect(box.innerHTML).toMatch(/you need about £[\d,]+ from your ISA or savings/);
    const isa = box.querySelector('#wizISA');
    expect(box.querySelector('input[name="taxChoice"]')).toBeNull();   // enough is pre-filled: no choice to make
    isa.value = '1000'; isa.dispatchEvent(new Event('input', { bubbles: true }));
    expect(box.querySelectorAll('input[name="taxChoice"]').length).toBe(3);
    expect(box.innerHTML).toContain('Take the full £70,000 from the pension and pay 40% tax on the part above the band');
    box.querySelector('input[name="taxChoice"][value="reduced"]').checked = true;
    click('next');
    expect(box.innerHTML).toContain('Confirm');
    expect(box.innerHTML).toContain('£50,270');
  });
  it('screen 2: short and nothing chosen: it asks before going on', async () => {
    await initTaxYearWizard(box, '2027-04', () => {});
    box.querySelector('#wizSalary').value = '70000';
    click('next');
    const isa = box.querySelector('#wizISA'); isa.value = '0'; isa.dispatchEvent(new Event('input', { bubbles: true }));
    click('next');
    expect(box.innerHTML).toContain('Choose one of the three');
    expect(box.querySelector('#wizISA')).not.toBeNull();
  });
  it('(7.32.0) ISA and savings of £0: the need is said, nothing is proposed from an ISA, and the choice is between two', async () => {
    await initTaxYearWizard(box, '2027-04', () => {}, { topUpHeld: 0 });
    box.querySelector('#wizSalary').value = '70000';
    click('next');
    expect(box.innerHTML).not.toMatch(/you need about £[\d,]+ from your ISA or savings/);
    expect(box.textContent).toMatch(/would have to come from an ISA or savings this tax year\. The month you are working out says your ISA and savings hold £0, so nothing is proposed from them: choose below\./);
    expect(box.querySelector('#wizISA').value).toBe('0');
    expect([...box.querySelectorAll('input[name="taxChoice"]')].map((x) => x.value)).toEqual(['reduced', 'inefficient']);
    expect(box.innerHTML).not.toMatch(/Top up £/);
    click('next');
    expect(box.innerHTML).toContain('Choose one of the two');
    box.querySelector('input[name="taxChoice"][value="inefficient"]').checked = true;
    click('next');
    expect(box.innerHTML).toContain('Confirm');
    expect(box.textContent).toMatch(/Tax-free top-up this year£0/);
    expect(box.innerHTML).not.toContain('ISA or savings <span');
  });
  it('(7.32.0) what you said you take: offered beside the plan’s figure, said as yours; the box changes only when you press', async () => {
    const day = new Date(); const ty = day.getMonth() > 3 || (day.getMonth() === 3 && day.getDate() >= 6) ? day.getFullYear() : day.getFullYear() - 1;
    activePlan = { id: 'KimTakes', takingNow: { monthly: 2400, rises: 'prices', untilTaxYear: ty + 3, saidOn: '2026-12-03' } };
    try {
      await initTaxYearWizard(box, '2027-04', () => {});
      const before = box.querySelector('#wizSalary').value;
      const t = box.querySelector('#wizTaking');
      expect(t).not.toBeNull();
      expect(t.textContent).toMatch(/What you said you take: £2,400 a month from your pension \(said on 3 December 2026, until \d{4}\/\d{2}\)\./);
      expect(t.textContent).toContain('Your plan’s figure is the one above; you can set this year up on either.');
      expect(box.querySelector('#wizSalary').value).toBe(before);   // never replaced on its own
      click('useTaking');
      expect(box.querySelector('#wizSalary').value).toBe('28800');
    } finally { activePlan = null; }
  });
  it('(the note list, B) the first screen says what is taken and kept and the plan’s month from the pension for the year, as This period does (made-up Jo)', async () => {
    const { joTakePlan, JO_TAKE_NOW } = await import('./helpers/joTake.js');
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(JO_TAKE_NOW);
    activePlan = joTakePlan();
    try {
      await initTaxYearWizard(box, '2026-12', () => {});
      expect(box.querySelector('[data-setup-take]').textContent).toBe('You take £1,900 a month from your pension.');
      expect(box.querySelector('[data-setup-plan-month]').textContent).toBe('Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income).');
      activePlan = joTakePlan({ kept: false });
      await initTaxYearWizard(box, '2026-12', () => {});
      expect(box.querySelector('[data-setup-take]')).toBeNull();
      expect(box.querySelector('[data-setup-plan-month]').textContent).toBe('Your plan sets out £1,750 a month from your pension (£24,000 a year in all, less £3,000 of other income).');
      activePlan = null;
      await initTaxYearWizard(box, '2026-12', () => {});
      expect(box.querySelector('[data-setup-plan-month]')).toBeNull();   // no plan open: as before
    } finally { activePlan = null; vi.useRealTimers(); }
  });
  it('Back from confirm returns to the top-up, and from there to the first screen with the answers kept', async () => {
    await initTaxYearWizard(box, '2026-09', () => {});
    box.querySelector('#wizIncomeToDate').value = '18000';
    box.querySelector('#wizSalary').value = '40000';
    click('next'); click('next');
    expect(box.innerHTML).toContain('Confirm');
    click('back'); expect(box.querySelector('#wizISA')).not.toBeNull();
    click('back'); expect(box.querySelector('#wizIncomeToDate').value).toBe('18000');
    expect(box.querySelector('#wizSalary').value).toBe('40000');
  });
  it('Cancel tells the caller', async () => {
    const cb = vi.fn();
    await initTaxYearWizard(box, '2026-09', cb);
    click('cancel');
    expect(cb).toHaveBeenCalledWith({ completed: false, cancelled: true });
  });
});

import { calculateEmiSchedule } from '../emi';
import { sumMoney, moneyStr } from '../money';

describe('EMI Schedule Calculations', () => {
  it('calculates FLAT_RATE EMI and reconciles principal + interest to the exact paisa', () => {
    const plan = calculateEmiSchedule({
      principal: '24000.00',
      annualInterestRate: '12.00',
      tenureMonths: 12,
      processingFee: '500.00',
      method: 'FLAT_RATE',
      firstDueDate: '2026-01-10',
    });

    // 24000 * 12% * 1 year = 2880 interest; total = 26880; 26880 / 12 = 2240.00
    expect(plan.totalInterest).toBe('2880.00');
    expect(plan.totalPayable).toBe('26880.00');
    expect(plan.emiAmount).toBe('2240.00');
    expect(plan.lastDueDate).toBe('2026-12-10');
    expect(plan.installments).toHaveLength(12);

    const sumPrincipal = sumMoney(plan.installments.map((i) => i.principalComponent));
    const sumInterest = sumMoney(plan.installments.map((i) => i.interestComponent));
    const sumDue = sumMoney(plan.installments.map((i) => i.amountDue));
    expect(moneyStr(sumPrincipal)).toBe('24000.00');
    expect(moneyStr(sumInterest)).toBe('2880.00');
    expect(moneyStr(sumDue)).toBe('26880.00');
  });

  it('calculates REDUCING_BALANCE EMI with exact principal reconciliation', () => {
    const plan = calculateEmiSchedule({
      principal: '20000.00',
      annualInterestRate: '18.00',
      tenureMonths: 6,
      method: 'REDUCING_BALANCE',
      firstDueDate: '2026-01-31',
    });

    expect(plan.installments).toHaveLength(6);
    // Clamps Jan 31 + 1 month -> Feb 28 (2026 is non-leap)
    expect(plan.installments[1].dueDate).toBe('2026-02-28');

    const sumPrincipal = sumMoney(plan.installments.map((i) => i.principalComponent));
    const sumInterest = sumMoney(plan.installments.map((i) => i.interestComponent));
    const sumDue = sumMoney(plan.installments.map((i) => i.amountDue));
    expect(moneyStr(sumPrincipal)).toBe('20000.00');
    expect(moneyStr(sumDue)).toBe(moneyStr(sumMoney([sumPrincipal, sumInterest])));
  });

  it('calculates ZERO_COST EMI with remainder absorbed in last installment', () => {
    const plan = calculateEmiSchedule({
      principal: '10000.00',
      annualInterestRate: '0',
      tenureMonths: 3,
      method: 'ZERO_COST',
      firstDueDate: '2026-03-05',
    });

    expect(plan.totalInterest).toBe('0.00');
    expect(plan.totalPayable).toBe('10000.00');
    expect(plan.installments.map((i) => i.amountDue)).toEqual(['3333.33', '3333.33', '3333.34']);
  });
});

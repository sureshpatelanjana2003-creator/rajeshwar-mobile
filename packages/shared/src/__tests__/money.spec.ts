import { addMoney, subMoney, mulMoney, divMoney, sumMoney, formatINR, moneyStr } from '../money';

describe('Money arithmetic & Indian Rupee formatting', () => {
  it('avoids floating-point precision drift (0.1 + 0.2)', () => {
    expect(moneyStr(addMoney('0.10', '0.20'))).toBe('0.30');
    expect(moneyStr(subMoney('30000', '10000'))).toBe('20000.00');
    expect(moneyStr(subMoney('20000', '5000'))).toBe('15000.00');
  });

  it('rounds HALF_UP to 2 decimal places accurately', () => {
    expect(moneyStr(mulMoney('199.99', '1.5'))).toBe('299.99');
    expect(moneyStr(divMoney('10000', '3'))).toBe('3333.33');
    expect(moneyStr(sumMoney(['10000.50', '5000.25', '250.25']))).toBe('15251.00');
  });

  it('formats numbers using Indian numbering system (lakhs/crores)', () => {
    expect(formatINR('500')).toBe('₹500.00');
    expect(formatINR('15000')).toBe('₹15,000.00');
    expect(formatINR('125000')).toBe('₹1,25,000.00');
    expect(formatINR('12500000.5')).toBe('₹1,25,00,000.50');
    expect(formatINR('-25000')).toBe('-₹25,000.00');
  });
});

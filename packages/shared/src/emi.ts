import Decimal from 'decimal.js';
import { addMoney, moneyStr, subMoney, toMoney } from './money';

export type EmiCalculationMethod = 'FLAT_RATE' | 'REDUCING_BALANCE' | 'ZERO_COST';

export interface EmiScheduleInput {
  principal: Decimal.Value;
  annualInterestRate: Decimal.Value; // Percentage e.g. "12.00" for 12% p.a.
  tenureMonths: number;
  processingFee?: Decimal.Value;
  method: EmiCalculationMethod;
  firstDueDate: string; // YYYY-MM-DD
}

export interface EmiInstallmentLine {
  installmentNo: number;
  dueDate: string;
  principalComponent: string;
  interestComponent: string;
  amountDue: string;
}

export interface EmiScheduleResult {
  method: EmiCalculationMethod;
  principal: string;
  annualInterestRate: string;
  tenureMonths: number;
  processingFee: string;
  totalInterest: string;
  emiAmount: string;
  totalPayable: string;
  firstDueDate: string;
  lastDueDate: string;
  explanation: string;
  installments: EmiInstallmentLine[];
}

function addMonthsYYYYMMDD(dateStr: string, monthsToAdd: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetMonthIndex = m - 1 + monthsToAdd;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
  // Clamp day to last day of target month (e.g., Jan 31 + 1 month -> Feb 28/29)
  const lastDayOfMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDayOfMonth);
  const mm = String(targetMonth + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

/**
 * Generates an exact-paisa-reconciled EMI schedule.
 * Last installment absorbs any rounding remainder so SUM(principalComponent) == principal
 * and SUM(amountDue) == totalPayable.
 */
export function calculateEmiSchedule(input: EmiScheduleInput): EmiScheduleResult {
  const P = toMoney(input.principal);
  if (P.lte(0)) {
    throw new Error('EMI principal must be greater than 0');
  }
  const n = input.tenureMonths;
  if (!Number.isInteger(n) || n < 1 || n > 120) {
    throw new Error('Tenure months must be an integer between 1 and 120');
  }
  const rate = new Decimal(input.annualInterestRate ?? 0);
  if (rate.lt(0)) {
    throw new Error('Interest rate cannot be negative');
  }
  const fee = toMoney(input.processingFee ?? 0);
  if (fee.lt(0)) {
    throw new Error('Processing fee cannot be negative');
  }

  const installments: EmiInstallmentLine[] = [];
  let totalInterest = new Decimal(0);
  let totalPayable = new Decimal(0);
  let baseEmi = new Decimal(0);
  let explanation = '';

  if (input.method === 'ZERO_COST' || rate.isZero()) {
    totalInterest = new Decimal(0);
    totalPayable = P;
    baseEmi = P.dividedBy(n).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    let remainingPrincipal = P;
    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const principalComp = isLast ? remainingPrincipal : baseEmi;
      remainingPrincipal = subMoney(remainingPrincipal, principalComp);
      installments.push({
        installmentNo: i,
        dueDate: addMonthsYYYYMMDD(input.firstDueDate, i - 1),
        principalComponent: moneyStr(principalComp),
        interestComponent: '0.00',
        amountDue: moneyStr(principalComp),
      });
    }
    explanation = `Zero-cost / 0% EMI: Principal ₹${moneyStr(P)} divided equally across ${n} monthly installments (Processing fee ₹${moneyStr(fee)} recorded separately).`;
  } else if (input.method === 'FLAT_RATE') {
    // Flat Rate: Total Interest = P * (R / 100) * (n / 12)
    const years = new Decimal(n).dividedBy(12);
    totalInterest = P.times(rate.dividedBy(100)).times(years).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    totalPayable = addMoney(P, totalInterest);
    baseEmi = totalPayable.dividedBy(n).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const basePrincipal = P.dividedBy(n).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    let remainingPrincipal = P;
    let remainingInterest = totalInterest;

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const principalComp = isLast ? remainingPrincipal : basePrincipal;
      const interestComp = isLast
        ? remainingInterest
        : subMoney(baseEmi, principalComp).gte(0)
          ? subMoney(baseEmi, principalComp)
          : new Decimal(0);

      remainingPrincipal = subMoney(remainingPrincipal, principalComp);
      remainingInterest = subMoney(remainingInterest, interestComp);

      const amountDue = addMoney(principalComp, interestComp);
      installments.push({
        installmentNo: i,
        dueDate: addMonthsYYYYMMDD(input.firstDueDate, i - 1),
        principalComponent: moneyStr(principalComp),
        interestComponent: moneyStr(interestComp),
        amountDue: moneyStr(amountDue),
      });
    }
    explanation = `Flat Rate EMI: Total Interest = Principal (₹${moneyStr(P)}) × ${rate.toFixed(2)}% × (${n}/12) = ₹${moneyStr(totalInterest)}. Total Payable = ₹${moneyStr(totalPayable)} over ${n} months.`;
  } else {
    // REDUCING_BALANCE: EMI = P * r * (1+r)^n / ((1+r)^n - 1), r = annualRate / 1200
    const r = rate.dividedBy(1200);
    const onePlusR = new Decimal(1).plus(r);
    const factor = onePlusR.pow(n);
    const exactEmi = P.times(r).times(factor).dividedBy(factor.minus(1));
    baseEmi = exactEmi.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    let remainingPrincipal = P;
    let interestSum = new Decimal(0);

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const interestComp = remainingPrincipal.times(r).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const principalComp = isLast ? remainingPrincipal : subMoney(baseEmi, interestComp);
      const amountDue = addMoney(principalComp, interestComp);

      remainingPrincipal = subMoney(remainingPrincipal, principalComp);
      interestSum = addMoney(interestSum, interestComp);

      installments.push({
        installmentNo: i,
        dueDate: addMonthsYYYYMMDD(input.firstDueDate, i - 1),
        principalComponent: moneyStr(principalComp),
        interestComponent: moneyStr(interestComp),
        amountDue: moneyStr(amountDue),
      });
    }

    totalInterest = interestSum;
    totalPayable = addMoney(P, totalInterest);
    explanation = `Reducing Balance EMI: Monthly rate = ${rate.toFixed(2)}%/12. Standard EMI = ₹${moneyStr(baseEmi)} over ${n} months; total interest = ₹${moneyStr(totalInterest)}.`;
  }

  const lastDueDate = installments[installments.length - 1].dueDate;

  return {
    method: input.method,
    principal: moneyStr(P),
    annualInterestRate: rate.toFixed(2),
    tenureMonths: n,
    processingFee: moneyStr(fee),
    totalInterest: moneyStr(totalInterest),
    emiAmount: moneyStr(baseEmi),
    totalPayable: moneyStr(totalPayable),
    firstDueDate: input.firstDueDate,
    lastDueDate,
    explanation,
    installments,
  };
}

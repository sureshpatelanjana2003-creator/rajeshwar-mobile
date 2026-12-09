import Decimal from 'decimal.js';

// Configure high precision with standard financial rounding (HALF_UP)
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type MoneyInput = Decimal.Value;

/**
 * Convert any valid numeric/string/Decimal input to a fixed 2-decimal Money Decimal.
 */
export function toMoney(value: MoneyInput): Decimal {
  if (value === null || value === undefined || value === '') {
    throw new Error('Money value cannot be empty');
  }
  const d = new Decimal(value);
  if (!d.isFinite()) {
    throw new Error('Money value must be finite');
  }
  return d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/**
 * Serialize a MoneyInput to a canonical 2-decimal string (e.g. "15000.00").
 */
export function moneyStr(value: MoneyInput): string {
  return toMoney(value).toFixed(2);
}

export function addMoney(a: MoneyInput, b: MoneyInput): Decimal {
  return toMoney(a).plus(toMoney(b)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function subMoney(a: MoneyInput, b: MoneyInput): Decimal {
  return toMoney(a).minus(toMoney(b)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function mulMoney(a: MoneyInput, factor: MoneyInput): Decimal {
  return toMoney(a).times(new Decimal(factor)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function divMoney(a: MoneyInput, divisor: MoneyInput): Decimal {
  const div = new Decimal(divisor);
  if (div.isZero()) {
    throw new Error('Division by zero in financial calculation');
  }
  return toMoney(a).dividedBy(div).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function sumMoney(values: MoneyInput[]): Decimal {
  return values
    .reduce<Decimal>((acc, v) => acc.plus(toMoney(v)), new Decimal(0))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/**
 * Format an amount in Indian Rupee format (e.g., "₹1,25,000.00" or "-₹5,000.00").
 */
export function formatINR(value: MoneyInput, includeSymbol = true): string {
  const d = toMoney(value);
  const isNeg = d.isNegative();
  const absStr = d.abs().toFixed(2);
  const [intPart, decPart] = absStr.split('.');

  // Indian numbering system: last 3 digits, then groups of 2
  let formattedInt = intPart;
  if (intPart.length > 3) {
    const lastThree = intPart.slice(-3);
    const rest = intPart.slice(0, -3);
    const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedInt = `${groupedRest},${lastThree}`;
  }

  const sign = isNeg ? '-' : '';
  const symbol = includeSymbol ? '₹' : '';
  return `${sign}${symbol}${formattedInt}.${decPart}`;
}

import Decimal from 'decimal.js';

// HyperLiquid returns amounts as strings — use Decimal to avoid float drift
export function toDecimal(value: string | number): Decimal {
  return new Decimal(value || 0);
}

export function toNumber(value: Decimal, decimals = 4): number {
  return value.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toNumber();
}

export function sumDecimals(values: Decimal[]): Decimal {
  return values.reduce((acc, v) => acc.plus(v), new Decimal(0));
}

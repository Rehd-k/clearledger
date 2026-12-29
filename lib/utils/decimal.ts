import Decimal from "decimal.js";

/** Exact fixed-point money math — never use native JS number for currency. */
Decimal.set({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

export { Decimal };

export function money(value: Decimal.Value): Decimal {
  return new Decimal(value);
}

export function sumMoney(values: Decimal.Value[]): Decimal {
  return values.reduce<Decimal>((acc, value) => acc.plus(value), new Decimal(0));
}

export function formatMoney(value: Decimal.Value, fractionDigits = 2): string {
  return new Decimal(value).toFixed(fractionDigits);
}

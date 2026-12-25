// A dish shared between separate bills leaves a fraction (0.666667): shown with two decimals at most
export const showQuantity = (value: number) => String(Math.round(value * 100) / 100);
// Supplies are measured finer: 0.0125 kilos
export const showAmount = (value: number) => String(Math.round(value * 10000) / 10000);

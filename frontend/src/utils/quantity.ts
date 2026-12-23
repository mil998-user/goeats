// A dish shared between separate bills leaves a fraction (0.666667): shown with two decimals at most
export const showQuantity = (value: number) => String(Math.round(value * 100) / 100);

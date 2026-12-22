export const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
/** `median [min–max]`. */
export const cell = (values, digits = 1) =>
  `${median(values).toFixed(digits)} [${Math.min(...values).toFixed(digits)}–${Math.max(...values).toFixed(digits)}]`;
/** The change from `before` to `after`, in percent of `before`. */
export const delta = (before, after) =>
  before === 0
    ? 'n/a'
    : `${after <= before ? '−' : '+'}${Math.abs((1 - after / before) * 100).toFixed(0)}%`;

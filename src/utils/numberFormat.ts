// One number format for every coin and rupee amount: Indian digit grouping
// (6,340 and 1,00,000). Display only; stored and calculated values don't change.
export function formatNumber(value: unknown, maxFractionDigits = 0): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('en-IN', { maximumFractionDigits: maxFractionDigits });
}

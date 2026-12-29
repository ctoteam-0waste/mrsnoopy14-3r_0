/**
 * Money is always integer paise; KC is always integer coins.
 *
 * When a user pays partly with KC, the money left to pay is the unpaid share of the
 * rupee total, rounded up to the paise. This keeps "KC + money = total" exact in the
 * order's own terms (PRD test 4) even when products have different KC-to-rupee ratios.
 * Business rule to confirm with Prerana: per-product ratio vs one global KC rate.
 */
export function moneyForKc(totalKc: number, totalPaise: number, kcUsed: number): number {
  if (!Number.isInteger(kcUsed) || kcUsed < 0 || kcUsed > totalKc) {
    throw new RangeError(`kcUsed must be an integer between 0 and ${totalKc}`);
  }
  if (totalKc === 0) return totalPaise;
  return Math.ceil((totalPaise * (totalKc - kcUsed)) / totalKc);
}

export type PayMode = 'kc' | 'money' | 'both';

export function payMode(totalKc: number, kcUsed: number): PayMode {
  if (kcUsed === 0) return 'money';
  if (kcUsed >= totalKc) return 'kc';
  return 'both';
}

/** Razorpay will not take less than ₹1. */
export const MIN_ONLINE_PAYMENT_PAISE = 100;

export const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0 })}`;

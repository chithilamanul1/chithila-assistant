/**
 * Formats a numeric amount into Sri Lankan Rupees (LKR)
 * e.g. 2500 -> "LKR 2,500.00"
 */
export function formatLKR(amount: number): string {
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return `LKR ${formatted}`;
}

/**
 * Extracts numeric LKR amount from user text
 * e.g. "spent 4500 on lunch", "rs 1200", "lkr 350.50"
 */
export function parseLKRAmount(text: string): number | null {
  const clean = text.replace(/,/g, "");
  const match = clean.match(/(?:rs\.?|lkr|\b)\s*(\d+(?:\.\d{1,2})?)/i);
  if (match) {
    const val = parseFloat(match[1]);
    if (!isNaN(val) && val > 0) {
      return val;
    }
  }
  return null;
}

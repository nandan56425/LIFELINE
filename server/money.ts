/**
 * Format an integer amount of minor units (paise for INR, cents for USD) with the
 * currency's own grouping. INR uses the Indian locale so amounts read ₹1,23,456.78.
 */
export function formatMoney(cents: number, currency = 'INR', options: { decimals?: boolean } = {}): string {
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  // Whole amounts show no decimals (₹14,500); amounts with paise/cents always show two (₹20,755.10).
  const digits = options.decimals || cents % 100 !== 0 ? 2 : 0;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(cents / 100);
  } catch {
    const symbol = currency === 'INR' ? '₹' : `${currency} `;
    return `${symbol}${(cents / 100).toFixed(digits)}`;
  }
}

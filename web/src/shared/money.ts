const digits = (currency: string) => new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;

export function formatMoney(amount: number, currency = 'USD', locale = 'en-US') {
  const d = digits(currency), whole = amount % 10 ** d === 0;
  return new Intl.NumberFormat(locale, { style: 'currency', currency, ...(whole ? { minimumFractionDigits: 0 } : {}) }).format(amount / 10 ** d);
}

/** Reads "12.50" typed by a person. Returns null for anything unclear, never a guess. */
export function readMoney(text: string, currency = 'USD') {
  const d = digits(currency), m = /^\s*(\d{1,7})(?:\.(\d+))?\s*$/.exec(text), cents = m?.[2] ?? '';
  if (!m || cents.length > d) return null;
  return Number(m[1]) * 10 ** d + Number(cents.padEnd(d, '0') || 0);
}

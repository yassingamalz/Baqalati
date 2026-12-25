/**
 * Returns the code as stored in the catalog, or null if it is not a valid
 * retail barcode. A 12-digit UPC is the same number as an EAN-13 with a
 * leading zero, and scanners disagree on which one they report.
 */
export function normalizeEan(input: string): string | null {
  const digits = input.trim();
  if (!/^\d+$/.test(digits)) return null;
  const code = digits.length === 12 ? `0${digits}` : digits;
  if (code.length !== 8 && code.length !== 13) return null;

  let sum = 0;
  for (let i = 0; i < code.length - 1; i++) {
    const fromRight = code.length - 1 - i;
    sum += Number(code[i]) * (fromRight % 2 === 1 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10 === Number(code.at(-1)) ? code : null;
}

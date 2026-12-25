/** Arabic keyboards type ٠١٢٣ and "٫"; the rest of the app uses 0123 and ".". */
export const toLatinDigits = (text: string) =>
  text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".");

function parseDecimal(text: string, decimals: number): number | null {
  const value = toLatinDigits(text).trim().replace(",", ".");
  return new RegExp(`^\\d{1,7}(\\.\\d{0,${decimals}})?$`).test(value)
    ? Number(value)
    : null;
}

/** "12.5" pounds to 1250 piastres. */
export function parseMoney(text: string): number | null {
  const pounds = parseDecimal(text, 2);
  return pounds === null ? null : Math.round(pounds * 100);
}

/** Pieces or kilograms, to the gram. */
export const parseQuantity = (text: string) => parseDecimal(text, 3);

/** Used by both the phone and the server, so the two always agree. */
export const lineTotal = (unitPrice: number, quantity: number) =>
  Math.round(unitPrice * quantity);

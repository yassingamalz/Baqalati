import { toLatinDigits } from "./number";

/** Accepts Egyptian numbers as people type them and any number with a prefix. */
export function normalizePhone(input: string): string | null {
  const phone = toLatinDigits(input)
    .replace(/[\s().-]/g, "")
    .replace(/^00/, "+");
  if (/^01[0125]\d{8}$/.test(phone)) return `+2${phone}`;
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
}

/**
 * Better Auth identifies accounts by email, but shopkeepers sign in with their
 * phone. ".invalid" is a reserved domain, so nothing can ever be sent there.
 */
export const phoneToEmail = (phone: string) =>
  `${phone.slice(1)}@phone.baqalati.invalid`;

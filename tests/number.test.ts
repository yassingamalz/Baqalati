import { expect, test } from "vitest";
import { normalizeEan } from "@/lib/ean";
import { lineTotal, parseMoney, parseQuantity } from "@/lib/number";
import { normalizePhone } from "@/lib/phone";

test("barcodes are checked and UPC becomes EAN-13", () => {
  expect(normalizeEan("6221007026136")).toBe("6221007026136");
  expect(normalizeEan("6221007026137")).toBeNull();
  expect(normalizeEan("036000291452")).toBe("0036000291452");
  expect(normalizeEan("96385074")).toBe("96385074");
  expect(normalizeEan("https://example.com")).toBeNull();
});

test("money and weights accept Arabic digits and separators", () => {
  expect(parseMoney("12.5")).toBe(1250);
  expect(parseMoney("١٢٫٥٠")).toBe(1250);
  expect(parseMoney("0,29")).toBe(29);
  expect(parseMoney("12.345")).toBeNull();
  expect(parseMoney("-3")).toBeNull();
  expect(parseMoney("")).toBeNull();
  expect(parseQuantity("0.350")).toBe(0.35);
});

test("a weighed line is rounded to the piastre", () => {
  expect(lineTotal(18_000, 0.35)).toBe(6300);
  expect(lineTotal(999, 0.333)).toBe(333);
});

test("Egyptian phone numbers in any common form are the same account", () => {
  for (const typed of ["01012345678", "+201012345678", "0020 101 234 5678", "٠١٠١٢٣٤٥٦٧٨"]) {
    expect(normalizePhone(typed)).toBe("+201012345678");
  }
  expect(normalizePhone("0212345")).toBeNull();
});

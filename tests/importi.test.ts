// 14/12/2026 (lotto 3 punto 11): lettura degli importi all'italiana — STESSI casi di backend/tests/test_importi_italiani.py
import { describe, expect, test } from "vitest";
import { dec0, fmtDec, importoValido, parseDec, pulisciImporto } from "@/lib/importi";
import { leggiImporto, num } from "@/lib/assistenza-preventivo";
import { euro } from "@/lib/formato";

const CASI: [unknown, number | null][] = [["1.200", 1200], ["1.200,00", 1200], ["1200.5", 1200.5], ["1200,5", 1200.5], ["€ 1.200,50", 1200.5],
  ["1 200,50", 1200.5], ["28,50", 28.5], ["299", 299], ["0.500", 0.5], ["1200.000", 1200], ["12.500", 12500],
  ["1.200.000", 1200000], ["-35,00", -35], [299, 299], [28.5, 28.5], [1.125, 1.125], [null, null], ["", null],
  // casi dell'esame integrale (allegato 3)
  ["99,50", 99.5], ["150.50", 150.5], ["1.234,56", 1234.56], ["1.234", 1234], ["12,5", 12.5], ["€ 9,90", 9.9]];
const AMBIGUI = ["1,2,3", "12.34.5", "1.200.50", "12a", "1.20,5", ",5", "1.200,5,0"];

describe("parseDec (lettore unico)", () => {
  test.each(CASI)("%s → %s", (t, atteso) => {
    const v = parseDec(t);
    if (atteso === null) expect(v).toBeNull(); else expect(v).toBeCloseTo(atteso, 6);
  });
  test.each(AMBIGUI)("ambiguo «%s» → NaN (errore), mai 0", (t) => {
    expect(Number.isNaN(parseDec(t) as number)).toBe(true);
    expect(importoValido(t)).toBe(false);
  });
  test("leggiImporto del preventivo è lo stesso lettore", () => {
    for (const [t] of CASI) expect(Object.is(leggiImporto(t), parseDec(t))).toBe(true);
    for (const t of AMBIGUI) expect(Number.isNaN(leggiImporto(t) as number)).toBe(true);
  });
  test("dec0 e num: errore o vuoto → 0 (solo per i totali)", () => {
    expect(dec0("1.200.50")).toBe(0); expect(dec0("")).toBe(0); expect(dec0("1.234,5")).toBe(1234.5);
    expect(num("1.200")).toBe(1200);
  });
  test("campo che si sta scrivendo: la virgola resta virgola", () => {
    expect(pulisciImporto("€ 1.234,5x")).toBe("1.234,5");
    expect(fmtDec(12.5)).toBe("12,5");
  });
  test("formato euro unico con il punto delle migliaia", () => {
    expect(euro(1234.5)).toBe("1.234,50 €");
    expect(euro("1.200")).toBe("1.200,00 €");
    expect(euro(4144)).toBe("4.144,00 €");
    expect(euro(null)).toBe("—");
  });
});

// 01/01/2027 (verifica integrale D2): il negozio è chiuso anche nei festivi, non solo sabato e domenica.
import { describe, expect, it } from "vitest";
import { giornoLavorativo, inOrarioNegozio, pasqua } from "../src/lib/orario_negozio";

const roma = (s: string) => new Date(`${s}+01:00`);

describe("orario di negozio", () => {
  it("Pasqua calcolata", () => {
    expect(pasqua(2027)).toBe("03-28");
    expect(pasqua(2026)).toBe("04-05");
  });
  it("festivi chiusi", () => {
    for (const g of ["2027-01-01", "2027-01-06", "2027-03-29", "2027-06-29", "2027-12-08", "2027-12-25", "2027-12-26"]) {
      expect(giornoLavorativo(roma(`${g}T11:00:00`))).toBe(false);
    }
  });
  it("giorno feriale aperto in orario, chiuso fuori", () => {
    expect(inOrarioNegozio(roma("2027-01-04T11:00:00"))).toBe(true);     // lunedì
    expect(inOrarioNegozio(roma("2027-01-04T20:00:00"))).toBe(false);
    expect(inOrarioNegozio(roma("2027-01-02T11:00:00"))).toBe(false);    // sabato
    expect(inOrarioNegozio(roma("2027-01-01T11:00:00"))).toBe(false);    // Capodanno
  });
});

// 14/12/2026 (lotto 3 punto 11): totali di preventivo e carrello con sconto (stesse regole del backend)
import { describe, expect, test } from "vitest";
import { rowTotal, total, totalWith, totaleConSpedizione, type EstimateLine } from "@/lib/assistenza-preventivo";
import { totaleCarrello, totaleRiga } from "@/lib/carrello";

const riga = (p: unknown, x: Partial<EstimateLine> = {}): EstimateLine => ({ t: "voce", p, iva: false, listino: null, nota: null, opt: null, on: false, ...x } as EstimateLine);

describe("preventivo", () => {
  test("righe scritte all'italiana", () => {
    expect(total([riga("1.200"), riga("28,50")])).toBe(1228.5);
    expect(total([riga("1.234,50")])).toBe(1234.5);
  });
  test("riga «+IVA»: si somma il lordo", () => {
    expect(rowTotal(riga(100, { iva: true }))).toBe(122);
  });
  test("prezzo scritto male non vale niente nel totale (lo segnala il campo, il server risponde 400)", () => {
    expect(total([riga("1.200.50"), riga(50)])).toBe(50);
  });
  test("ipotesi alternative: conta solo quella scelta", () => {
    const r = [riga(50), riga(100, { opt: 0, on: true }), riga(300, { opt: 1, on: false })];
    expect(total(r)).toBe(150);
    expect(totalWith(r, 1)).toBe(350);
  });
  test("spedizione nel totale", () => {
    expect(totaleConSpedizione([riga(99.9)], 14)).toBe(113.9);
  });
});

describe("carrello della cassa con sconto in percentuale (come backend/cassa_api)", () => {
  test("riga con sconto", () => {
    expect(totaleRiga({ quantita: 2, prezzo: 49.9, sconto: 10 })).toBe(89.82);
    expect(totaleRiga({ quantita: 1, prezzo: 100 })).toBe(100);
  });
  test("sconto fuori scala limitato a 0-100", () => {
    expect(totaleRiga({ quantita: 1, prezzo: 100, sconto: 150 })).toBe(0);
    expect(totaleRiga({ quantita: 1, prezzo: 100, sconto: -5 })).toBe(100);
  });
  test("totale = somma arrotondata alla fine, come il backend", () => {
    const righe = [{ quantita: 3, prezzo: 0.335, sconto: 0 }, { quantita: 1, prezzo: 10, sconto: 15 }];
    // backend: round(sum(q * p * (1 - s/100)), 2)
    expect(totaleCarrello(righe)).toBe(Math.round((3 * 0.335 + 8.5) * 100) / 100);
  });
});

// 14/12/2026 (lotto 3 punto 11): chiave anti-doppione, ruoli del menu, bozza della scheda
import { describe, expect, test } from "vitest";
import { headerIdempotenza, nuovaChiave, varianteCarrello } from "@/lib/idempotenza";
import { DELLE_SCHEDE, voceVisibile } from "@/lib/menu";
import { bozzaDopoRicarica, bozzaInCorso, puoLasciareLaScheda, registraSchedaAperta } from "@/lib/bozzaScheda";

describe("chiave anti-doppione", () => {
  const righe = [{ descrizione: "Cavo", quantita: 1, prezzo: 19.9, sconto: 0 }];
  test("stesso carrello e stessi pagamenti → stessa variante (il secondo invio non fa un secondo scontrino)", () => {
    expect(varianteCarrello(righe, [{ modalita: "contanti", importo: 19.9 }])).toBe(varianteCarrello([{ ...righe[0] }], [{ modalita: "contanti", importo: 19.9 }]));
  });
  test("cambia riga, sconto o pagamento → variante diversa", () => {
    const base = varianteCarrello(righe);
    expect(varianteCarrello([{ ...righe[0], sconto: 10 }])).not.toBe(base);
    expect(varianteCarrello([{ ...righe[0], quantita: 2 }])).not.toBe(base);
    expect(varianteCarrello(righe, [{ modalita: "pos", importo: 19.9, pos_incasso_id: "x" }])).not.toBe(varianteCarrello(righe, [{ modalita: "pos", importo: 19.9 }]));
  });
  test("header: chiave:variante pulita e al massimo 100 caratteri; senza chiave niente header", () => {
    const k = nuovaChiave();
    expect(headerIdempotenza(k, "sc-abc 1/2")).toEqual({ "Idempotency-Key": `${k}:sc-abc12` });
    expect(headerIdempotenza(undefined, "x")).toEqual({});
    expect(headerIdempotenza("k".repeat(120))["Idempotency-Key"].length).toBe(100);
    expect(nuovaChiave()).not.toBe(nuovaChiave());
  });
});

describe("ruoli del menu", () => {
  const op = { admin: false, assistenzaOperatori: false };
  const opAbilitato = { admin: false, assistenzaOperatori: true };
  const titolare = { admin: true, assistenzaOperatori: false, bustePaga: true };
  test("GSX e Ricambi da ordinare solo a chi vede le schede", () => {
    for (const h of ["/assistenza/gsx-riparazioni", "/assistenza/ricambi-da-ordinare", "/assistenza", "/assistenza/gsx"]) {
      expect(DELLE_SCHEDE.has(h)).toBe(true);
      expect(voceVisibile(h, op)).toBe(false);
      expect(voceVisibile(h, opAbilitato)).toBe(true);
      expect(voceVisibile(h, titolare)).toBe(true);
    }
  });
  test("magazzino ricambi, cassa, magazzino e chat: tutti", () => {
    for (const h of ["/assistenza/magazzino-ricambi", "/cassa", "/magazzino", "/chat-apple"]) expect(voceVisibile(h, op)).toBe(true);
  });
  test("pagine del titolare nascoste agli operatori; buste paga solo con il permesso", () => {
    expect(voceVisibile("/statistiche/fatturato", op)).toBe(false);
    expect(voceVisibile("/statistiche/fatturato", titolare)).toBe(true);
    expect(voceVisibile("/buste-paga", { admin: true, assistenzaOperatori: true })).toBe(false);
    expect(voceVisibile("/buste-paga", titolare)).toBe(true);
  });
});

describe("bozza della scheda", () => {
  test("dopo una rilettura restano solo le modifiche vere", () => {
    const b = { note: "nuova nota", telefono: "333", preventivo_righe: [{ t: "x", p: "10" }] };
    const server = { note: "vecchia", telefono: "333", preventivo_righe: [{ t: "x", p: "10" }] };
    expect(bozzaDopoRicarica(b, server)).toEqual({ note: "nuova nota" });
    expect(bozzaDopoRicarica(b, null)).toBe(b);
  });
  test("cambio scheda: salva / esci senza salvare / resta", async () => {
    let sporca = true, salvata = false, scartata = false;
    const togli = registraSchedaAperta({ id: "a", sigla: "63700", sporca: () => sporca, salva: async () => { salvata = true; return true; }, scarta: () => { scartata = true; } });
    expect(bozzaInCorso()).toBe(true);
    expect(await puoLasciareLaScheda(async () => null, "b")).toBe(false);          // «Resta sulla scheda»
    expect(await puoLasciareLaScheda(async () => "ok", "b")).toBe(true);          // «Salva e continua»
    expect(salvata).toBe(true);
    expect(await puoLasciareLaScheda(async () => "altro", "b")).toBe(true);       // «Esci senza salvare»
    expect(scartata).toBe(true);
    expect(await puoLasciareLaScheda(async () => null, "a")).toBe(true);           // stessa scheda: nessuna domanda
    sporca = false;
    expect(await puoLasciareLaScheda(async () => null, "b")).toBe(true);           // niente da salvare
    togli();
    expect(bozzaInCorso()).toBe(false);
  });
  test("salvataggio non riuscito: si resta sulla scheda", async () => {
    const togli = registraSchedaAperta({ id: "a", sigla: "1", sporca: () => true, salva: async () => false, scarta: () => undefined });
    expect(await puoLasciareLaScheda(async () => "ok")).toBe(false);
    togli();
  });
});

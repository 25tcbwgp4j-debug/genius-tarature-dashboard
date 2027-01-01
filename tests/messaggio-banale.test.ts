// 01/01/2027 (verifica integrale D5): le chiusure non aspettano una risposta, le domande sì.
import { expect, test } from "vitest";
import { messaggioBanale } from "../src/lib/messaggio_banale";

test("chiusure, emoji e auguri sono banali", () => {
  for (const t of ["👍", "Grazie", "Grazie, riferisco", "Grazie mille a lei", "Buon anno !!!", "Tanti auguri e buone feste"]) {
    expect(messaggioBanale(t, "chat")).toBe(true);
  }
  expect(messaggioBanale("", "sticker")).toBe(true);
});

test("domande, frasi con contenuto e allegati restano", () => {
  for (const t of ["Grazie, quando è pronto?", "Ok ma il prezzo è 158?", "Grazie, passo domani alle 17 a ritirarlo e pago in contanti",
    "Il Mac non si accende"]) {
    expect(messaggioBanale(t, "chat")).toBe(false);
  }
  expect(messaggioBanale("", "image", true)).toBe(false);
  expect(messaggioBanale("Grazie", "chat", true)).toBe(false);
});

// 01/01/2027 (revisione Tarature): le conferme possono essere un «sì» al preventivo e restano tra le chat che aspettano
test("conferme restano visibili", () => {
  for (const t of ["Sì", "Ok", "Va bene", "Certo", "Perfetto", "D'accordo", "Ok grazie", "Perfetto grazie mille", "ok a domani", "Sì procedete"]) {
    expect(messaggioBanale(t, "chat")).toBe(false);
  }
});

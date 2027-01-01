// 31/12/2026 (S-51): tutti gli avvisi fissi della dashboard in poche chiamate condivise.
import { afterEach, beforeEach, expect, test, vi } from "vitest";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-30T10:00:00Z") });   // mercoledì, orario di negozio
  const w = { addEventListener: () => {}, removeEventListener: () => {}, location: { href: "", pathname: "/assistenza" } };
  vi.stubGlobal("window", w);
  vi.stubGlobal("document", { hidden: false, addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); });

test("un minuto di pagina ferma: al massimo 3 chiamate, le voci brevi ogni 20 s e le altre ogni 60 s", async () => {
  const chieste: string[][] = [];
  vi.stubGlobal("fetch", async (u: string) => {
    const voci = new URL(u, "http://x").searchParams.get("voci")!.split(",");
    chieste.push(voci);
    return { ok: true, status: 200, json: async () => Object.fromEntries(voci.map((v) => [v, { status: v === "autorizzazioni" ? 403 : 200, dati: {} }])) };
  });
  const { iscriviRiepilogo } = await import("@/lib/riepilogo");
  for (const v of ["bonifici", "stripe", "richiamare", "notifiche", "chat", "autorizzazioni", "dopo_bonifici", "dopo_documenti"] as const) iscriviRiepilogo(v, () => {});
  await vi.advanceTimersByTimeAsync(100);
  expect(chieste).toHaveLength(1);
  expect(chieste[0]).toHaveLength(8);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(chieste).toHaveLength(4);
  expect(chieste[1]).toEqual(["dopo_bonifici", "dopo_documenti"]);
  expect(chieste[2]).toEqual(["dopo_bonifici", "dopo_documenti"]);
  expect(chieste[3]).toHaveLength(8);
});

test("uscita e permesso tolto: i dati dell'utente precedente non restano", async () => {
  let stato = 200;
  vi.stubGlobal("fetch", async () => ({ ok: true, status: 200, json: async () => ({ bonifici: { status: stato, dati: { n: 5 } } }) }));
  const { iscriviRiepilogo, aggiornaRiepilogo, azzeraRiepilogo } = await import("@/lib/riepilogo");
  const visti: unknown[] = [];
  const via = iscriviRiepilogo("bonifici", (d) => visti.push(d));
  await vi.advanceTimersByTimeAsync(100);
  expect(visti).toEqual([{ n: 5 }]);
  stato = 403;
  await aggiornaRiepilogo("bonifici");
  expect(visti.at(-1)).toBeNull();
  stato = 200;
  const inViaggio = aggiornaRiepilogo("bonifici");
  azzeraRiepilogo();
  await inViaggio;
  expect(visti).toHaveLength(2);
  via();
  const dopo: unknown[] = [];
  iscriviRiepilogo("bonifici", (d) => dopo.push(d))();
  expect(dopo).toEqual([]);
});

test("attività: ogni scheda del browser ha la sua, le nuove partono dall'ultima scelta", async () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
  const locale = mem();
  const { attivitaSalvata, CHIAVE_ATTIVITA } = await import("@/lib/attivita");
  locale.setItem(CHIAVE_ATTIVITA, "tarature");
  const a = { localStorage: locale, sessionStorage: mem() };
  vi.stubGlobal("window", a);
  expect(attivitaSalvata()).toBe("tarature");
  locale.setItem(CHIAVE_ATTIVITA, "apple");           // un'altra scheda passa ad Apple
  expect(attivitaSalvata()).toBe("tarature");
  vi.stubGlobal("window", { localStorage: locale, sessionStorage: mem() });
  expect(attivitaSalvata()).toBe("apple");
});

// 01/01/2027 (verifica integrale D3): passo di 20 s solo sulle pagine dei pagamenti
test("passo veloce solo su home, schede, cassa, fatture, bonifici, sessioni", async () => {
  const { passoVeloceQui } = await import("@/lib/riepilogo");
  for (const p of ["/", "/assistenza", "/assistenza/scheda", "/cassa", "/fatturazione", "/bonifici-arrivati", "/sessioni/abc"]) {
    expect(passoVeloceQui(p)).toBe(true);
  }
  for (const p of ["/magazzino", "/utenti", "/statistiche/fatturato", "/buste-paga", "/audit", "/cassaforte"]) {
    expect(passoVeloceQui(p)).toBe(false);
  }
});

test("su /magazzino le voci brevi seguono il minuto: 60 s di pagina ferma = 1 chiamata in più", async () => {
  (globalThis as unknown as { window: { location: { pathname: string } } }).window.location.pathname = "/magazzino";
  const chieste: string[][] = [];
  vi.stubGlobal("fetch", async (u: string) => {
    const voci = new URL(u, "http://x").searchParams.get("voci")!.split(",");
    chieste.push(voci);
    return { ok: true, status: 200, json: async () => Object.fromEntries(voci.map((v) => [v, { status: 200, dati: {} }])) };
  });
  const { iscriviRiepilogo } = await import("@/lib/riepilogo");
  for (const v of ["bonifici", "dopo_bonifici", "dopo_documenti"] as const) iscriviRiepilogo(v, () => {});
  await vi.advanceTimersByTimeAsync(100);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(chieste).toHaveLength(2);
});

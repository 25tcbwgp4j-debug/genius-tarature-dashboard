// 31/12/2026 (S-51): tutti gli avvisi fissi della dashboard in poche chiamate condivise.
import { afterEach, beforeEach, expect, test, vi } from "vitest";

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-30T10:00:00Z") });   // mercoledì, orario di negozio
  const w = { addEventListener: () => {}, removeEventListener: () => {}, location: { href: "" } };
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

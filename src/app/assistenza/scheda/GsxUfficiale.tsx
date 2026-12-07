"use client";
// 16/11/2026 (Christian): RIPARAZIONE UFFICIALE APPLE — finché Christian non l'ha aperta in GSX la scheda non va al tecnico
// («Da aprire in GSX (Christian)»). Qui: l'avviso con la verifica di «Trova il mio» fatta da Apple (mai sulla parola del
// cliente), «Cerca in GSX» (legge la riparazione aperta sul seriale) e «Segna aperta» col numero Apple facoltativo.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Search, CheckCircle2, SkipForward } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchAPI } from "@/lib/api";
import type { Scheda } from "@/lib/assistenza";
import { ripDettaglio, ripScheda } from "@/lib/gsxRip";
import { chiediOperatore } from "@/components/Operatore";

const TITOLO = "Da aprire in GSX (Christian)";

export function daAprireGsx(s: Scheda): boolean {
  return s.avanzamento?.situazione?.titolo === TITOLO;
}

export function GsxUfficiale({ s, ro, operatore, onScheda }: { s: Scheda; ro: boolean; operatore: string; onScheda: (x: Scheda) => void }) {
  const [numero, setNumero] = useState("");
  const [busy, setBusy] = useState<"" | "cerca" | "segna" | "non_serve" | "annulla">("");
  // 07/12/2026 (Christian, 63637): il titolare può segnare che la riparazione NON va aperta in GSX (toglie il blocco)
  async function nonServe(annulla = false) {
    if (!operatore) { chiediOperatore(); return; }
    const motivo = annulla ? "" : (window.prompt("Perché non serve aprirla in GSX? (es. verifiche già fatte, lavoro solo in negozio)") || "").trim();
    if (!annulla && !motivo) return;
    setBusy(annulla ? "annulla" : "non_serve");
    try {
      const x: Scheda = await fetchAPI(`/api/assistenza/schede/${s.id}/gsx-aperta`, { method: "POST",
        body: JSON.stringify({ operatore, ...(annulla ? { annulla: true } : { non_serve: true, motivo }) }) });
      onScheda(x);
      toast.success(annulla ? "Tolto il segno «non serve aprirla in GSX»" : "Segnata da NON aprire in GSX: ora si assegna al tecnico");
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  }
  if (s.gsx_non_serve && !s.gsx_aperta_il) {
    if (s.stato !== "accettato") return null;
    return (
      <div className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-1.5 text-sm text-gray-800 dark:bg-gray-900 dark:text-gray-100" data-testid="gsx-non-serve">
        ⏭️ <b>Non serve aprirla in GSX</b>{s.gsx_non_serve.da ? ` · segnato da ${s.gsx_non_serve.da}` : ""}{s.gsx_non_serve.motivo ? `: ${s.gsx_non_serve.motivo}` : ""} — si può assegnare al tecnico.
        {!ro && <Button size="sm" variant="ghost" className="ml-2 h-6" disabled={!!busy} onClick={() => nonServe(true)}>{busy === "annulla" ? <Loader2 className="animate-spin" /> : null}Annulla</Button>}
      </div>);
  }
  if (!daAprireGsx(s) && !s.gsx_aperta_il) return null;
  if (s.gsx_aperta_il) {
    if (s.stato !== "accettato") return null;
    return (
      <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100" data-testid="gsx-aperta">
        ✅ Riparazione ufficiale Apple <b>aperta in GSX</b>{s.gsx_riparazione_apple ? <> · n. <b>{s.gsx_riparazione_apple}</b></> : " · ⚠️ senza numero (segnata a mano)"}
        {s.gsx_aperta_da ? ` · da ${s.gsx_aperta_da}` : ""}: si può assegnare al tecnico.
        <StatoGsx sid={s.id} />
      </div>);
  }
  const tv = s.gsx?.trova_verifica;
  const trova = tv?.stato === "non_attivo" ? { t: "disattivato (verificato da Apple)", c: "text-emerald-800 dark:text-emerald-300" }
    : tv?.stato === "attivo" ? { t: "ATTIVO: il cliente deve disattivarlo", c: "text-red-700 dark:text-red-300" }
      : { t: "non verificato da Apple: fai la Decodifica GSX o controllalo sul dispositivo", c: "text-amber-800 dark:text-amber-300" };
  async function chiama(cosa: "cerca" | "segna") {
    if (!operatore) { chiediOperatore(); return; }
    setBusy(cosa);
    try {
      const x: Scheda = await fetchAPI(`/api/assistenza/schede/${s.id}/gsx-aperta`, { method: "POST",
        body: JSON.stringify({ operatore, ...(cosa === "cerca" ? { cerca: true } : { numero: numero.trim() || undefined }) }) });
      onScheda(x);
      toast.success(`Riparazione ufficiale segnata aperta in GSX${x.gsx_riparazione_apple ? ` (n. ${x.gsx_riparazione_apple})` : ""}: ora si assegna al tecnico`);
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  }
  return (
    <div className="rounded-xl border-2 border-red-500 bg-red-50 p-3 text-sm text-red-950 dark:bg-red-950/30 dark:text-red-50" data-testid="gsx-da-aprire">
      <div className="text-base font-bold">👑 Da aprire in GSX (Christian)</div>
      <p className="mt-1">Riparazione <b>ufficiale Apple</b>: aprila in GSX prima di assegnarla al tecnico.</p>
      <StatoGsx sid={s.id} />
      <p className={`mt-1 font-medium ${trova.c}`}>«Trova il mio»: {trova.t}{tv?.verificato_il ? ` · ${new Date(tv.verificato_il).toLocaleString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}</p>
      {!ro && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={!!busy} onClick={() => chiama("cerca")}>{busy === "cerca" ? <Loader2 className="animate-spin" /> : <Search />}Cerca la riparazione in GSX</Button>
          <Input className="h-8 w-40 bg-white dark:bg-gray-900" placeholder="n. riparazione (G…)" value={numero} onChange={(e) => setNumero(e.target.value)} />
          <Button size="sm" variant="outline" disabled={!!busy || !/^G\d{9}$/i.test(numero.trim())} title="Serve il numero G della riparazione: Apple lo verifica (una bozza non vale)" onClick={() => chiama("segna")}>{busy === "segna" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}Segna aperta in GSX</Button>
          <Button size="sm" variant="ghost" disabled={!!busy} title="Solo il titolare: la riparazione non passa da Apple, togli il blocco e assegnala al tecnico" onClick={() => nonServe()}>{busy === "non_serve" ? <Loader2 className="animate-spin" /> : <SkipForward />}Non serve aprirla in GSX</Button>
        </div>)}
    </div>);
}

/** 30/11/2026 (Christian, 63550/G713116840): lo stato VERO in GSX della riparazione creata dal gestionale per questa scheda —
 *  una bozza «Salvata per dopo» non è una riparazione aperta. Rilegge Apple (se è stata inviata da GSX web la scheda si aggiorna). */
function StatoGsx({ sid }: { sid: string }) {
  const [r, setR] = useState<{ id: string; stato: string | null; descr: string | null } | null>(null);
  useEffect(() => {
    let vivo = true;
    ripScheda(sid).then(async (d) => {
      const ult = (d.riparazioni || []).filter((x) => x.ambiente === "prod").sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
      if (!ult || !vivo) return;
      setR({ id: ult.repair_id, stato: ult.stato, descr: ult.stato_descrizione });
      try { const x = await ripDettaglio(ult.repair_id, "prod", sid); if (vivo) setR({ id: ult.repair_id, stato: x.stato, descr: x.stato_descrizione }); } catch { /* resta il dato salvato */ }
    }).catch(() => {});
    return () => { vivo = false; };
  }, [sid]);
  if (!r) return null;
  const bozza = r.stato === "GX03", annullata = ["SCNC", "RCNC", "DELR"].includes(r.stato || "");
  return (
    <div className={`mt-1 rounded-md border px-2 py-1 text-sm font-medium ${bozza ? "border-amber-400 bg-amber-50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" : annullata ? "border-gray-300 bg-gray-50 text-gray-700 dark:bg-gray-900 dark:text-gray-200" : "border-emerald-400 bg-white/60 text-emerald-900 dark:bg-transparent dark:text-emerald-200"}`} data-testid="gsx-stato-vero">
      {bozza ? <>📝 In GSX c&apos;è solo la <b>BOZZA {r.id}</b> «Salvata per dopo»: <b>non ancora inviata ad Apple</b> (la invia Christian).</>
        : annullata ? <>✖️ Riparazione GSX {r.id}: {r.descr || r.stato}</>
          : <>🍏 Riparazione GSX <b>{r.id}</b> · {r.descr || r.stato}</>}
    </div>);
}

"use client";

// 01/12/2026 (Christian): FIRMA CON LA PENNA dalla scheda. Il banco preme «Fai firmare»: la richiesta va allo schermo firma
// aperto sulla Wacom (/firma); se non c'è, si apre una finestra nuova lì. Sotto: firme già fatte, «Vedi PDF», «Annulla».
// Visibile solo con Impostazioni → «Firma con la penna» in PROVA o ATTIVA.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PenLine, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { conferma } from "@/components/Conferma";
import { toastErrore } from "@/lib/errori";
import { assDocUrl, assFirmaAnnulla, assFirme, DOC_FIRMA, type FirmeScheda, type TipoFirma } from "@/lib/assistenza";
import { apriSchermoFirma, CANALE_FIRMA, type MessaggioFirma } from "@/lib/firmaPenna";

/** schermo firma vivo: si è fatto sentire negli ultimi 7 s (lo fa ogni 3 s) */
const vivo = (il: number) => Date.now() - il < 7000;

const ETICHETTA: Record<TipoFirma, string> = { accettazione: "accettazione", ritiro: "ritiro", riconsegna: "riconsegna (OpenCore)" };

export function FirmaPenna({ sid }: { sid: string }) {
  const [f, setF] = useState<FirmeScheda | null>(null);
  const [attesa, setAttesa] = useState<TipoFirma | null>(null);
  const presenteIl = useRef(0);
  const canale = useRef<BroadcastChannel | null>(null);

  const carica = useCallback(() => { assFirme(sid).then(setF).catch(() => setF(null)); }, [sid]);
  useEffect(carica, [carica]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const c = new BroadcastChannel(CANALE_FIRMA);
    canale.current = c;
    c.onmessage = (e: MessageEvent<MessaggioFirma>) => {
      const m = e.data;
      if (m?.k === "presente") presenteIl.current = Date.now();
      if (m?.k === "firmata" && m.sid === sid) { setAttesa(null); toast.success("Firma del cliente registrata"); carica(); }
    };
    c.postMessage({ k: "ping" } satisfies MessaggioFirma);
    return () => { c.close(); canale.current = null; };
  }, [sid, carica]);

  if (!f || f.modalita === "spento") return null;

  function faiFirmare(tipo: TipoFirma) {
    // schermo firma già aperto sulla Wacom (si fa sentire ogni 3 s) → la richiesta arriva lì; altrimenti finestra nuova
    if (vivo(presenteIl.current) && canale.current) {
      canale.current.postMessage({ k: "richiesta", sid, tipo } satisfies MessaggioFirma);
    } else if (!apriSchermoFirma(sid, tipo)) {
      toast.error("Il browser ha bloccato la finestra della firma: consenti le finestre a comparsa per questo sito");
      return;
    }
    setAttesa(tipo);
  }
  function annullaRichiesta() { canale.current?.postMessage({ k: "annulla" } satisfies MessaggioFirma); setAttesa(null); }
  async function annulla(fid: string, tipo: TipoFirma) {
    if (!(await conferma({ titolo: `Annullare la firma di ${ETICHETTA[tipo]}?`, testo: "Dal PDF sparisce e si può far firmare di nuovo.", ok: "Annulla la firma", pericolo: true }))) return;
    try { await assFirmaAnnulla(sid, fid); carica(); } catch (e) { toastErrore(e); }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50/60 px-2 py-1.5 text-sm dark:border-emerald-800 dark:bg-emerald-950/30"
      data-testid="firma-penna">
      <span className="font-semibold text-emerald-900 dark:text-emerald-100"><PenLine className="mr-1 inline size-4" />Firma con la penna</span>
      {f.modalita === "prova" && <span className="rounded bg-amber-200 px-1.5 text-xs font-semibold text-amber-950">PROVA</span>}
      {f.tipi.map(({ tipo }) => {
        const fatta = f.firme.find((x) => x.tipo === tipo);
        return (
          <span key={tipo} className="inline-flex items-center gap-1">
            <Button size="sm" variant={fatta ? "outline" : "default"} disabled={!!attesa} onClick={() => faiFirmare(tipo)}
              title={fatta ? "Già firmata: si può far firmare di nuovo (la firma vecchia si annulla)" : "La richiesta va allo schermo della Wacom"}>
              ✍️ {fatta ? "Rifirma" : "Fai firmare"} {ETICHETTA[tipo]}
            </Button>
            {fatta && <>
              <a className="text-xs underline" href={assDocUrl(sid, DOC_FIRMA[tipo])} target="_blank" rel="noreferrer"
                title={`Firmata il ${new Date(fatta.firmato_il).toLocaleString("it-IT")}`}>✅ vedi PDF</a>
              <button className="text-muted-foreground hover:text-red-700" title="Annulla questa firma" onClick={() => annulla(fatta.id, tipo)}><X className="size-3.5" /></button>
            </>}
          </span>);
      })}
      {attesa && <span className="inline-flex items-center gap-1 text-xs text-amber-900 dark:text-amber-200">
        ⏳ Il cliente sta firmando ({ETICHETTA[attesa]}) sulla Wacom…
        <button className="underline" onClick={annullaRichiesta}>annulla</button></span>}
      <button className="ml-auto text-xs text-muted-foreground underline" onClick={() => apriSchermoFirma()}
        title="Apre lo schermo firma: spostalo sulla Wacom e mettilo a schermo intero; resta lì in attesa">apri schermo firma</button>
    </div>
  );
}

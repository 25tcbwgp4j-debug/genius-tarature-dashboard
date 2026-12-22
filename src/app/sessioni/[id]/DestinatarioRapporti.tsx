"use client";

// RAPPORTI INTESTATI AL CLIENTE FINALE (22/12/2026, Christian — migrazione 261).
// Alcuni clienti (si parte da METRICLAB SRL) vogliono i rapporti di taratura intestati al LORO cliente finale
// (es. Domo impianti, Donnafugata); la fattura resta a loro. Impostazione del cliente, verificata in ogni sessione:
// - PromemoriaDestinatario: riquadro rosso «Manca il destinatario…» / verde «Rapporti intestati a: …»;
// - la generazione dei rapporti senza destinatario dà 409: AzioniSessione mostra il messaggio e
//   «Genera comunque intestati al cliente» (ignora_destinatario).
// Stesso schema della scansione dei rapporti (ScansioneRapporti.tsx).

import { Button } from "@/components/ui/button";
import { CheckCircle2, UserRoundX } from "lucide-react";
import type { StatoDestinatarioRapporti } from "@/lib/api";

/** id del riquadro del destinatario nella pagina sessione (il pulsante del promemoria ci porta lì) */
export const ID_RIQUADRO_DESTINATARIO = "destinatario-rapporti";

export function PromemoriaDestinatario({ stato }: { stato: StatoDestinatarioRapporti | null | undefined }) {
  if (!stato?.richiesto) return null;
  if (stato.impostato) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
        <CheckCircle2 className="size-4" />
        <span>🏷️ Rapporti intestati a: <b>{stato.nome_destinatario}</b> · fattura al cliente</span>
      </div>
    );
  }
  const vai = () => document.getElementById(ID_RIQUADRO_DESTINATARIO)?.scrollIntoView({ behavior: "smooth", block: "center" });
  return (
    <div className="flex flex-col gap-2 rounded-lg border-2 border-red-600 bg-red-50 p-3 sm:flex-row sm:items-center">
      <div className="flex-1">
        <p className="flex items-center gap-2 font-extrabold text-red-800">
          <UserRoundX className="size-5 shrink-0" /> Manca il destinatario: questo cliente vuole i rapporti intestati al suo cliente finale
        </p>
        <p className="text-sm text-red-950">
          Inserisci il destinatario dei rapporti (la fattura resta al cliente) prima di generare i rapporti.
        </p>
        {stato.note ? <p className="text-xs text-red-900/80">{stato.note}</p> : null}
      </div>
      <Button className="h-10 shrink-0 bg-red-700 text-white hover:bg-red-800 sm:w-56" onClick={vai}>
        Inserisci il destinatario
      </Button>
    </div>
  );
}

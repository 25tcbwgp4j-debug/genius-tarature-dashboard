"use client";

// 02/12/2026 (Christian): clienti che PAGANO A FINE MESE (Bagnetti, Flaminia Computer). A riparazione finita un clic:
// scheda PRONTO → FATTURA da pagare (scadenza a fine mese successivo) → scheda chiusa SPEDITO (la riporta Christian) →
// UN messaggio al cliente «finita, pronta, in riconsegna da parte nostra» con la fattura → in STAMPA scheda + copia fattura.
// Il backend salta i passi già fatti (/riconsegna-a-mano).
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { assAzione, eur, pagaFineMese, type Esito, type Scheda } from "@/lib/assistenza";
import { toastErrore } from "@/lib/errori";
import { Modale } from "./ui";

type Esito2 = { pronto?: { fatto?: boolean; gia_fatto?: boolean }; comunicazione?: Esito; fattura?: { numero: string; totale: number; scadenza?: string; gia_emessa?: boolean };
  stampa?: { scheda?: { id: string | null }; fattura?: { id: string } }; scheda: Scheda };

/** Visibile solo per i clienti a fine mese, con la riparazione finita (o già PRONTO) e la scheda ancora aperta. */
export function puoRiconsegnareAMano(s: Scheda): boolean {
  if (!pagaFineMese(s) || ["consegnato", "annullata", "in_arrivo"].includes(s.stato)) return false;
  return s.stato === "pronto" || (s.stato === "accettato" && s.riparazione_stato === "finita");
}

export function RiconsegnaFineMese({ s, operatore, ro, onFatto }: { s: Scheda; operatore: string | null; ro: boolean; onFatto: (s: Scheda) => void }) {
  const [apri, setApri] = useState(false);
  const [mail, setMail] = useState(true);
  const [wa, setWa] = useState(!s.cliente_no_whatsapp);
  const [conferma, setConferma] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fatto, setFatto] = useState<Esito2 | null>(null);
  if (ro || !puoRiconsegnareAMano(s)) return null;
  const giaPronto = s.stato === "pronto";
  async function vai() {
    if (!operatore) { toast.error("Scegli prima l'operatore"); return; }
    setBusy(true);
    try {
      const r = await assAzione(s.id, "riconsegna-a-mano", { operatore, invia_mail: mail, invia_wa: wa, conferma_lavorazione: conferma }) as Esito2;
      setFatto(r); onFatto(r.scheda);
      toast.success(`Scheda ${s.sigla} chiusa: fattura ${r.fattura?.numero ?? "—"}, in stampa scheda e fattura`);
    } catch (e) { toastErrore(e); } finally { setBusy(false); }
  }
  return <>
    <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-indigo-500 bg-indigo-50 px-3 py-2 text-sm text-indigo-950 dark:bg-indigo-950/40 dark:text-indigo-50" data-testid="riconsegna-fine-mese">
      <b>🚗 Cliente a FINE MESE: riparazione finita</b>
      <span className="text-xs">fattura da pagare + chiusura SPEDITO + messaggio «ve lo riportiamo noi» + stampa scheda e copia fattura</span>
      <Button size="sm" className="ml-auto bg-indigo-600 text-white hover:bg-indigo-700" onClick={() => { setFatto(null); setApri(true); }}>🚗 Riconsegno io</Button>
    </div>
    {apri && (
      <Modale titolo={`🚗 Riconsegno io — scheda ${s.sigla} · ${s.azienda || s.nominativo || ""}`} onClose={() => setApri(false)}
        piedi={fatto ? <Button onClick={() => setApri(false)}>Chiudi</Button> : <>
          <Button variant="outline" onClick={() => setApri(false)}>Annulla</Button>
          <Button disabled={busy} onClick={vai}>{busy && <Loader2 className="animate-spin" />}Fai tutto</Button></>}>
        {fatto ? (
          <ul className="space-y-1.5 text-sm">
            <li>📣 Al cliente «riparazione finita, pronto, ve lo riportiamo noi» · mail: {fatto.comunicazione?.mail ?? "—"} · WhatsApp: {fatto.comunicazione?.whatsapp ?? "—"}</li>
            {fatto.fattura && <li>🧾 Fattura <b>{fatto.fattura.numero}</b> {eur(fatto.fattura.totale)} {fatto.fattura.gia_emessa ? "(era già emessa)" : `da pagare, scadenza ${fatto.fattura.scadenza}`}</li>}
            <li>✅ Scheda chiusa <b>SPEDITO</b>: la riporti tu</li>
            <li>🖨️ In stampa: <b>scheda di assistenza</b>{fatto.stampa?.fattura ? <> + <b>copia della fattura</b></> : null} (stampante del banco)</li>
          </ul>
        ) : (
          <div className="space-y-3 text-sm">
            <ol className="list-decimal space-y-1 pl-5">
              <li>Scheda PRONTO {giaPronto ? "(lo è già)" : "(senza il messaggio «passi a ritirarlo»)"}</li>
              <li>FATTURA dalla scheda {s.saldo > 0 ? `(${eur(s.saldo)})` : ""}, inviata allo SdI DA PAGARE con bonifico, scadenza a fine del mese successivo</li>
              <li>Scheda chiusa SPEDITO (la riporti tu al cliente)</li>
              <li>Al cliente UN messaggio, mail e WhatsApp col consuntivo: «la riparazione è terminata, il dispositivo è pronto ed è in riconsegna: ve lo riportiamo noi», con il numero della fattura</li>
              <li>In stampa: scheda di assistenza + copia della fattura</li>
            </ol>
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-1"><input type="checkbox" checked={mail} onChange={(e) => setMail(e.target.checked)} /> Messaggio per mail</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={wa} onChange={(e) => setWa(e.target.checked)} /> Messaggio su WhatsApp</label>
              {!giaPronto && <>
              <label className="flex items-center gap-1" title="Se il tecnico non ha ancora confermato la lavorazione scritta nella scheda">
                <input type="checkbox" checked={conferma} onChange={(e) => setConferma(e.target.checked)} /> Confermo la lavorazione</label></>}
            </div>
            {s.lavorazione && <p className="whitespace-pre-line rounded bg-muted p-2 text-xs">Lavorazione: {s.lavorazione}</p>}
          </div>)}
      </Modale>)}
  </>;
}

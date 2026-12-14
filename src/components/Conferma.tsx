"use client";

// DIALOGHI DELL'APP al posto di confirm() e prompt() del browser (15/11/2026, piano 2.5).
// I dialoghi del browser su iPhone sono piccoli, si confermano per sbaglio e prompt() accetta il motivo vuoto.
// Uso (da qualsiasi componente, senza contesto):
//   if (!(await conferma({ titolo: "Annullare la scheda?", testo: "…", ok: "Annulla la scheda", pericolo: true }))) return;
//   const motivo = await chiediTesto({ titolo: "Motivo", obbligatorio: true });   // null = annullato
// Il contenitore <DialoghiApp /> è montato una volta nel layout.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Modale } from "@/app/assistenza/scheda/ui";

type Richiesta = {
  id: number;
  titolo: string;
  testo?: string;
  ok?: string;
  annulla?: string;
  pericolo?: boolean;
  /** campo di testo: undefined = solo conferma */
  campo?: { etichetta?: string; iniziale?: string; obbligatorio?: boolean; righe?: number; segnaposto?: string };
  /** spunta da mettere per poter confermare (es. «consegno senza incasso») */
  spunta?: string;
  /** 15/11/2026 (piano 5.2): testo in sola lettura da copiare (es. quello che l'operatore stava scrivendo prima del 409) */
  daCopiare?: string;
  /** 14/12/2026 (lotto 3 punto 1): terzo pulsante (es. «Esci senza salvare»); se premuto la promessa dà "altro" */
  altro?: string;
  risolvi: (v: string | boolean | null) => void;
};

let coda: Richiesta[] = [];
let prossimo = 1;
const ascoltatori = new Set<() => void>();
const avvisa = () => ascoltatori.forEach((f) => f());

function apri(r: Omit<Richiesta, "id" | "risolvi">): Promise<string | boolean | null> {
  return new Promise((risolvi) => {
    coda = [...coda, { ...r, id: prossimo++, risolvi }];
    avvisa();
  });
}

/** Conferma con i pulsanti dell'app. Restituisce true solo se si preme il pulsante di conferma. */
export async function conferma(o: { titolo: string; testo?: string; ok?: string; annulla?: string; pericolo?: boolean; spunta?: string; daCopiare?: string }): Promise<boolean> {
  return (await apri(o)) === true;
}

/** Scelta a tre pulsanti: "ok" (conferma), "altro" (terzo pulsante), null (Indietro/Esc). */
export async function scegli(o: { titolo: string; testo?: string; ok: string; altro: string; annulla?: string; pericolo?: boolean }): Promise<"ok" | "altro" | null> {
  const v = await apri(o);
  return v === true ? "ok" : v === "altro" ? "altro" : null;
}

/** Testo da scrivere (motivo, nota…). null = annullato; con `obbligatorio` il pulsante resta spento finché è vuoto. */
export async function chiediTesto(o: { titolo: string; testo?: string; ok?: string; pericolo?: boolean; etichetta?: string; iniziale?: string; obbligatorio?: boolean; righe?: number; segnaposto?: string }): Promise<string | null> {
  const { etichetta, iniziale, obbligatorio, righe, segnaposto, ...resto } = o;
  const v = await apri({ ...resto, campo: { etichetta, iniziale, obbligatorio, righe, segnaposto } });
  return typeof v === "string" ? v : null;
}

const iscrivi = (f: () => void) => { ascoltatori.add(f); return () => { ascoltatori.delete(f); }; };
const leggi = () => coda;
const vuota: Richiesta[] = [];

export function DialoghiApp() {
  const lista = useSyncExternalStore(iscrivi, leggi, () => vuota);
  const r = lista[0];
  if (!r) return null;
  return <Dialogo key={r.id} r={r} />;
}

function Dialogo({ r }: { r: Richiesta }) {
  const [testo, setTesto] = useState(r.campo?.iniziale || "");
  const [spuntata, setSpuntata] = useState(false);
  const rif = useRef<HTMLTextAreaElement>(null);
  const okRif = useRef<HTMLButtonElement>(null);
  const indietroRif = useRef<HTMLButtonElement>(null);
  // 14/12/2026 (lotto 3 punto 2): nei dialoghi di PERICOLO il cursore parte su «Indietro», così un Invio dello scanner
  // (o della tastiera) non conferma da solo un annullo, una nota di credito, un invio
  useEffect(() => { (r.campo ? rif.current : r.pericolo ? indietroRif.current : okRif.current)?.focus(); }, [r.campo, r.pericolo]);
  const chiudi = (v: string | boolean | null) => { coda = coda.filter((x) => x.id !== r.id); avvisa(); r.risolvi(v); };
  const bloccato = (!!r.campo?.obbligatorio && testo.trim().length < 3) || (!!r.spunta && !spuntata);
  const conferma = () => { if (!bloccato) chiudi(r.campo ? testo.trim() : true); };
  return (
    <Modale titolo={r.titolo} onClose={() => chiudi(null)} piedi={<>
      <Button ref={indietroRif} variant="outline" onClick={() => chiudi(null)}>{r.annulla || "Indietro"}</Button>
      {r.altro && <Button variant="outline" className="border-red-300 text-red-700 dark:text-red-300" onClick={() => chiudi("altro")}>{r.altro}</Button>}
      <Button ref={okRif} variant={r.pericolo ? "destructive" : "default"} disabled={bloccato} onClick={conferma}>{r.ok || "Conferma"}</Button>
    </>}>
      {r.testo && <p className="whitespace-pre-line text-sm">{r.testo}</p>}
      {r.campo && (
        <label className="mt-3 block">
          {r.campo.etichetta && <span className="mb-1 block text-xs font-medium text-muted-foreground">{r.campo.etichetta}{r.campo.obbligatorio ? " (obbligatorio)" : ""}</span>}
          <textarea ref={rif} rows={r.campo.righe || 3} value={testo} placeholder={r.campo.segnaposto}
            onChange={(e) => setTesto(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) conferma(); }}
            className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40" />
        </label>
      )}
      {r.daCopiare && (
        <div className="mt-3 space-y-1.5" data-testid="testo-da-copiare">
          <span className="block text-xs font-medium text-muted-foreground">Quello che stavi scrivendo (non è stato salvato): copialo prima di ricaricare</span>
          <textarea readOnly rows={Math.min(10, Math.max(3, r.daCopiare.split("\n").length + 1))} value={r.daCopiare}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-md border border-input bg-muted/40 px-2.5 py-1.5 font-mono text-xs outline-none" />
          <Button size="sm" variant="outline" onClick={() => {
            navigator.clipboard?.writeText(r.daCopiare || "").then(() => toast.success("Testo copiato")).catch(() => toast.error("Copia non riuscita: selezionalo e copialo a mano"));
          }}>Copia il testo</Button>
        </div>
      )}
      {r.spunta && (
        <label className="mt-3 flex min-h-10 items-start gap-2 rounded-lg border-2 border-amber-400 bg-amber-50 p-2 text-sm font-medium text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
          <input type="checkbox" className="mt-0.5 size-4" checked={spuntata} onChange={(e) => setSpuntata(e.target.checked)} />{r.spunta}
        </label>
      )}
    </Modale>
  );
}

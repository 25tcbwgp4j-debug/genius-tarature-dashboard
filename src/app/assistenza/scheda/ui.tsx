"use client";

// Mattoni comuni della scheda assistenza (05/10/2026): sezioni, campi, finestre, badge. Stile del gestionale (shadcn/tailwind).
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { COLORE_STATO, ETICHETTA_STATO } from "@/lib/assistenza";

export const campo = "h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-70";
export const area = "w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-70";
export const etich = "mb-0.5 block text-xs font-medium text-muted-foreground";

export function Badge({ stato, rip, rim }: { stato: string; rip?: string | null; rim?: string | null }) {
  // 16/12/2026 (Christian, 63739): «rifiutato» con la riparazione «non riparabile» = NON RIPARABILE ALLA VERIFICA (il cliente
  // non ha rifiutato nulla): l'etichetta lo dice
  const nrv = stato === "rifiutato" && rip === "non_riparabile";
  // 11/11/2026 (Christian): rifiutato non ancora richiuso → «da richiudere», non «da restituire»
  if (stato === "rifiutato" && rim !== undefined && !["fatto", "non_serve"].includes(rim || ""))
    return <span className="inline-block whitespace-nowrap rounded-full border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800 dark:bg-red-950/40 dark:text-red-200">🔩 {nrv ? "Non riparabile" : "Rifiutato"} · da richiudere</span>;
  if (nrv)
    return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${COLORE_STATO.rifiutato}`}>⛔ Non riparabile · da restituire</span>;
  const b = <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${COLORE_STATO[stato] || ""}`}>{ETICHETTA_STATO[stato] || stato}</span>;
  // 09/11/2026 (Christian, 63350): il dispositivo è dal cliente → accanto allo stato, altrimenti sembra in negozio
  if (rip !== "ritirato_temporaneo" || ["consegnato", "annullata"].includes(stato)) return b;
  return <span className="inline-flex flex-wrap items-center gap-1">{b}<FuoriDalCliente /></span>;
}
export function FuoriDalCliente() {
  return <span className="inline-block whitespace-nowrap rounded-full border border-orange-300 bg-orange-100 px-2 py-0.5 text-[11px] font-semibold text-orange-900 dark:bg-orange-900/40 dark:text-orange-100">📦 Dal cliente: attendiamo che lo riporti</span>;
}

export function Pill({ children, tono = "grigio", title }: { children: React.ReactNode; tono?: "grigio" | "verde" | "ambra" | "rosso" | "blu"; title?: string }) {
  const t = {
    grigio: "bg-muted text-muted-foreground border-border", verde: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200",
    ambra: "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/40 dark:text-amber-100", rosso: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200",
    blu: "bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/40 dark:text-sky-100",
  }[tono];
  return <span title={title} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium", t)}>{children}</span>;
}

/** Riquadro della scheda con titolo, icona e azioni a destra. */
export function Sezione({ titolo, icona, azioni, children, className, sottotitolo }: {
  titolo: React.ReactNode; icona?: React.ReactNode; azioni?: React.ReactNode; children: React.ReactNode; className?: string; sottotitolo?: React.ReactNode;
}) {
  return (
    <section className={cn("rounded-xl border bg-card p-3 shadow-sm md:p-4", className)}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {icona && <span className="text-muted-foreground [&_svg]:size-4">{icona}</span>}
        <h3 className="text-sm font-semibold tracking-tight">{titolo}</h3>
        {sottotitolo && <span className="text-xs text-muted-foreground">{sottotitolo}</span>}
        {azioni && <div className="ml-auto flex flex-wrap items-center gap-1.5">{azioni}</div>}
      </div>
      {children}
    </section>
  );
}

export function Campo({ label, children, className, aiuto }: { label: string; children: React.ReactNode; className?: string; aiuto?: React.ReactNode }) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className={etich}>{label}</span>
      {children}
      {aiuto && <span className="mt-0.5 block text-[11px] text-muted-foreground">{aiuto}</span>}
    </label>
  );
}

// 14/12/2026 (lotto 3 punto 2): PILA DELLE FINESTRE. Esc chiude solo la finestra in cima (prima chiudeva tutte quelle
// aperte, es. la conferma e il dialogo sotto). Con `bloccato` (invio in corso) Esc, clic fuori e X non chiudono nulla;
// con `protetto` (finestra compilata, es. Nuova scheda) Esc e clic fuori non chiudono: si chiude con X o Annulla.
const pilaModali: symbol[] = [];

export function Modale({ titolo, onClose, children, largo = false, piedi, bloccato = false, protetto = false }: {
  titolo: React.ReactNode; onClose: () => void; children: React.ReactNode; largo?: boolean; piedi?: React.ReactNode;
  bloccato?: boolean; protetto?: boolean;
}) {
  const [io] = useState(() => Symbol("modale"));
  useEffect(() => {
    pilaModali.push(io);
    return () => { const i = pilaModali.lastIndexOf(io); if (i >= 0) pilaModali.splice(i, 1); };
  }, [io]);
  const rif = useRef({ onClose, bloccato, protetto });
  useEffect(() => { rif.current = { onClose, bloccato, protetto }; });
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || pilaModali[pilaModali.length - 1] !== io) return;
      e.stopPropagation();
      if (!rif.current.bloccato && !rif.current.protetto) rif.current.onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [io]);
  const chiudi = () => { if (!bloccato) onClose(); };
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-0 sm:p-4 md:p-8" onMouseDown={(e) => { if (e.target === e.currentTarget && !protetto) chiudi(); }}>
      <div role="dialog" aria-modal="true" aria-busy={bloccato || undefined} className={cn("flex min-h-full w-full flex-col bg-background shadow-xl sm:min-h-0 sm:rounded-xl sm:border", largo ? "sm:max-w-4xl" : "sm:max-w-xl")}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-background/95 px-4 py-3 backdrop-blur sm:rounded-t-xl">
          <h2 className="text-base font-semibold">{titolo}</h2>
          <button onClick={chiudi} disabled={bloccato} aria-label="Chiudi" title={bloccato ? "Attendi la fine dell'invio" : undefined} className="rounded-md p-1.5 hover:bg-muted disabled:opacity-40"><X className="size-4" /></button>
        </div>
        <div className="flex-1 p-4">{children}</div>
        {piedi && <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:rounded-b-xl">{piedi}</div>}
      </div>
    </div>
  );
}

/** Interruttore a scelta (segmented control). */
export function Scelta<T extends string>({ valore, opzioni, onChange, disabled, piccolo }: {
  valore: T | null | undefined; opzioni: [T, React.ReactNode][]; onChange: (v: T) => void; disabled?: boolean; piccolo?: boolean;
}) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-lg border bg-muted/40 p-0.5">
      {opzioni.map(([k, l]) => (
        <button key={k} type="button" disabled={disabled} onClick={() => onChange(k)} aria-pressed={valore === k}
          className={cn("rounded-md px-2.5 font-medium transition-colors disabled:opacity-60 max-sm:min-h-10", piccolo ? "h-7 text-xs" : "h-8 text-sm",
            valore === k ? "bg-background text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>{l}</button>
      ))}
    </div>
  );
}

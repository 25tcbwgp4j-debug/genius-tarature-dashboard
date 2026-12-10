"use client";

// 11/11/2026 (Christian): DATI DEL CLIENTE molto chiari, in cima alla scheda.
// «importanti» = tentare il recupero, NON formattare (banner ROSSO) · «formattabile» = si può resettare (banner VERDE) ·
// non indicato = riga grigia con i due pulsanti (e la proposta letta dai testi della scheda, mai salvata da sola).
// 02/12/2026 (Christian, 63603): «📨 Chiedi al cliente» se il recupero dei dati è fondamentale, in QUALSIASI fase della
// scheda (dopo la verifica, prima o dopo il preventivo, in riparazione). La risposta si segna con i due pulsanti.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DATI_CLIENTE, dataOra, type DatiCliente, type Scheda } from "@/lib/assistenza";

/** Badge piccolo per l'elenco del banco e i lavori dei tecnici. */
export function DatiBadge({ dati, nota }: { dati?: DatiCliente | null; nota?: string | null }) {
  if (!dati) return null;
  return (
    <span title={`${DATI_CLIENTE[dati].lungo}${nota ? ` — ${nota}` : ""}`}
      className={cn("inline-block shrink-0 whitespace-nowrap rounded px-1.5 py-px text-[10px] font-bold",
        dati === "importanti" ? "bg-red-600 text-white" : "bg-emerald-600 text-white")}>
      {dati === "importanti" ? "⚠️ DATI" : "✅ FORMATTABILE"}
    </span>
  );
}

export type ChiediDati = { invia_mail: boolean; invia_wa: boolean; attesa: boolean };

export function BannerDati({ s, ro, onSalva, onChiedi }: {
  s: Scheda; ro: boolean;
  /** salva (PATCH) la scelta: valore null = togli l'indicazione */
  onSalva: (valore: DatiCliente | null, nota: string) => Promise<boolean>;
  /** 02/12/2026: manda al cliente la domanda «il recupero dei dati è fondamentale?» (mail e/o WhatsApp) */
  onChiedi?: (c: ChiediDati) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const [chiedi, setChiedi] = useState(false);
  const [cMail, setCMail] = useState(true);
  const [cWa, setCWa] = useState(!s.cliente_no_whatsapp);
  const [cAttesa, setCAttesa] = useState(true);
  const [modifica, setModifica] = useState(false);
  const [nota, setNota] = useState(s.dati_cliente_nota || "");
  const v = s.dati_cliente || null;
  const proposta = !v ? s.dati_cliente_proposta : null;
  const chiusa = ["consegnato", "annullata"].includes(s.stato);
  if (chiusa && !v) return null;

  async function scegli(x: DatiCliente | null) {
    setBusy(true);
    try { if (await onSalva(x, x ? nota.trim() : "")) setModifica(false); } finally { setBusy(false); }
  }
  async function inviaDomanda() {
    if (!onChiedi) return;
    setBusy(true);
    try { if (await onChiedi({ invia_mail: cMail, invia_wa: cWa, attesa: cAttesa })) setChiedi(false); } finally { setBusy(false); }
  }
  const chiesto = s.dati_cliente_chiesto_il
    ? <span className="text-xs font-medium" data-testid="dati-chiesti">📨 Chiesto al cliente il {dataOra(s.dati_cliente_chiesto_il)}{s.dati_cliente_chiesto_da ? ` (${s.dati_cliente_chiesto_da})` : ""}</span>
    : null;
  const domanda = !ro && !chiusa && onChiedi && (chiedi ? (
    <div className="mt-2 flex w-full flex-wrap items-center gap-3 rounded-lg border bg-background p-2 text-sm text-foreground" data-testid="chiedi-dati">
      <span className="w-full text-xs text-muted-foreground">Mando al cliente: «i dati presenti nel dispositivo sono fondamentali da recuperare, oppure possiamo formattarlo e ripristinarlo? Ci risponda per iscritto». Quando risponde, segna qui la risposta.</span>
      <label className="flex items-center gap-1"><input type="checkbox" checked={cMail} onChange={(e) => setCMail(e.target.checked)} /> Mail</label>
      <label className="flex items-center gap-1"><input type="checkbox" checked={cWa} onChange={(e) => setCWa(e.target.checked)} /> WhatsApp</label>
      <label className="flex items-center gap-1" title="La scheda resta «in attesa di risposta dal cliente» finché non segni la risposta (in riparazione il tecnico vede che deve aspettare)">
        <input type="checkbox" checked={cAttesa} onChange={(e) => setCAttesa(e.target.checked)} /> In attesa della risposta</label>
      <span className="ml-auto flex gap-1.5">
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setChiedi(false)}>Annulla</Button>
        <Button size="sm" disabled={busy || (!cMail && !cWa)} onClick={inviaDomanda}>📨 Invia la domanda</Button>
      </span>
    </div>
  ) : (
    <Button size="sm" variant="outline" disabled={busy} className="border-sky-500 bg-white text-sky-800 hover:bg-sky-50 dark:bg-transparent dark:text-sky-200"
      onClick={() => setChiedi(true)} title="Chiede al cliente, per mail e WhatsApp, se il recupero dei dati è fondamentale">📨 Chiedi al cliente</Button>
  ));
  const pulsanti = !ro && !chiusa && (
    <span className="flex flex-wrap items-center gap-1.5">
      <input className="h-8 w-full rounded-md sm:w-56 border border-current/30 bg-white/70 px-2 text-sm text-foreground dark:bg-black/30"
        placeholder="nota breve (es. dati su iCloud)" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} />
      <Button size="sm" disabled={busy} variant={v === "importanti" ? "default" : "outline"}
        className={v === "importanti" ? "bg-red-600 text-white hover:bg-red-700" : "border-red-400 bg-white text-red-700 hover:bg-red-50 dark:bg-transparent"}
        onClick={() => scegli("importanti")}>⚠️ Dati importanti: recupero</Button>
      <Button size="sm" disabled={busy} variant={v === "formattabile" ? "default" : "outline"}
        className={v === "formattabile" ? "bg-emerald-600 text-white hover:bg-emerald-700" : "border-emerald-500 bg-white text-emerald-800 hover:bg-emerald-50 dark:bg-transparent"}
        onClick={() => scegli("formattabile")}>✅ Si può formattare</Button>
      {v && <Button size="sm" variant="ghost" disabled={busy} onClick={() => scegli(null)} title="Togli l'indicazione (non indicato)">Non indicato</Button>}
    </span>
  );

  if (!v) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-dashed border-muted-foreground/40 bg-muted/40 px-3 py-2 text-sm" data-testid="banner-dati">
        <b>💾 DATI DEL CLIENTE: non indicato</b>
        {proposta && (
          <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", proposta.valore === "importanti" ? "bg-red-100 text-red-900 dark:bg-red-950/50 dark:text-red-100" : "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100")}
            title={`Letto nella scheda: «${proposta.motivo}». Non è salvato: conferma con il pulsante.`}>
            Proposta: {DATI_CLIENTE[proposta.valore].breve} (letto «{proposta.motivo}»)
          </span>)}
        {chiesto}
        <span className="ml-auto flex flex-wrap items-center gap-1.5">{pulsanti}{!chiedi && domanda}</span>
        {chiedi && domanda}
      </div>
    );
  }
  const rosso = v === "importanti";
  return (
    <div data-testid="banner-dati" data-dati={v}
      className={cn("rounded-xl border-2 px-3 py-2.5", rosso
        ? "border-red-600 bg-red-600 text-white dark:border-red-500 dark:bg-red-700"
        : "border-emerald-500 bg-emerald-50 text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-50")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className={cn("font-extrabold tracking-tight", rosso ? "text-xl" : "text-lg")}>
          {rosso ? "⚠️ DATI IMPORTANTI: tentare il recupero, NON formattare" : "✅ SI PUÒ FORMATTARE / RESETTARE"}</span>
        {s.dati_cliente_nota && <span className="text-base font-semibold">— {s.dati_cliente_nota}</span>}
        <span className="text-xs opacity-80">{s.dati_cliente_da ? `scelto da ${s.dati_cliente_da}` : ""}{s.dati_cliente_il ? ` · ${dataOra(s.dati_cliente_il)}` : ""}</span>
        {!ro && !chiusa && !modifica && <Button size="xs" variant="outline" className={cn("ml-auto", rosso && "border-white/70 bg-transparent text-white hover:bg-white/15")} onClick={() => setModifica(true)}>Cambia</Button>}
      </div>
      {/* 13/11/2026 (revisione, 63395): «si può formattare» con «Trova il mio» attivo non è in contrasto: si chiarisce l'ordine */}
      {!rosso && !chiusa && (s.trova_il_mio === "attivo" || s.riparazione_stato === "disabilitare_trova") && (
        <p className="mt-1 text-xs font-medium">🔒 «Trova il mio» è ancora attivo: il ripristino si fa solo dopo che il cliente l&apos;ha disattivato (oppure lo fa lui).</p>)}
      {modifica && <div className="mt-2 flex flex-wrap items-center gap-1.5">{pulsanti}{domanda}</div>}
    </div>
  );
}

/** 10/12/2026 (Christian, 63631): SU QUALE DISCO è stato messo il backup dei dati del cliente (es. «LaCie arancione»).
 *  Riga sotto il banner dei dati: si scrive il disco e si salva; resta chi e quando. Vuoto + Salva = tolto. */
export function BackupDisco({ s, ro, onSalva }: { s: Scheda; ro: boolean; onSalva: (disco: string) => Promise<boolean> }) {
  const [disco, setDisco] = useState(s.backup_disco || "");
  const [modifica, setModifica] = useState(false);
  const [busy, setBusy] = useState(false);
  const chiusa = ["consegnato", "annullata"].includes(s.stato);
  if (!s.backup_disco && (ro || chiusa)) return null;
  async function salva() {
    setBusy(true);
    try { if (await onSalva(disco.trim())) setModifica(false); } finally { setBusy(false); }
  }
  if (s.backup_disco && !modifica) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-sky-600 bg-sky-50 px-3 py-2 text-sm text-sky-950 dark:bg-sky-950/40 dark:text-sky-50" data-testid="backup-disco">
        <b className="text-base">💾 BACKUP DEI DATI SUL DISCO: {s.backup_disco}</b>
        <span className="text-xs opacity-80">{s.backup_disco_da ? `segnato da ${s.backup_disco_da}` : ""}{s.backup_disco_il ? ` · ${dataOra(s.backup_disco_il)}` : ""}</span>
        {!ro && !chiusa && <Button size="xs" variant="outline" className="ml-auto" onClick={() => { setDisco(s.backup_disco || ""); setModifica(true); }}>Cambia</Button>}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-muted-foreground/40 bg-muted/30 px-3 py-1.5 text-sm" data-testid="backup-disco">
      <b>💾 Backup dei dati: su quale disco?</b>
      <input className="h-8 w-full rounded-md border bg-background px-2 text-sm sm:w-64" placeholder="es. LaCie arancione" value={disco}
        onChange={(e) => setDisco(e.target.value)} maxLength={120} onKeyDown={(e) => { if (e.key === "Enter") salva(); }} />
      <Button size="sm" disabled={busy || (!disco.trim() && !s.backup_disco)} onClick={salva}>Salva</Button>
      {modifica && <Button size="sm" variant="ghost" disabled={busy} onClick={() => setModifica(false)}>Annulla</Button>}
    </div>
  );
}

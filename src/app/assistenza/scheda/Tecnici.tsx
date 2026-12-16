"use client";

// VERIFICA e RIPARAZIONE assegnate ai tecnici (05/10/2026, specifica §10.5 — ordine vincolante):
// Ricevuta → ASSEGNA IN VERIFICA (tecnico) → il tecnico scrive la VERIFICA e la CHIUDE → Da preventivare → … →
// Accettato → ASSEGNA IN RIPARAZIONE (tecnico) → STATO RIPARAZIONE (attesa ricambi · aggiornamento al cliente ·
// serve più tempo · da disabilitare «Trova il mio dispositivo» · finita) → Pronto.
import { daAprireGsx } from "./GsxUfficiale";
import { useState } from "react";
import { Ban, CheckCircle2, ClipboardCheck, Loader2, UserCog, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dataOra, eur, nomeTecnico, nonRiparabileVerifica, STATI_RIPARAZIONE, type Scheda } from "@/lib/assistenza";
import { num } from "@/lib/assistenza-preventivo";
import { cn } from "@/lib/utils";
import { Campo, Modale, Pill, Sezione, area, campo } from "./ui";

type Tecnico = { codice: string; nome: string; attivo?: boolean; esterno?: boolean };

/** Scelta del tecnico a pulsanti grandi (iPad). */
export function DialogoAssegna({ titolo, testo, tecnici, attuale, onClose, onAssegna }: {
  titolo: string; testo: string; tecnici: Tecnico[]; attuale?: string | null; onClose: () => void;
  onAssegna: (codice: string, messaggio: string) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState("");
  // 27/10/2026 (Christian, 63228): messaggio al tecnico che riceve il lavoro (pop-up all'apertura + cronologia nelle note)
  const [msg, setMsg] = useState("");
  return (
    <Modale bloccato={!!busy} titolo={titolo} onClose={onClose}>
      <p className="mb-3 text-sm text-muted-foreground">{testo}</p>
      <label className="mb-3 block text-sm">
        <span className="font-medium">Messaggio per il tecnico</span> <span className="text-xs text-muted-foreground">(cosa è stato fatto, cosa resta da fare — gli compare appena apre la scheda e resta nelle note)</span>
        <textarea className="mt-1 min-h-[70px] w-full rounded-md border px-2.5 py-1.5 text-sm" placeholder="Es. Ho sistemato BIOS, firmware e driver: ora rimontalo integralmente e fai il test finale." value={msg} onChange={(e) => setMsg(e.target.value)} />
      </label>
      {/* 27/10/2026 (Christian): tecnici del laboratorio + riparazione ESTERNA (Bagnetti, New Tech System per il recupero dati) */}
      {[["", tecnici.filter((t) => t.attivo !== false && !t.esterno)], ["Riparazione esterna", tecnici.filter((t) => t.attivo !== false && t.esterno)]].map(([etichetta, lista]) =>
        (lista as Tecnico[]).length > 0 && (
          <div key={etichetta as string} className="mb-2">
            {etichetta && <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{etichetta as string}</div>}
            <div className="grid grid-cols-2 gap-2">
              {(lista as Tecnico[]).map((t) => (
                <Button key={t.codice} variant={attuale === t.codice ? "default" : "outline"} className={`h-14 text-base ${t.esterno ? "border-dashed" : ""}`} disabled={!!busy}
                  onClick={async () => { setBusy(t.codice); try { if (await onAssegna(t.codice, msg.trim())) onClose(); } finally { setBusy(""); } }}>
                  {busy === t.codice ? <Loader2 className="animate-spin" /> : <UserCog />}{t.nome}</Button>
              ))}
            </div>
          </div>))}
      {!tecnici.length && <p className="text-sm text-red-700">Nessun tecnico in elenco: aggiungili in Impostazioni.</p>}
    </Modale>
  );
}

/** Il tecnico scrive la verifica (test in ingresso / diagnosi) e la chiude. */
export function DialogoChiudiVerifica({ s, tecnici, onClose, onChiudi }: {
  s: Scheda; tecnici: Tecnico[]; onClose: () => void; onChiudi: (b: { note_verifica: string; diagnosi: string }) => Promise<boolean>;
}) {
  const [note, setNote] = useState(s.note_verifica || "");
  const [diagnosi, setDiagnosi] = useState(s.preventivo?.diagnosi || "");
  const [busy, setBusy] = useState(false);
  return (
    <Modale bloccato={!!busy} titolo={`Verifica della scheda ${s.sigla} — ${nomeTecnico(s.tecnico_verifica, tecnici) || "tecnico"}`} onClose={onClose}
      piedi={<Button disabled={busy || (!note.trim() && !diagnosi.trim())} onClick={async () => {
        setBusy(true); try { if (await onChiudi({ note_verifica: note, diagnosi })) onClose(); } finally { setBusy(false); }
      }}>{busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}Chiudi la verifica → da preventivare</Button>}>
      <div className="space-y-3">
        <Campo label="Test in ingresso / diagnosi (va nel preventivo al cliente)">
          <input className={campo} value={diagnosi} placeholder="es. SCHEDA LOGICA IN CORTO" onChange={(e) => setDiagnosi(e.target.value)} />
        </Campo>
        <Campo label="Note della verifica (interne: cosa è stato provato, misure, componenti)">
          <textarea className={area} rows={5} autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="es. Assorbimento 0,1 A, nessun boot. Corto sulla linea PP3V3…" />
        </Campo>
        <p className="text-xs text-muted-foreground">Chiusa la verifica, la scheda passa in «Da preventivare» nel cruscotto.</p>
      </div>
    </Modale>
  );
}

/** 16/12/2026 (Christian, 63739): NON RIPARABILE ALLA VERIFICA. Il tecnico in verifica scrive perché non si ripara e se l'ha
 *  smontato (allora sceglie chi lo richiude). Al cliente non parte nulla: dopo si manda il PRONTO NEGATIVO (€ 0). */
export function DialogoNonRiparabile({ s, tecnici, onClose, onConferma }: {
  s: Scheda; tecnici: Tecnico[]; onClose: () => void;
  onConferma: (b: { motivo: string; smontato: boolean; tecnico?: string; nota_cliente?: string; messaggio?: string }) => Promise<boolean>;
}) {
  const [motivo, setMotivo] = useState(s.preventivo?.diagnosi || "");
  const [smontato, setSmontato] = useState<boolean | null>(null);
  const [tecnico, setTecnico] = useState(s.tecnico_verifica || "");
  const [nota, setNota] = useState(s.nota_cliente_esito || "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const attivi = tecnici.filter((t) => t.attivo !== false && !t.esterno);
  const pronto = motivo.trim().length >= 5 && smontato !== null && (!smontato || !!tecnico);
  return (
    <Modale bloccato={busy} titolo={`Non riparabile alla verifica — scheda ${s.sigla}`} onClose={onClose}
      piedi={<Button variant="destructive" disabled={busy || !pronto} data-testid="conferma-non-riparabile" onClick={async () => {
        setBusy(true);
        try {
          if (await onConferma({ motivo: motivo.trim(), smontato: !!smontato, ...(tecnico ? { tecnico } : {}),
            ...(nota.trim() ? { nota_cliente: nota.trim() } : {}), ...(smontato && msg.trim() ? { messaggio: msg.trim() } : {}) })) onClose();
        } finally { setBusy(false); }
      }}>{busy ? <Loader2 className="animate-spin" /> : <Ban />}Segna NON RIPARABILE</Button>}>
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Il dispositivo non si ripara e torna al cliente <b>senza preventivo</b>: esito NEGATIVO, totale € 0.
          La verifica si chiude da sola. <b>Al cliente non parte nulla adesso</b>: dopo si manda il PRONTO negativo («Dispositivo non riparabile: restituzione»).</p>
        <Campo label="Perché non è riparabile (va al cliente nel PRONTO) *">
          <input className={campo} autoFocus value={motivo} placeholder="es. scheda logica bruciata, non riparabile" onChange={(e) => setMotivo(e.target.value)} />
        </Campo>
        <Campo label="Nota per il cliente (facoltativa, va nel PRONTO)">
          <textarea className={area} rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="es. I dati non sono recuperabili." />
        </Campo>
        <div className="text-sm">
          <div className="mb-1 font-medium">È stato smontato? *</div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={smontato === false ? "default" : "outline"} onClick={() => setSmontato(false)}>No: niente da richiudere</Button>
            <Button size="sm" variant={smontato === true ? "default" : "outline"} onClick={() => setSmontato(true)}>Sì: va richiuso</Button>
          </div>
        </div>
        {smontato && (<>
          <div className="text-sm">
            <div className="mb-1 font-medium">Chi lo richiude? <span className="text-xs text-muted-foreground">(riceve il messaggio nel gruppo; il PRONTO si manda dopo «Richiuso»)</span></div>
            <div className="grid grid-cols-2 gap-2">
              {attivi.map((t) => <Button key={t.codice} size="sm" variant={tecnico === t.codice ? "default" : "outline"} onClick={() => setTecnico(t.codice)}><UserCog />{t.nome}</Button>)}
            </div>
          </div>
          <Campo label="Messaggio per il tecnico (facoltativo)">
            <input className={campo} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="es. richiudi con tutte le viti" />
          </Campo>
        </>)}
      </div>
    </Modale>
  );
}

/** Pannello in testa alla lavorazione: chi verifica / chi ripara e lo STATO DELLA RIPARAZIONE a un clic. */
// 03/11/2026 (Christian, 63185): gli stati della riparazione a gruppi, con preventivo e lavorazione effettuata sott'occhio
// 11/11/2026 (Christian): ampliati con gli stati visti davvero in questi giorni (registro + gruppo staff dal 23/10)
const GRUPPI_RIPARAZIONE: { titolo: string; stati: string[] }[] = [
  { titolo: "Al lavoro (verde)", stati: ["in_corso", "su_banco", "test_in_corso", "copia_dati", "piu_tempo"] },
  { titolo: "Ricambi e partner", stati: ["attesa_ricambi", "ricambio_arrivato", "attesa_partner"] },
  { titolo: "Serve il cliente", stati: ["attesa_cliente", "aggiornamento_cliente", "disabilitare_trova"] },
  { titolo: "Chiusura", stati: ["da_richiudere", "test_finale"] },
  { titolo: "Com'è finita", stati: ["finita", "non_riparabile"] },
];
/** colore del pulsante dello stato SELEZIONATO: verde al lavoro, ambra in attesa, rosso non riparabile */
const ATTESA = ["attesa_ricambi", "attesa_partner", "attesa_cliente", "aggiornamento_cliente", "disabilitare_trova", "ritirato_temporaneo"];
function colorePill(k: string): "verde" | "ambra" | "rosso" | "blu" {
  return k === "non_riparabile" ? "rosso" : ATTESA.includes(k) ? "ambra" : k === "finita" ? "blu" : "verde";
}

/** La nota che accompagna lo stato della riparazione (prima era un prompt del browser). */
export function DialogoStatoRiparazione({ stato, serveRicambio, totale, onClose, onConferma, notaClienteIniziale = "", lavorazioneIniziale = "" }: {
  stato: string; serveRicambio: boolean; totale: number | null | undefined; onClose: () => void;
  /** 11/11/2026: notaCliente = NOTA PER IL CLIENTE (solo «finita» / «non riparabile»): va nel PRONTO, non parte adesso.
   *  15/11/2026 (piano 0.2, 63407): lavorazione = le righe del PRONTO confermate o corrette dal tecnico a «finita». */
  onConferma: (nota: string, importo?: number, notaCliente?: string, lavorazione?: string) => Promise<boolean>; notaClienteIniziale?: string;
  lavorazioneIniziale?: string;
}) {
  const [nota, setNota] = useState("");
  const [lavorazione, setLavorazione] = useState(lavorazioneIniziale);
  const esito = stato === "finita" || stato === "non_riparabile";
  const [notaCliente, setNotaCliente] = useState(notaClienteIniziale);
  const [importo, setImporto] = useState("0");
  const [busy, setBusy] = useState(false);
  const nonRip = stato === "non_riparabile";
  const obbligatoria = nonRip || (stato === "attesa_ricambi" && serveRicambio);
  const testi: Record<string, [string, string, string]> = {
    attesa_ricambi: ["In attesa ricambi", serveRicambio ? "Quale ricambio serve? Va tra i ricambi da ordinare." : "Nota sul ricambio (facoltativa): dove è ordinato, quando arriva.", "es. batteria Dell PKWVM 95Wh"],
    piu_tempo: ["Serve più tempo", "Perché serve più tempo? (facoltativo)", ""],
    ritirato_temporaneo: ["Ritirato dal cliente, lo riporterà", "Cosa resta da fare quando lo riporta? (facoltativo)", "es. salva i dati a casa, poi aggiornamento da € 89"],
    finita: ["Riparazione finita", "Cosa hai fatto? (INTERNO: resta nelle note di riparazione, il cliente non lo vede)", "es. sostituita scheda logica, test finale OK"],
    attesa_cliente: ["In attesa di risposta dal cliente", "Cosa aspettiamo dal cliente? (password, codice, conferma…) — è lo stesso «In attesa di risposta dal cliente»: si chiude con «✔ Il cliente ha risposto»", "es. codice di sblocco dell'iPhone"],
    attesa_partner: ["In attesa del partner", "Da chi e per cosa? (facoltativo)", "es. Bagnetti: sostituzione Apple in corso"],
    copia_dati: ["Copia dati in corso", "Nota sulla copia (facoltativa): quanti dati, dove, tempi.", "es. 1,8 TB su chiavetta del cliente, circa 2 giorni"],
    non_riparabile: ["Non riparabile", "Perché non è riparabile? Va nella lavorazione effettuata e nel PRONTO al cliente.", "es. processore morto"],
  };
  const [titolo, testo, esempio] = testi[stato];
  return (
    <Modale bloccato={!!busy} titolo={titolo} onClose={onClose} piedi={<>
      <Button variant="outline" onClick={onClose}>Annulla</Button>
      <Button disabled={busy || (obbligatoria && !nota.trim())} onClick={async () => {
        setBusy(true);
        try { if (await onConferma(nota.trim(), nonRip ? num(importo) : undefined /* 05/12/2026: «1.200» = 1200 € */, esito ? notaCliente.trim() : undefined,
          stato === "finita" ? lavorazione : undefined)) onClose(); } finally { setBusy(false); }
      }}>{busy && <Loader2 className="animate-spin" />}Conferma</Button>
    </>}>
      <div className="space-y-3">
        <Campo label={testo}><textarea className={`${area} min-h-[84px]`} autoFocus value={nota} placeholder={esempio} onChange={(e) => setNota(e.target.value)} /></Campo>
        {stato === "finita" && (
          <Campo label="✅ Lavorazione effettuata: CONFERMA o CORREGGI le righe (vanno nel PRONTO al cliente)"
            aiuto="È la copia del preventivo accettato: se hai fatto altro (es. installato Monterey invece di Sonoma) correggi qui. Confermando, il preventivo non la riscrive più.">
            <textarea className={`${area} min-h-[96px] border-emerald-500 text-sm`} value={lavorazione} onChange={(e) => setLavorazione(e.target.value)} maxLength={5000} />
          </Campo>)}
        {esito && (
          <Campo label="📣 Nota per il CLIENTE (facoltativa)" aiuto="Va nel PRONTO al cliente (mail, WhatsApp e PDF) e nel consuntivo. Ora non parte niente: il pronto lo manda il banco.">
            <textarea className={`${area} min-h-[70px] border-sky-400`} value={notaCliente} onChange={(e) => setNotaCliente(e.target.value)} maxLength={1500}
              placeholder={stato === "finita" ? "es. Il dispositivo è stato riparato ed è funzionante: funziona tutto ad eccezione dell'eSIM" : "es. La scheda logica ha il processore danneggiato: la riparazione non è possibile"} />
          </Campo>)}
        {nonRip && (
          <Campo label="Importo da far pagare €" aiuto={`Sostituisce il totale del preventivo${totale != null ? ` (${eur(Number(totale))})` : ""}. Comprendi le spese di spedizione, se ci sono. Il cliente lo riceve solo quando mandi il PRONTO.`}>
            <input className={campo} type="number" min={0} step={1} value={importo} onChange={(e) => setImporto(e.target.value)} />
          </Campo>
        )}
      </div>
    </Modale>
  );
}

export function PannelloTecnici({ s, tecnici, ro, busy, onAssegnaVerifica, onChiudiVerifica, onRiapriVerifica, onAssegnaRiparazione, onStato, onVai, onNonRiparabile }: {
  s: Scheda; tecnici: Tecnico[]; ro: boolean; busy: boolean;
  onAssegnaVerifica: () => void; onChiudiVerifica: () => void; onRiapriVerifica: () => void; onAssegnaRiparazione: () => void;
  /** 16/12/2026 (63739): «Non riparabile alla verifica» */
  onNonRiparabile?: () => void;
  onStato: (stato: string) => void;
  onVai: (dove: "preventivo" | "lavorazione") => void;
}) {
  const st = s.stato;
  const vs = s.verifica_stato;
  const inRiparazione = st === "accettato";
  return (
    <Sezione titolo="Verifica e riparazione" icona={<ClipboardCheck />} className="border-primary/30" sottotitolo="tecnici: Alex, Roberto, Christian, Dumi, Martina">
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-lg border p-3" data-testid="pannello-verifica">
          <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
            <b>Verifica</b>
            {vs === "chiusa" ? <Pill tono="verde">chiusa · {nomeTecnico(s.verifica_chiusa_da || s.tecnico_verifica, tecnici)}</Pill>
              : vs === "in_corso" ? <Pill tono="blu">in corso · {nomeTecnico(s.tecnico_verifica, tecnici)}</Pill>
                : st === "da_preventivare" ? <Pill tono="ambra">da assegnare</Pill> : <Pill>—</Pill>}
          </div>
          <div className="text-xs text-muted-foreground">
            {s.verifica_assegnata_il && <>assegnata {dataOra(s.verifica_assegnata_il)}{s.verifica_assegnata_da ? ` da ${s.verifica_assegnata_da}` : ""}</>}
            {s.verifica_chiusa_il && <> · chiusa {dataOra(s.verifica_chiusa_il)}</>}
          </div>
          {s.note_verifica && <p className="mt-1 whitespace-pre-line text-sm">{s.note_verifica}</p>}
          {!ro && st === "da_preventivare" && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {vs !== "chiusa" && <Button size="sm" variant={vs === "in_corso" ? "outline" : "default"} disabled={busy} onClick={onAssegnaVerifica}>
                <UserCog />{vs === "in_corso" ? "Riassegna" : "Assegna in verifica"}</Button>}
              {vs === "in_corso" && <Button size="sm" disabled={busy} onClick={onChiudiVerifica}><CheckCircle2 />Scrivi e chiudi la verifica</Button>}
              {vs === "chiusa" && <Button size="sm" variant="ghost" disabled={busy} onClick={onRiapriVerifica}>Riapri la verifica</Button>}
            </div>
          )}
          {/* 16/12/2026 (Christian, 63739): in verifica (o col preventivo non ancora accettato) il tecnico dice «non si ripara» */}
          {!ro && onNonRiparabile && ["da_preventivare", "preventivo_inviato"].includes(st) && (
            <Button size="sm" variant="outline" className="mt-2 border-rose-300 text-rose-800 hover:bg-rose-50 dark:text-rose-200" disabled={busy}
              data-testid="non-riparabile-verifica" onClick={onNonRiparabile}
              title="Il dispositivo non si ripara e torna al cliente senza preventivo: esito NEGATIVO, € 0. Al cliente non parte nulla: dopo si manda il PRONTO negativo.">
              <Ban />Non riparabile alla verifica</Button>)}
          {nonRiparabileVerifica(s) && <div className="mt-2"><Pill tono="rosso">⛔ Non riparabile alla verifica{s.esito_motivo ? `: ${String(s.esito_motivo).replace(/^Non riparabile alla verifica:\s*/i, "")}` : ""}</Pill></div>}
        </div>
        <div className="rounded-lg border p-3" data-testid="pannello-riparazione">
          <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
            <b>Riparazione</b>
            {s.tecnico_riparazione ? <Pill tono={colorePill(s.riparazione_stato || "in_corso")}>{nomeTecnico(s.tecnico_riparazione, tecnici)}
              {s.riparazione_stato ? ` · ${STATI_RIPARAZIONE.find(([k]) => k === s.riparazione_stato)?.[1] || s.riparazione_stato}` : ""}</Pill>
              : inRiparazione ? <Pill tono="ambra">da assegnare</Pill> : <Pill>—</Pill>}
          </div>
          {s.riparazione_assegnata_il && <div className="text-xs text-muted-foreground">assegnata {dataOra(s.riparazione_assegnata_il)}
            {/* 11/11/2026: da quando e da chi è in questo stato */}
            {s.riparazione_stato_il && s.riparazione_stato && <> · stato dal {dataOra(s.riparazione_stato_il)}{s.riparazione_stato_da ? ` (${s.riparazione_stato_da})` : ""}</>}</div>}
          {/* 11/11/2026 (Christian): rifiutato da richiudere — si vede a chi è assegnato finché non è richiuso */}
          {st === "rifiutato" && (
            <div className="mt-1">{s.rimontaggio === "da_fare" ? <Pill tono="verde">🔩 Da richiudere — {nomeTecnico(s.tecnico_riparazione, tecnici) || "da assegnare"}</Pill>
              : s.rimontaggio === "fatto" ? <Pill tono="blu">Richiuso · {nomeTecnico(s.tecnico_riparazione, tecnici)}: invia il pronto</Pill>
                : s.rimontaggio === "non_serve" ? <Pill>{nonRiparabileVerifica(s) ? "Non smontato: manda il PRONTO negativo" : "Non smontato: invia il pronto"}</Pill> : <Pill tono="rosso">Da richiudere: assegna a un tecnico</Pill>}</div>)}
          {s.nota_cliente_esito && <div className="mt-2 rounded-md border border-sky-300 bg-sky-50 p-2 text-sm dark:bg-sky-950/30"><b>📣 Nota per il cliente:</b> {s.nota_cliente_esito}</div>}
          {["accettato", "pronto", "consegnato"].includes(st) && (
            <div className="mt-2 grid gap-1 rounded-md bg-muted/40 p-2 text-sm">
              <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => onVai("preventivo")}>
                <b>Preventivo:</b> {s.preventivo_totale != null ? eur(Number(s.preventivo_totale)) : "—"}{s.preventivo_esito === "accettato" ? " · accettato" : ""}</button>
              <button type="button" className="text-left underline-offset-2 hover:underline" onClick={() => onVai("lavorazione")}>
                <b>Lavorazione effettuata:</b> {s.lavorazione ? s.lavorazione.slice(0, 160) + (s.lavorazione.length > 160 ? "…" : "") : "da scrivere"}{s.totale_lavorazione != null ? ` · ${eur(Number(s.totale_lavorazione))}` : ""}</button>
            </div>
          )}
          {(s.ricambi_attesi || []).filter((r) => r.stato !== "arrivato").map((r, i) => (
            <div key={i} className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50/60 p-2 text-sm dark:bg-amber-950/20">
              <b>{r.cosa || "Ricambio"}</b>{r.fornitore ? <span className="text-xs text-muted-foreground">{r.fornitore}</span> : null}
              <Pill tono={r.stato === "ordinato" ? "blu" : r.stato === "richiesto" ? "ambra" : "rosso"}>{r.stato === "ordinato" ? "ordinato" : r.stato === "richiesto" ? "in coda per l'acquisto" : "da ordinare"}</Pill>
              {r.ordine ? <span className="text-xs">ordine {r.ordine}</span> : null}
              {r.link && /^https?:\/\//i.test(r.link) && <a className="text-xs font-medium text-blue-700 underline" href={r.link} target="_blank" rel="noopener noreferrer">Apri il link</a>}
            </div>
          ))}
          {s.note_riparazione && <p className="mt-2 max-h-32 overflow-y-auto whitespace-pre-line rounded-md border p-2 text-xs">{s.note_riparazione.trim()}</p>}
          {!ro && inRiparazione && (
            <div className="mt-2 space-y-2">
              {daAprireGsx(s) && <p className="text-xs font-medium text-red-700 dark:text-red-300">👑 Riparazione ufficiale Apple: prima Christian la apre in GSX (riquadro rosso in alto), poi si assegna al tecnico. Si può affidare subito solo a Bagnetti o a Christian.</p>}
              <Button size="sm" variant={s.tecnico_riparazione ? "outline" : "default"} disabled={busy} onClick={onAssegnaRiparazione}>
                <Wrench />{s.tecnico_riparazione ? "Riassegna" : "Assegna in riparazione"}</Button>
              {s.tecnico_riparazione && GRUPPI_RIPARAZIONE.map((g) => (
                <div key={g.titolo}>
                  <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{g.titolo}</div>
                  <div className="flex flex-wrap gap-1">
                    {STATI_RIPARAZIONE.filter(([k]) => g.stati.includes(k)).map(([k, l]) => (
                      <button key={k} type="button" disabled={busy} onClick={() => onStato(k)} aria-pressed={s.riparazione_stato === k}
                        className={cn("rounded-full border px-2.5 py-1 text-xs font-medium disabled:opacity-60",
                          s.riparazione_stato === k ? (k === "finita" ? "border-emerald-600 bg-emerald-600 text-white" : k === "non_riparabile" ? "border-rose-700 bg-rose-700 text-white"
                            : ATTESA.includes(k) ? "border-amber-500 bg-amber-500 text-white" : "border-emerald-600 bg-emerald-600 text-white")
                            : k === "disabilitare_trova" || k === "non_riparabile" ? "border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100 dark:bg-rose-950/30 dark:text-rose-100" : "bg-background hover:bg-muted")}>
                        {l}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          {/* 09/11/2026 (Christian, 63349/63351): il cliente può riprendersi il dispositivo in qualsiasi fase e riportarlo */}
          {!ro && ["da_preventivare", "preventivo_inviato", "accettato", "rifiutato", "pronto"].includes(st) && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {s.riparazione_stato === "ritirato_temporaneo" ? <>
                <Pill tono="ambra">📦 Ritirato dal cliente, lo riporterà</Pill>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => onStato("rientrato")}>✔ Rientrato in negozio</Button>
              </> : <Button size="sm" variant="outline" disabled={busy} onClick={() => onStato("ritirato_temporaneo")}>📦 Ritirato dal cliente, lo riporterà</Button>}
            </div>
          )}
        </div>
      </div>
    </Sezione>
  );
}

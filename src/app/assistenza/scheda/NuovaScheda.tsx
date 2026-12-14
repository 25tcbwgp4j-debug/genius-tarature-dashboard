"use client";

// NUOVA SCHEDA (05/10/2026, specifica §8.6): cliente dalla rubrica (un clic = scheda cliente completa) o nuovo,
// apparecchio con prodotto a menu e difetto in evidenza. Alla creazione: etichetta Brother SÌ, «Stampa accettazione
// A4» SEMPRE spenta di default, ricevuta d'ingresso SEMPRE per mail + WhatsApp, PDF della ricevuta da scaricare.
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, ExternalLink, FileText, Loader2, Mail, MessageCircle, Plus, Printer, Tag, UserRoundPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SceltaOperatore, type Operatore, chiediOperatore } from "@/components/Operatore";
import { codiceErrore, toastErrore } from "@/lib/errori";
import { assCrea, assDocUrl, type Anagrafica, type ConfigAssistenza, type Esito, type Scheda } from "@/lib/assistenza";
import { Apparecchio, type ValoriApparecchio } from "./Apparecchio";
import { CercaCliente, PillTipo, SchedaClienteModal } from "./Cliente";
import { copia } from "./Comunicazioni";
import { Campo, Modale, campo } from "./ui";
import { CampiAccettazioneOpencore, mancaAccettazioneOpencore, pareOpencore } from "./OpenCore";
import { DialogoSchedaDoppia, nuovaChiave, schedaDoppia, type SchedaEsistente } from "./SchedaDoppia";

export function NuovaScheda({ cfg, operatore, setOperatore, onClose, onCreata, onApriEsistente, iniziale }: {
  cfg: ConfigAssistenza | null; operatore: string; setOperatore: (o: Operatore) => void; onClose: () => void; onCreata: (s: Scheda) => void;
  /** 01/11/2026: dal dialog «esiste già una scheda aperta» → apre quella invece di crearne una doppia */
  onApriEsistente?: (id: string) => void;
  /** 24/10/2026: scheda aperta da una richiesta WhatsApp: cliente e difetto già compilati */
  iniziale?: { azienda?: string; telefono?: string; email?: string; difetto?: string; prodotto?: string; seriale?: string;
    /** 26/11/2026: password scritta dal cliente in chat (banco: nome → email → password) */
    password_dispositivo?: string;
    /** 07/12/2026 (63573): email e password dell'ID Apple lette dalla chat, ognuna nel suo campo */
    apple_id?: string; password_apple_id?: string;
    /** 25/10/2026: scheda aperta dalla chat WhatsApp 334 con il cliente già in rubrica */
    anagrafica?: Anagrafica | null; note?: string };
}) {
  const [cli, setCli] = useState<{ azienda: string; telefono: string; email: string; referente: string; indirizzo_spedizione: string; note: string }>(
    { azienda: iniziale?.azienda || "", telefono: iniziale?.telefono || "", email: iniziale?.email || "", referente: "", indirizzo_spedizione: "", note: "" });
  const [anag, setAnag] = useState<Anagrafica | null>(null);
  const [schedaCli, setSchedaCli] = useState(false);
  const [app, setApp] = useState<ValoriApparecchio>({ difetto: iniziale?.difetto || undefined, seriale: iniziale?.seriale || undefined, prodotto: iniziale?.prodotto || undefined,
    password_dispositivo: iniziale?.password_dispositivo || undefined, apple_id: iniziale?.apple_id || undefined,
    password_apple_id: iniziale?.password_apple_id || undefined });
  const [stampaA4, setStampaA4] = useState(false);       // SEMPRE spenta di default (Christian 04/10)
  const [stampaEt, setStampaEt] = useState(true);
  const [inArrivo, setInArrivo] = useState(false);
  const [busy, setBusy] = useState(false);
  // 01/11/2026 (63268/63269 create a 3 secondi): blocco SINCRONO dell'invio (lo stato React arriva dopo, e Ctrl/Cmd+Invio
  // non passava dal pulsante disabilitato) + chiave di idempotenza del modulo: il server restituisce la scheda già creata
  const inviando = useRef(false);
  const chiave = useRef(nuovaChiave());
  const [doppia, setDoppia] = useState<SchedaEsistente | null>(null);
  const [creata, setCreata] = useState<(Scheda & { esiti: Record<string, unknown> }) | null>(null);
  const setA = (k: keyof ValoriApparecchio, v: unknown) => setApp((x) => ({ ...x, [k]: v }));
  // 15/11/2026 (piano 6.1 / OpenCore 4.3): Mac al banco con lavoro OpenCore → password provata e dati sì/no obbligatori.
  // Si mostrano quando modello e testi lo dicono (stessa regola del server) o quando il server risponde «opencore_accettazione».
  const [ocProvata, setOcProvata] = useState(false);
  const [ocDati, setOcDati] = useState<boolean | null>(null);
  const [ocDalServer, setOcDalServer] = useState(false);
  const [ocEvidenzia, setOcEvidenzia] = useState(false);
  const conOpencore = !inArrivo && (ocDalServer || pareOpencore(String(app.modello || app.prodotto || ""), [app.difetto, cli.note].filter(Boolean).join(" ")));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (iniziale?.anagrafica) daRubrica(iniziale.anagrafica); if (iniziale?.note) setCli((x) => ({ ...x, note: iniziale.note || "" })); }, []);

  function daRubrica(a: Anagrafica) {
    setAnag(a);
    const sped = [a.sped_presso, a.sped_indirizzo, [a.sped_cap, a.sped_comune, a.sped_provincia].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    setCli((x) => ({ ...x, azienda: a.denominazione, telefono: a.cellulare_whatsapp || a.cellulare || a.telefono || x.telefono, email: a.email || x.email,
      referente: a.referente || x.referente, indirizzo_spedizione: sped || [a.indirizzo, a.cap, a.comune, a.provincia].filter(Boolean).join(" ") || x.indirizzo_spedizione }));
  }

  async function crea(forza = false) {
    if (inviando.current || creata) return;
    if (!operatore) { chiediOperatore(); return; }
    if (!cli.azienda.trim()) { toast.error("Scrivi il nome del cliente"); return; }
    // 26/10/2026: anche un prodotto scritto a mano (non Apple, senza famiglia del menu) va bene: la famiglia la deduce il server
    if (!app.famiglia && !(app.prodotto || "").trim()) { toast.error("Scegli il prodotto dal menu o scrivilo a mano"); return; }
    if (conOpencore && mancaAccettazioneOpencore(ocProvata, ocDati).length) {
      setOcEvidenzia(true);
      toast.error(`Mac con OpenCore: manca ${mancaAccettazioneOpencore(ocProvata, ocDati).join(" e ")}`);
      return;
    }
    inviando.current = true;
    setBusy(true);
    try {
      const s = await assCrea({ ...cli, ...app, prodotto: app.prodotto || app.famiglia, operatore, anagrafica_id: anag?.id, in_arrivo: inArrivo,
        invia_ricevuta: false, invia_wa: true, stampa: inArrivo ? {} : { accettazione: stampaA4, etichetta: stampaEt },
        chiave_idempotenza: chiave.current, ...(forza ? { forza_duplicato: true } : {}),
        ...(conOpencore ? { opencore_password_provata: ocProvata, opencore_dati_conservare: ocDati } : {}) });
      toast.success(`Scheda ${s.sigla} creata`);
      setDoppia(null);
      setCreata(s);
    } catch (e) {
      const es = schedaDoppia(e);
      if (es) setDoppia(es);
      else if (codiceErrore(e) === "opencore_accettazione") {
        // il server riconosce il lavoro OpenCore: si mostrano i due campi evidenziati
        setOcDalServer(true); setOcEvidenzia(true);
        toast.error("Mac con OpenCore: prima di accettarlo spunta «password provata davanti al cliente» e scegli se conservare i dati", { duration: 9000 });
      } else toastErrore(e);
    } finally { inviando.current = false; setBusy(false); }
  }

  if (creata) {
    const es = (creata.esiti?.ricevuta || {}) as Esito;
    const etSaltata = creata.esiti?.stampa_etichetta as { saltata?: boolean; avviso?: string } | undefined;
    return (
      <Modale titolo={`Scheda ${creata.sigla} creata`} onClose={() => onCreata(creata)}
        piedi={<Button onClick={() => onCreata(creata)}>Apri la scheda</Button>}>
        <div className="space-y-3 text-sm">
          <div className="rounded-lg border bg-muted/30 p-3">
            <div className="text-2xl font-bold tabular-nums">N. {creata.sigla}</div>
            <div className="text-muted-foreground">{creata.azienda} · {creata.modello || creata.prodotto}</div>
          </div>
          {/* 30/10/2026: cliente che non vuole etichette adesive → l'etichetta non è partita, si mette il nastro carta */}
          {etSaltata?.saltata && <p className="rounded-md border-2 border-red-400 bg-red-50 px-2 py-1.5 font-semibold text-red-900">🏷️🚫 Etichetta NON stampata. {etSaltata.avviso}</p>}
          {/* 05/12/2026 (revisione Apple): email con un refuso probabile, numero noto senza WhatsApp → avviso, la scheda è salvata */}
          {!!(creata.esiti?.contatti as string[] | undefined)?.length && (
            <div className="rounded-md border-2 border-amber-400 bg-amber-50 px-2 py-1.5 text-amber-950">
              <b>Controlla i contatti:</b>
              <ul className="list-disc pl-5">{(creata.esiti.contatti as string[]).map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>)}
          {/* 26/10/2026 (Christian, 63214): la ricevuta non parte più da sola: si manda a scheda compilata (prossimo passo) */}
          {creata.stato === "in_arrivo" ? <p>Dispositivo in arrivo col corriere: all&apos;arrivo la scheda chiederà di inviare la ricevuta.</p> : !es.mail && !es.whatsapp ? (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-amber-950">La ricevuta d&apos;ingresso <b>non è ancora partita</b>: apri la scheda, finisci di compilarla e premi «INVIA RICEVUTA» (è il prossimo passo).</p>
          ) : (
            <div className="space-y-1">
              <div><Mail className="mr-1 inline size-4" />Ricevuta per mail: {es.mail || "—"}</div>
              <div><MessageCircle className="mr-1 inline size-4" />WhatsApp: {es.whatsapp || "—"}</div>
              {es.telegram && <div>✈️ Telegram: {es.telegram}</div>}
              {es.whatsapp_testo && es.whatsapp && !es.whatsapp.startsWith("in coda") && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <Button size="sm" variant="outline" onClick={() => copia(es.whatsapp_testo || "")}>Copia testo WhatsApp</Button>
                  {es.whatsapp_link && <a className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs hover:bg-muted" href={es.whatsapp_link} target="_blank" rel="noreferrer"><MessageCircle className="size-3.5" />Apri chat</a>}
                </div>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            <a className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-muted" href={assDocUrl(creata.id, "ricevuta", true)}><Download className="size-4" />Scarica PDF ricevuta</a>
            <a className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-sm hover:bg-muted" href={assDocUrl(creata.id, "ricevuta")} target="_blank" rel="noreferrer"><ExternalLink className="size-4" />Apri</a>
          </div>
        </div>
      </Modale>
    );
  }

  const C = (k: keyof typeof cli, l: string, extra: React.ComponentProps<"input"> = {}) => (
    <Campo label={l}><input className={campo} value={cli[k]} onChange={(e) => setCli((x) => ({ ...x, [k]: e.target.value }))} {...extra} /></Campo>
  );
  return (
    // 14/12/2026 (lotto 3 punto 2): modulo lungo → Esc e clic fuori non lo chiudono (si perdeva tutto); si esce con X o Annulla
    <Modale bloccato={!!busy} protetto titolo="Nuova scheda di assistenza" onClose={onClose} largo
      piedi={<>
        <span className="mr-auto hidden text-xs text-muted-foreground sm:block">Ctrl/Cmd+Invio per creare</span>
        <Button variant="outline" disabled={busy} onClick={onClose}>Annulla</Button>
        <Button disabled={busy || !operatore} onClick={() => crea()}>{busy ? <Loader2 className="animate-spin" /> : <Plus />}Crea scheda</Button></>}>
      <div className="space-y-4" onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !e.repeat) crea(); }}>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">Cliente</div>
            {/* 29/11/2026 (Christian): la scheda cliente completa NON si apre più da sola a ogni scelta dalla rubrica (andava chiusa
                ogni volta): si apre da sola solo se all'anagrafica mancano sia il cellulare sia l'email; resta il pulsante «Scheda cliente» */}
            <CercaCliente autoFocus onScelto={(a) => { daRubrica(a); if (!(a.cellulare_whatsapp || a.cellulare || a.telefono) && !a.email) setSchedaCli(true); }} />
            {anag && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-sm dark:bg-emerald-950/20">
                Dalla rubrica: <b>{anag.denominazione}</b><PillTipo a={anag} />
                <Button size="xs" variant="outline" className="ml-auto" onClick={() => setSchedaCli(true)}><UserRoundPen />Scheda cliente</Button>
                <button className="text-xs underline" onClick={() => setAnag(null)}>scollega</button>
              </div>
            )}
            {/* 28/10/2026 (Christian, 63130): chi paga le spedizioni, chiaro già alla creazione */}
            {anag && (anag.spedizioni_carico || anag.spedizione_tipo_default) ? (
              <div className={`rounded-lg border-2 px-3 py-2 text-sm font-semibold ${anag.spedizioni_carico === "cliente" ? "border-amber-300 bg-amber-50 text-amber-950" : "border-sky-400 bg-sky-50 text-sky-950"}`}>
                {anag.spedizioni_carico === "cliente" ? "📦 Spedizioni A CARICO DEL CLIENTE (suo corriere / pony): nessuna spesa in scheda"
                  : `🚚 Spedizioni con il NOSTRO corriere (${anag.spedizione_tipo_default === "ar" ? "ritiro e riconsegna" : anag.spedizione_tipo_default === "solo_ritorno" ? "solo ritorno" : "solo ritiro"}): in scheda entrano da sole le spese € ${Number(anag.spedizione_importo_default || 0) || (anag.spedizione_tipo_default === "ar" ? 28 : 14)}`}
              </div>) : anag ? (
              <div className="rounded-lg border border-dashed border-red-300 px-3 py-1.5 text-xs text-red-800">Spedizioni: non indicato nella scheda cliente chi le paga — se si spedisce, impostalo nella scheda cliente.</div>) : null}
            {C("azienda", "Nome e cognome / azienda *")}
            <div className="grid grid-cols-2 gap-2">{C("telefono", "Cellulare (WhatsApp)", { inputMode: "tel" })}{C("email", "Email", { type: "email" })}</div>
            {!anag && <Button size="sm" variant="outline" onClick={() => setSchedaCli(true)}><UserRoundPen />Scheda cliente completa (P.IVA, fattura, spedizione…)</Button>}
            <div className="grid grid-cols-2 gap-2">{C("referente", "Referente")}{C("indirizzo_spedizione", "Indirizzo di spedizione")}</div>
          </div>
          <div className="space-y-3">
            <div className="text-sm font-semibold">Apparecchio</div>
            <Apparecchio v={app} set={setA} famiglie={cfg?.famiglie} prodotti={cfg?.prodotti} compatto />
          </div>
        </div>
        {conOpencore && <CampiAccettazioneOpencore provata={ocProvata} dati={ocDati} onProvata={setOcProvata} onDati={setOcDati} evidenzia={ocEvidenzia} />}
        <div className="space-y-3 border-t pt-3">
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <label className="flex items-center gap-1.5"><input type="checkbox" className="size-4" checked={inArrivo} onChange={(e) => setInArrivo(e.target.checked)} />Arriva col corriere (scheda «in arrivo»)</label>
            {!inArrivo && <>
              <label className="flex items-center gap-1.5"><input type="checkbox" className="size-4" checked={stampaEt} onChange={(e) => setStampaEt(e.target.checked)} /><Tag className="size-4" />Etichetta Brother</label>
              <label className="flex items-center gap-1.5 text-muted-foreground"><input type="checkbox" className="size-4" checked={stampaA4} onChange={(e) => setStampaA4(e.target.checked)} /><Printer className="size-4" />Stampa accettazione A4</label>
            </>}
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground"><FileText className="size-4" />
            {"La ricevuta d'ingresso (mail con PDF + WhatsApp) NON parte da sola: la mandi dalla scheda quando hai finito di compilarla (è il prossimo passo, prima della verifica)."}</div>
          <SceltaOperatore value={operatore as Operatore} onChange={setOperatore} compatto />
        </div>
      </div>
      {doppia && <DialogoSchedaDoppia esistente={doppia} busy={busy} onClose={() => setDoppia(null)} onCreaComunque={() => crea(true)}
        onApri={(id) => { setDoppia(null); if (onApriEsistente) onApriEsistente(id); else window.location.href = `/assistenza?id=${id}`; }} />}
      {schedaCli && (
        <SchedaClienteModal id={anag?.id || null} iniziale={anag ? undefined : { denominazione: cli.azienda, cellulare: cli.telefono, email: cli.email, referente: cli.referente }}
          onClose={() => setSchedaCli(false)} onSalvato={(a) => { daRubrica(a); setSchedaCli(false); }} />
      )}
    </Modale>
  );
}

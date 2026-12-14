"use client";

// CLIENTE della scheda (05/10/2026, specifica §8.2): ricerca in rubrica («Gallo» → Gianni Gallo) e con UN CLIC la
// SCHEDA CLIENTE completa, modificabile e salvata in rubrica (fatt_anagrafiche): privato / azienda / RIVENDITORE,
// vuole fattura, P.IVA, CF, SDI/PEC, sede legale, indirizzo di spedizione, cellulare, cellulare WhatsApp, email
// (anche per la contabilità e altre).
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Building2, Loader2, Mail, MessageCircle, Phone, Search, Store, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toastErrore } from "@/lib/errori";
import { usePermessi } from "@/components/permessi";
import { assClienti, assSalvaCliente, assSchedaCliente, dataOra, TIPI_CLIENTE, type Anagrafica, type SchedaCliente } from "@/lib/assistenza";
import { Badge, Campo, Modale, Pill, Scelta, campo, area } from "./ui";
import { PerCliente } from "../PerCliente";
import { PulsanteChiama } from "@/components/PulsanteChiama";

export function iconaTipo(t?: string | null) {
  return t === "rivenditore" ? <Store className="size-3" /> : t === "azienda" ? <Building2 className="size-3" /> : <UserRound className="size-3" />;
}
export function PillTipo({ a }: { a: Anagrafica }) {
  if (!a.tipo_cliente) return null;
  return <Pill tono={a.tipo_cliente === "rivenditore" ? "ambra" : a.tipo_cliente === "azienda" ? "blu" : "grigio"}>{iconaTipo(a.tipo_cliente)}{TIPI_CLIENTE.find((x) => x[0] === a.tipo_cliente)?.[1]}</Pill>;
}

/** Ricerca in rubrica: nome (anche più parole), telefono, email, P.IVA. Clic su un risultato = scelto. */
export function CercaCliente({ onScelto, autoFocus, placeholder }: { onScelto: (a: Anagrafica) => void; autoFocus?: boolean; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [r, setR] = useState<Anagrafica[] | null>(null);
  // 14/12/2026 (lotto 3 punto 7): ricerca non riuscita ≠ «Nessun cliente» (si rischiava di creare un doppione in rubrica)
  const [errore, setErrore] = useState(false);
  const [giro, setGiro] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => {
      if (q.trim().length < 2) { setR(null); setErrore(false); return; }
      assClienti(q).then((x) => { setR(x.clienti); setErrore(false); }).catch(() => { setR([]); setErrore(true); });
    }, 250);
    return () => clearTimeout(t);
  }, [q, giro]);
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
      <input autoFocus={autoFocus} className={`${campo} pl-8`} placeholder={placeholder || "Cerca in rubrica: nome, telefono, email, P.IVA"} value={q}
        onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") setQ(""); }} />
      {r && (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border bg-popover shadow-lg">
          {errore && <div role="alert" className="flex items-center gap-2 px-3 py-2 text-sm text-red-700 dark:text-red-300">⛔ Ricerca in rubrica non riuscita: NON vuol dire che il cliente non ci sia.
            <button type="button" className="ml-auto underline" onClick={() => setGiro((g) => g + 1)}>Riprova</button></div>}
          {!errore && r.length === 0 && <div className="px-3 py-2 text-sm text-muted-foreground">Nessun cliente in rubrica con «{q}»</div>}
          {r.map((a) => (
            <button key={a.id} type="button" className="flex w-full items-start gap-2 border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted"
              onClick={() => { onScelto(a); setQ(""); setR(null); }}>
              <span className="mt-0.5 text-muted-foreground">{iconaTipo(a.tipo_cliente)}</span>
              <span className="min-w-0 flex-1">
                <b className="block truncate">{a.denominazione}</b>
                <span className="block truncate text-xs text-muted-foreground">{[a.cellulare || a.telefono, a.email, a.piva && `P.IVA ${a.piva}`, a.comune].filter(Boolean).join(" · ") || "—"}</span>
              </span>
              {a.tipo_cliente === "rivenditore" && <Pill tono="ambra">rivenditore</Pill>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Form = Partial<Anagrafica>;

/** SCHEDA CLIENTE completa: si apre con un clic, si salva in rubrica. `id` null = nuovo cliente. */
export function SchedaClienteModal({ id, iniziale, onClose, onSalvato, onApriScheda }: {
  id: string | null; iniziale?: Form; onClose: () => void; onSalvato: (a: SchedaCliente) => void; onApriScheda?: (id: string) => void;
}) {
  const [c, setC] = useState<SchedaCliente | null>(null);
  const [riep, setRiep] = useState(false);
  const [f, setF] = useState<Form>(iniziale || {});
  const [busy, setBusy] = useState(false);
  // 15/11/2026 (piano 1.6): «Paga a fine mese» (condizione permanente, la cambia solo il titolare)
  const { admin } = usePermessi();
  useEffect(() => {
    if (id) assSchedaCliente(id).then((x) => {
      const pm = typeof x.pagamento_mensile === "boolean" ? x.pagamento_mensile : x.dati && typeof x.dati.pagamento_mensile === "boolean" ? x.dati.pagamento_mensile : x.dati ? false : undefined;
      const y = pm === undefined ? x : { ...x, pagamento_mensile: pm };
      setC(y); setF(y);
    }).catch(toastErrore);
  }, [id]);
  const set = (k: keyof Anagrafica, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const T = (k: keyof Anagrafica, l: string, extra: React.ComponentProps<"input"> = {}, cls = "") => (
    <Campo label={l} className={cls}><input className={campo} value={(f[k] as string) || ""} onChange={(e) => set(k, e.target.value)} {...extra} /></Campo>
  );
  async function salva() {
    setBusy(true);
    try {
      const corpo: Form = {};
      for (const k of Object.keys(f) as (keyof Anagrafica)[]) {
        if (["id", "origine", "dati"].includes(k) || k === ("schede" as keyof Anagrafica)) continue;
        if (k === "pagamento_mensile" && !admin) continue;
        if (!c || f[k] !== c[k]) (corpo as Record<string, unknown>)[k] = f[k] ?? null;
      }
      const r = await assSalvaCliente(id, corpo);
      toast.success(id ? "Scheda cliente salvata in rubrica" : "Cliente aggiunto alla rubrica");
      onSalvato(r);
    } catch (e) { toastErrore(e); } finally { setBusy(false); }
  }
  const azienda = f.tipo_cliente === "azienda" || f.tipo_cliente === "rivenditore";
  return (
    <Modale bloccato={!!busy} titolo={id ? `Scheda cliente — ${c?.denominazione || "…"}` : "Nuovo cliente in rubrica"} onClose={onClose} largo
      piedi={<><Button variant="outline" onClick={onClose}>Chiudi</Button>
        <Button disabled={busy || (!!id && !c)} onClick={salva}>{busy && <Loader2 className="animate-spin" />}Salva in rubrica</Button></>}>
      {id && !c ? <div className="p-6 text-center"><Loader2 className="inline animate-spin" /></div> : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Scelta valore={f.tipo_cliente || null} opzioni={TIPI_CLIENTE.map(([k, l]) => [k as "privato", <span key={k} className="inline-flex items-center gap-1">{iconaTipo(k)}{l}</span>])}
              onChange={(v) => set("tipo_cliente", v)} />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={!!f.vuole_fattura} onChange={(e) => set("vuole_fattura", e.target.checked)} />Vuole la fattura</label>
            {f.tipo_cliente === "rivenditore" && <Pill tono="ambra">Rivenditore: prezzi e pagamento da rivenditore</Pill>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {T("denominazione", azienda ? "Ragione sociale *" : "Nome e cognome *", {}, "sm:col-span-2")}
            {T("referente", "Referente / persona di contatto")}
            {T("piva", "Partita IVA", { inputMode: "numeric" })}
            {T("cf", "Codice fiscale")}
            {T("sdi", "Codice SDI")}
            {T("pec", "PEC", { type: "email" })}
          </div>
          <fieldset className="space-y-2 rounded-lg border p-3">
            <legend className="px-1 text-xs font-semibold text-muted-foreground">Contatti</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {T("cellulare", "Cellulare", { inputMode: "tel" })}
              <Campo label="Cellulare WhatsApp" aiuto={!f.cellulare_whatsapp && f.cellulare ? "vuoto = il cellulare" : undefined}>
                <div className="flex gap-1"><input className={campo} inputMode="tel" value={f.cellulare_whatsapp || ""} onChange={(e) => set("cellulare_whatsapp", e.target.value)} />
                  {f.cellulare && !f.cellulare_whatsapp && <Button size="sm" variant="outline" className="h-9" onClick={() => set("cellulare_whatsapp", f.cellulare)}>= cell.</Button>}</div>
              </Campo>
              {T("telefono", "Telefono fisso / altro", { inputMode: "tel" })}
              {T("email", "Email", { type: "email" })}
              {T("email_contabilita", "Email per la contabilità", { type: "email" })}
              {T("email_altre", "Altre email")}
              {/* 25/10/2026: in copia conoscenza su OGNI mail al cliente (preventivi, schede, pagamenti, fatture, riepiloghi) */}
              <Campo label="Copia conoscenza obbligatoria (CC su ogni mail)" className="sm:col-span-3"
                aiuto={f.email_cc ? "Messo in CC in automatico su preventivi, schede, richieste di pagamento, fatture e riepiloghi" : undefined}>
                <input className={campo} value={f.email_cc || ""} placeholder="es. titolare@azienda.it (più indirizzi separati da virgola)"
                  onChange={(e) => set("email_cc", e.target.value)} />
              </Campo>
              {T("telefoni_altri", "Altri telefoni (moglie, ufficio, referenti…)", { placeholder: "333 1234567 (moglie), 06 1234567 (ufficio)" }, "sm:col-span-2")}
              {/* 26/10/2026 (Christian, Altramela): il cliente non vuole schede né comunicazioni su WhatsApp → solo mail */}
              <div className="sm:col-span-3 rounded-md border border-red-200 bg-red-50/60 p-2 dark:border-red-900 dark:bg-red-950/20">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="size-4" checked={!!f.no_whatsapp}
                  onChange={(e) => set("no_whatsapp", e.target.checked)} />🚫 Niente WhatsApp: non inviare mai schede né comunicazioni su WhatsApp (solo mail)</label>
                {f.no_whatsapp && <input className={`${campo} mt-1.5`} value={f.no_whatsapp_nota || ""} placeholder="perché (es. usa il gruppo con noi)"
                  onChange={(e) => set("no_whatsapp_nota", e.target.value)} />}
              </div>
              {/* 20/11/2026 (Christian, Carlo Totti): chat Telegram del cliente → preventivi, pronto, ricevute… partono anche su
                  Telegram dall'account del negozio (AVA TECH), anche con «Niente WhatsApp». Solo l'ID NUMERICO (gli username si riassegnano). */}
              <Campo label="Telegram (ID numerico della chat)" className="sm:col-span-3"
                aiuto={f.telegram ? "Le comunicazioni delle schede partono ANCHE su Telegram dall'account del negozio (stesso testo del WhatsApp)" : "vuoto = niente Telegram · solo l'ID numerico (es. 241138582), non lo username"}>
                <input className={campo} inputMode="numeric" value={f.telegram || ""} placeholder="es. 241138582"
                  onChange={(e) => set("telegram", e.target.value.replace(/[^0-9]/g, ""))} />
              </Campo>
              {/* 30/10/2026 (Christian, Archimedia/Zanella): niente etichette adesive sui dispositivi, solo nastro carta col numero */}
              <div className="sm:col-span-3 rounded-md border border-red-200 bg-red-50/60 p-2 dark:border-red-900 dark:bg-red-950/20">
                <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="size-4" checked={!!f.no_etichette}
                  onChange={(e) => set("no_etichette", e.target.checked)} />🏷️🚫 Niente etichette adesive sui dispositivi: si mette il nastro carta con il numero di scheda</label>
                {f.no_etichette && <input className={`${campo} mt-1.5`} value={f.no_etichette_nota || ""} placeholder="nota (es. lo ha chiesto il titolare)"
                  onChange={(e) => set("no_etichette_nota", e.target.value)} />}
              </div>
              {/* 17/11/2026 (Christian): cliente straniero → mail, WhatsApp e PDF delle schede in italiano + inglese (come la casella della scheda) */}
              <div className="sm:col-span-3 rounded-md border border-indigo-200 bg-indigo-50/60 p-2 dark:border-indigo-900 dark:bg-indigo-950/20">
                <label className="flex items-center gap-2 text-sm font-medium" data-testid="anagrafica-lingua-doppia"><input type="checkbox" className="size-4" checked={!!f.lingua_doppia}
                  onChange={(e) => set("lingua_doppia", e.target.checked)} />🇮🇹🇬🇧 Cliente straniero: comunicazioni IT + EN (mail, WhatsApp e PDF delle schede, anche quelle aperte)</label>
              </div>
            </div>
          </fieldset>
          {/* 15/11/2026 (piano 1.6): pagamento a fine mese — il PRONTO non chiede bonifico né «importo da saldare» */}
          {id && (admin ? (
            <div className="flex flex-wrap items-center gap-2 rounded-md border-2 border-sky-300 bg-sky-50/60 p-2 text-sm dark:bg-sky-950/20">
              <span className="font-semibold">💶 Paga a fine mese</span>
              <Scelta valore={f.pagamento_mensile === true ? "si" : f.pagamento_mensile === false ? "no" : null} opzioni={[["si", "Sì"], ["no", "No"]]}
                onChange={(v) => set("pagamento_mensile", v === "si")} />
              <span className="text-xs text-muted-foreground">{typeof c?.pagamento_mensile === "boolean" ? "il pronto e i solleciti non chiedono il saldo: riepilogo mensile" : "stato attuale non letto dal server: scegli e salva"}</span>
            </div>
          ) : f.pagamento_mensile ? <div className="rounded-md border border-sky-300 bg-sky-50/60 px-2 py-1.5 text-sm font-semibold dark:bg-sky-950/20">💶 Pagamento a fine mese (lo cambia il titolare)</div> : null)}
          {/* 24/10/2026: abitudini di consegna: la scheda nuova e il dialogo corriere le usano come valori iniziali */}
          <fieldset className="space-y-2 rounded-lg border p-3">
            <legend className="px-1 text-xs font-semibold text-muted-foreground">Consegna e corriere</legend>
            <div className="flex flex-wrap items-end gap-4 text-sm">
              <Campo label="Di solito"><Scelta valore={(f.consegna_default as "ritiro") || null} opzioni={[["ritiro", "Ritira in negozio"], ["spedizione", "Spedizione"]]} onChange={(v) => set("consegna_default", v)} /></Campo>
              <Campo label="Corriere predefinito"><Scelta valore={(f.corriere_default as "UPS") || null} opzioni={[["UPS", "UPS"], ["DHL", "DHL"], ["GLS", "GLS"]]} onChange={(v) => set("corriere_default", v)} /></Campo>
              <Campo label="Ritorno"><Scelta valore={(f.ritorno_corriere as "noi") || null} opzioni={[["noi", "Col nostro corriere"], ["cliente", "Corriere / pony del cliente"]]} onChange={(v) => set("ritorno_corriere", v)} /></Campo>
              <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={!!f.ritiro_prenotazione} onChange={(e) => set("ritiro_prenotazione", e.target.checked)} />Ritiro dal cliente con prenotazione</label>
            </div>
            {/* 28/10/2026 (Christian, 63130): chi paga le spedizioni — la scheda nuova mette da sola le spese */}
            <div className="rounded-md border-2 border-sky-300 bg-sky-50/60 p-2 text-sm dark:bg-sky-950/20">
              <div className="mb-1 font-semibold">🚚 Spese di spedizione</div>
              <Scelta valore={f.spedizioni_carico === "cliente" ? "cliente" : (f.spedizione_tipo_default as string) || null}
                opzioni={[["ar", "A carico nostro: A/R addebitato"], ["solo_ritorno", "Arriva col suo corriere, ritorno nostro"], ["solo_ritiro", "Solo ritiro nostro"], ["cliente", "Corriere del cliente (a carico suo)"]]}
                onChange={(v) => setF((x) => v === "cliente"
                  ? { ...x, spedizioni_carico: "cliente", spedizione_tipo_default: null, spedizione_importo_default: null, ritorno_corriere: "cliente", consegna_default: "spedizione" }
                  : { ...x, spedizioni_carico: v === "ar" ? "noi" : "misto", spedizione_tipo_default: v as "ar" | "solo_ritiro" | "solo_ritorno", consegna_default: "spedizione",
                      ritorno_corriere: v === "solo_ritiro" ? x.ritorno_corriere : "noi",
                      spedizione_importo_default: x.spedizione_importo_default || (v === "ar" ? 28 : 14) })} />
              {f.spedizione_tipo_default && <div className="mt-1.5 flex items-center gap-2">
                <span className="text-xs text-muted-foreground">Importo addebitato in ogni scheda €</span>
                <input type="number" min={0} step={1} className={`${campo} h-8 w-24`} value={String(f.spedizione_importo_default ?? "")}
                  onChange={(e) => set("spedizione_importo_default", e.target.value)} />
                <span className="text-xs text-muted-foreground">entra da solo in preventivo, consuntivo e fattura</span></div>}
            </div>
            <div className="flex flex-wrap items-end gap-4 text-sm">
              {T("pagamento_default", "Pagamento abituale", { placeholder: "es. Bonifico riepilogo mensile, 1 gg FM" }, "min-w-64")}
            </div>
          </fieldset>
          <div className="grid gap-3 lg:grid-cols-2">
            <fieldset className="space-y-2 rounded-lg border p-3">
              <legend className="px-1 text-xs font-semibold text-muted-foreground">{azienda ? "Sede legale" : "Indirizzo (fatturazione)"}</legend>
              {T("indirizzo", "Indirizzo")}
              <div className="grid grid-cols-[90px_1fr_70px] gap-2">{T("cap", "CAP")}{T("comune", "Comune")}{T("provincia", "Prov.")}</div>
            </fieldset>
            <fieldset className="space-y-2 rounded-lg border p-3">
              <legend className="px-1 text-xs font-semibold text-muted-foreground">Indirizzo di spedizione</legend>
              <div className="flex justify-end">
                <button type="button" className="text-xs text-primary underline" onClick={() => setF((x) => ({ ...x, sped_indirizzo: x.indirizzo, sped_cap: x.cap, sped_comune: x.comune, sped_provincia: x.provincia }))}>uguale alla sede</button>
              </div>
              {T("sped_presso", "Presso / c.a.")}
              {T("sped_indirizzo", "Indirizzo")}
              <div className="grid grid-cols-[90px_1fr_70px] gap-2">{T("sped_cap", "CAP")}{T("sped_comune", "Comune")}{T("sped_provincia", "Prov.")}</div>
            </fieldset>
          </div>
          <Campo label="Note sul cliente (interne)"><textarea className={area} rows={2} value={f.note_cliente || ""} onChange={(e) => set("note_cliente", e.target.value)} /></Campo>
          {c && c.schede.length > 0 && (
            <div>
              <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-muted-foreground">Schede del cliente ({c.schede.length})
                {/* 26/10/2026 (Christian, APR): riepilogo di tutte le schede aperte (da ritirare, da spedire, preventivi…) in un solo messaggio */}
                <Button size="xs" variant="outline" className="ml-auto" onClick={() => setRiep(true)}>📋 Riepilogo schede aperte al cliente</Button></div>
              {riep && <PerCliente iniziale={{ id: c.id, denominazione: c.denominazione }} onClose={() => setRiep(false)} onApri={(sid) => { setRiep(false); onApriScheda?.(sid); }} />}
              <div className="max-h-72 divide-y overflow-y-auto rounded-lg border text-sm">
                {c.schede.map((s) => (
                  <button key={s.id} type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-muted" onClick={() => onApriScheda?.(s.id)}>
                    <b className="tabular-nums">{s.sigla}</b><span className="truncate text-muted-foreground">{s.modello || s.prodotto} · {s.difetto}</span>
                    <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">{dataOra(s.created_at)}<Badge stato={s.stato} rip={(s as { riparazione_stato?: string | null }).riparazione_stato} /></span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Modale>
  );
}

/** Riepilogo del cliente sulla scheda (nome, tipo, contatti) con «Apri scheda cliente». */
export function RiepilogoCliente({ a, nome, telefono, email }: { a: Anagrafica | null; nome: string; telefono?: string | null; email?: string | null }) {
  const cell = a?.cellulare_whatsapp || a?.cellulare || telefono;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-base font-semibold">{nome || "—"}</span>
        {a && <PillTipo a={a} />}
        {a?.vuole_fattura && <Pill tono="blu">vuole fattura</Pill>}
        {a?.no_whatsapp && <Pill tono="rosso">🚫 niente WhatsApp</Pill>}
        {a?.telegram && <Pill tono="blu">✈️ Telegram</Pill>}
        {a?.no_etichette && <Pill tono="rosso">🏷️🚫 niente etichette: nastro carta</Pill>}
        {a?.lingua_doppia && <Pill tono="blu">🇮🇹🇬🇧 comunicazioni IT + EN</Pill>}
        {!a && <Pill tono="ambra">non collegato alla rubrica</Pill>}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {cell && <span className="inline-flex items-center gap-1"><Phone className="size-3.5" />{cell}</span>}
        {cell && <span className="print:hidden"><PulsanteChiama numero={cell} /></span>}
        {a?.cellulare_whatsapp && <span className="inline-flex items-center gap-1"><MessageCircle className="size-3.5" />WhatsApp</span>}
        {email && <span className="inline-flex items-center gap-1"><Mail className="size-3.5" />{email}</span>}
        {a?.piva && <span>P.IVA {a.piva}</span>}
        {a?.referente && <span>Ref. {a.referente}</span>}
      </div>
      {/* 28/10/2026 (Christian, 63130): chi paga le spedizioni, in evidenza */}
      {a && (a.spedizioni_carico || a.spedizione_tipo_default) && (
        <div className={`rounded-md border-2 px-2.5 py-1 text-sm font-semibold ${a.spedizioni_carico === "cliente"
          ? "border-amber-300 bg-amber-50 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100" : "border-sky-400 bg-sky-50 text-sky-950 dark:bg-sky-950/30 dark:text-sky-100"}`}>
          {a.spedizioni_carico === "cliente" ? "📦 SPEDIZIONI A CARICO DEL CLIENTE: arriva e riparte col suo corriere / pony (nessuna spesa nostra)"
            : `🚚 SPEDIZIONI CON IL NOSTRO CORRIERE: ${a.spedizione_tipo_default === "ar" ? "ritiro e riconsegna" : a.spedizione_tipo_default === "solo_ritorno" ? "solo il ritorno" : "solo il ritiro"} — spese € ${Number(a.spedizione_importo_default || 0) || (a.spedizione_tipo_default === "ar" ? 28 : 14)} addebitate in scheda`}
        </div>)}
      {/* 24/10/2026 (Christian): sulla scheda gli stessi dati della scheda cliente, senza doverla aprire */}
      {a && (
        <div className="grid gap-x-4 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-2">
          {a.indirizzo && <span><b className="font-medium text-foreground/80">Sede:</b> {[a.indirizzo, [a.cap, a.comune].filter(Boolean).join(" "), a.provincia && `(${a.provincia})`].filter(Boolean).join(", ")}</span>}
          {a.sped_indirizzo && <span><b className="font-medium text-foreground/80">Spedizione:</b> {[a.sped_presso, a.sped_indirizzo, [a.sped_cap, a.sped_comune].filter(Boolean).join(" "), a.sped_provincia && `(${a.sped_provincia})`].filter(Boolean).join(", ")}</span>}
          {(a.consegna_default || a.corriere_default) && <span><b className="font-medium text-foreground/80">Di solito:</b> {[a.consegna_default === "spedizione" ? "spedizione" : a.consegna_default === "ritiro" ? "ritira in negozio" : null,
            a.corriere_default, a.ritiro_prenotazione ? "ritiro prenotato" : null, a.ritorno_corriere === "cliente" ? "ritorno col corriere del cliente" : a.ritorno_corriere === "noi" ? "ritorno col nostro corriere" : null].filter(Boolean).join(" · ")}</span>}
          {a.pagamento_default && <span><b className="font-medium text-foreground/80">Pagamento:</b> {a.pagamento_default}</span>}
          {a.email_cc && <span className="sm:col-span-2 font-medium text-amber-700 dark:text-amber-400">📧 In copia su ogni mail: {a.email_cc}</span>}
          {a.telefoni_altri && <span className="sm:col-span-2"><b className="font-medium text-foreground/80">Altri numeri:</b> {a.telefoni_altri}</span>}
          {a.note_cliente && <span className="sm:col-span-2 whitespace-pre-line"><b className="font-medium text-foreground/80">Note cliente:</b> {a.note_cliente}</span>}
        </div>
      )}
    </div>
  );
}

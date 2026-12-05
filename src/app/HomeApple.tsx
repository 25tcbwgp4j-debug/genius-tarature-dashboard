"use client";

// HOME DELLA DIVISIONE APPLE (04/10/2026): panoramica delle schede di assistenza, della cassa Apple di oggi,
// dei bonifici da gestire e delle bozze mail Apple. Solo letture dagli endpoint che esistono già
// (/api/assistenza/*, /api/cassa/scontrini, /api/bonifici/stato, /api/mail-drafts/count): nessuna logica delle schede qui.
// Le schede in prova le vede solo il titolare (flag «Visibile agli operatori»): se non sono visibili il riquadro lo dice.

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Cruscotto } from "./assistenza/Cruscotto";
import { PerseDaRichiamare } from "@/components/PerseDaRichiamare";
import { AspettanoRisposta, SchedeFerme } from "./assistenza/Attese";
import { MacInLavorazioneRiquadro } from "./assistenza/scheda/OpenCore";
import { Card } from "@/components/ui/card";
import { Smartphone, PackageCheck, Euro, Landmark, Mail, Calculator, Clock, Plus, FileQuestion } from "lucide-react";
import { fetchAPI } from "@/lib/api";
import { usePermessi } from "@/components/permessi";
import { FuoriDalCliente } from "@/app/assistenza/scheda/ui";
import { COLORE_STATO, ETICHETTA_STATO, dataOra, eur, type SchedaBreve, type ConfigAssistenza, type FaseCruscotto, type GruppoCruscotto } from "@/lib/assistenza";

// letture silenziose: un 403 o un backend in avvio non deve aprire finestre di errore sulla home
const leggi = <T,>(path: string): Promise<T | null> => fetchAPI(path, { timeoutMs: 20_000 }, false).catch(() => null);


function Stato({ s }: { s: string }) {
  return <span className={`inline-block whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-semibold ${COLORE_STATO[s] || ""}`}>{ETICHETTA_STATO[s] || s}</span>;
}

function RigaScheda({ s, extra }: { s: SchedaBreve; extra?: React.ReactNode }) {
  return (
    <Link href={`/assistenza?id=${s.id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-gray-50 dark:hover:bg-gray-800/60">
      <div className="min-w-0">
        <p className="font-medium text-gray-900 dark:text-gray-100 truncate">
          <span className="font-mono text-gray-500 mr-2">{s.sigla}</span>
          {s.azienda || s.nominativo || "Cliente N/D"}
        </p>
        <p className="text-sm text-gray-500 truncate">{[s.prodotto, s.modello].filter(Boolean).join(" · ") || "—"} · {dataOra(s.created_at)}</p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {extra}
        <Stato s={s.stato} />{(s as { riparazione_stato?: string | null }).riparazione_stato === "ritirato_temporaneo" && <FuoriDalCliente />}
      </div>
    </Link>
  );
}

const MAX_RIGHE = 10;   // la home resta corta anche su iPhone: il resto è nelle schede assistenza

// 05/12/2026 (revisione Apple): un errore del backend NON è «nessuna scheda». Prima `r?.schede || []` trasformava un
// 500/timeout in lista vuota e la home diceva «Nessuna scheda pronta da incassare»: ora la lista dice che non si è caricata.
type Lista = SchedaBreve[] | null | "errore";
const lista = (r: { schede?: SchedaBreve[] } | null): Lista => (r ? r.schede || [] : "errore");
const conta = (l: Lista) => (Array.isArray(l) ? ` (${l.length})` : "");

function Elenco({ titolo, schede, vuoto, extra, href = "/assistenza" }: { titolo: React.ReactNode; schede: Lista; vuoto: string; extra?: (s: SchedaBreve) => React.ReactNode; href?: string }) {
  const altre = (Array.isArray(schede) ? schede.length : 0) - MAX_RIGHE;
  return (
    <Card>
      <div className="p-4 border-b font-semibold">{titolo}</div>
      <div className="divide-y">
        {schede === null ? <p className="p-4 text-sm text-gray-500">Caricamento…</p>
          : schede === "errore" ? <p className="p-4 text-sm font-medium text-red-700 dark:text-red-300">Elenco non caricato: il server non ha risposto. Ricarica la pagina o apri le schede assistenza.</p>
          : schede.length === 0 ? <p className="p-4 text-sm text-gray-500">{vuoto}</p>
          : schede.slice(0, MAX_RIGHE).map((s) => <RigaScheda key={s.id} s={s} extra={extra?.(s)} />)}
        {altre > 0 && <Link href={href} className="block p-3 text-sm text-blue-700 dark:text-blue-300 hover:underline">… e altre {altre}: apri le schede assistenza</Link>}
      </div>
    </Card>
  );
}

export function HomeApple() {
  const { admin, caricato } = usePermessi();
  const [cfg, setCfg] = useState<ConfigAssistenza | null>(null);
  const router = useRouter();
  // 05/10/2026 (§10.6): stessi contatori per fase del cruscotto delle schede assistenza
  const [cruscotto, setCruscotto] = useState<{ fasi: FaseCruscotto[]; gruppi?: GruppoCruscotto[]; sotto_in_riga?: Record<string, string[]>; tecnici: { codice: string; nome: string }[] } | null>(null);
  // 13/11/2026 (revisione): le due liste usano le STESSE regole del cruscotto (fasi «da_pagare» e «pagati» del backend).
  // Prima la lista prendeva tutte le schede in stato «pronto» (52, comprese quelle a 0 € in garanzia e quelle da ritirare
  // o spedire) mentre il riquadro diceva «21 Pronti da pagare»: due numeri diversi per la stessa cosa.
  const [daPagare, setDaPagare] = useState<Lista>(null);
  const [pagate, setPagate] = useState<Lista>(null);
  // 15/11/2026 (Christian): le schede a € 0 (garanzia) non sono «pagate»: lista a parte «senza nulla da pagare»
  const [aZero, setAZero] = useState<Lista>(null);
  const [daPrev, setDaPrev] = useState<Lista>(null);
  const [ultime, setUltime] = useState<Lista>(null);
  const [cassa, setCassa] = useState<{ n: number; totale: number } | null>(null);
  const [bonifici, setBonifici] = useState<number | null>(null);
  const [bozze, setBozze] = useState<number | null>(null);

  useEffect(() => {
    if (!caricato) return;   // si aspetta di sapere chi è collegato
    let annullato = false;
    const set = <T,>(f: (v: T) => void) => (v: T) => { if (!annullato) f(v); };
    leggi<ConfigAssistenza>("/api/assistenza/config").then(set((c) => {
      setCfg(c);
      if (!c?.visibile) return;
      leggi<{ fasi: FaseCruscotto[]; gruppi?: GruppoCruscotto[]; sotto_in_riga?: Record<string, string[]>; tecnici: { codice: string; nome: string }[] }>("/api/assistenza/cruscotto").then(set((r) => setCruscotto(r)));
      leggi<{ schede: SchedaBreve[] }>("/api/assistenza/schede?fase=da_pagare&limit=500").then(set((r) => setDaPagare(lista(r))));
      leggi<{ schede: SchedaBreve[] }>("/api/assistenza/schede?fase=pagati&limit=500").then(set((r) => setPagate(lista(r))));
      leggi<{ schede: SchedaBreve[] }>("/api/assistenza/schede?fase=zero&limit=500").then(set((r) => setAZero(lista(r))));
      leggi<{ schede: SchedaBreve[] }>("/api/assistenza/schede?stato=da_preventivare&limit=10").then(set((r) => setDaPrev(lista(r))));
      leggi<{ schede: SchedaBreve[] }>("/api/assistenza/schede?stato=tutte&limit=10").then(set((r) => setUltime(lista(r))));
    }));
    leggi<{ scontrini: unknown[]; totale: number }>("/api/cassa/scontrini?attivita=apple").then(set((r) => setCassa(r ? { n: r.scontrini?.length || 0, totale: r.totale || 0 } : null)));
    leggi<{ da_gestire: number }>("/api/bonifici/stato").then(set((r) => setBonifici(r ? r.da_gestire : null)));
    if (admin) {
      leggi<{ accounts: { account: string; count: number }[] }>("/api/mail-drafts/count")
        .then(set((r) => setBozze(r ? (r.accounts || []).filter((a) => a.account === "info@apple-assistenza.it").reduce((t, a) => t + (a.count || 0), 0) : null)));
    }
    return () => { annullato = true; };
  }, [admin, caricato]);

  const visibili = cfg?.visibile;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Smartphone className="w-6 h-6" />
        <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Panoramica Apple</h2>
        {visibili && (
          <div className="ml-auto flex flex-wrap gap-2">
            <Link href="/assistenza?nuova=1" className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold hover:bg-gray-50 dark:hover:bg-gray-800/60">
              <Plus className="w-4 h-4" /> Nuova accettazione
            </Link>
            <Link href="/assistenza" className="inline-flex items-center gap-2 rounded-lg bg-gray-900 text-white dark:bg-white dark:text-gray-900 px-3 py-2 text-sm font-semibold">
              <Smartphone className="w-4 h-4" /> Apri le schede assistenza
            </Link>
          </div>
        )}
      </div>

      {cfg && !visibili && (
        <Card className="p-4 text-sm text-gray-600 dark:text-gray-300">
          Le schede di assistenza sono in prova: per ora le vede solo il titolare.
        </Card>
      )}

      {visibili && (
        <Cruscotto fasi={cruscotto?.fasi || null} gruppi={cruscotto?.gruppi} sottoInRiga={cruscotto?.sotto_in_riga} tecnici={cruscotto?.tecnici || []} scelta={null}
          onScegli={(x) => { if (x) router.push(`/assistenza?${new URLSearchParams({ fase: x.fase, ...(x.tecnico ? { tecnico: x.tecnico } : {}) })}`); }} />
      )}

      <PerseDaRichiamare />
      {/* 15/11/2026 (piano 2.16): chi aspetta una risposta su WhatsApp da più di 2 ore e le schede ferme */}
      {visibili && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <AspettanoRisposta />
          <SchedeFerme />
          {/* 15/11/2026 (piano 6.1, D11): Mac OpenCore in lavorazione con fase, prossima cosa per Christian e chiavetta */}
          <MacInLavorazioneRiquadro />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link href="/cassa/giornata">
          <Card className="p-4 hover:bg-gray-50 dark:hover:bg-gray-800/60 transition-colors h-full">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-gray-100 text-gray-800"><Calculator className="w-5 h-5" /></div>
              <div>
                <p className="text-2xl font-bold">{cassa ? eur(cassa.totale) : "—"}</p>
                <p className="text-sm text-gray-500">Cassa Apple di oggi{cassa ? ` · ${cassa.n} scontrini` : ""}</p>
              </div>
            </div>
          </Card>
        </Link>
        <Card className="p-4 h-full">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${bonifici ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-800"}`}><Landmark className="w-5 h-5" /></div>
            <div>
              <p className="text-2xl font-bold">{bonifici ?? "—"}</p>
              <p className="text-sm text-gray-500">Bonifici da abbinare (conto SumUp unico: pulsante rosso in alto)</p>
            </div>
          </div>
        </Card>
        {admin && (
          <Card className="p-4 h-full">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-indigo-100 text-indigo-800 dark:text-indigo-300"><Mail className="w-5 h-5" /></div>
              <div>
                <p className="text-2xl font-bold">{bozze ?? "—"}</p>
                <p className="text-sm text-gray-500">Bozze mail Apple da vedere (info@apple-assistenza.it)</p>
              </div>
            </div>
          </Card>
        )}
      </div>

      {visibili && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <Elenco titolo={<span className="flex items-center gap-2"><Euro className="w-4 h-4" /> Pronti da pagare (da ritirare + da spedire){conta(daPagare)}</span>}
            schede={daPagare} href="/assistenza?fase=da_pagare" vuoto="Nessuna scheda pronta da incassare."
            extra={(s) => { const imp = s.totale_lavorazione ?? s.preventivo_totale;
              return imp == null ? <span className="text-xs text-amber-700 dark:text-amber-300">importo da indicare</span> : <span className="text-sm font-medium tabular-nums">{eur(imp)}</span>; }} />
          <Elenco titolo={<span className="flex items-center gap-2"><PackageCheck className="w-4 h-4" /> Pronti pagati, da ritirare o spedire{conta(pagate)}</span>}
            schede={pagate} href="/assistenza?fase=pagati" vuoto="Nessuna scheda pagata in attesa di consegna." />
          <Elenco titolo={<span className="flex items-center gap-2"><PackageCheck className="w-4 h-4" /> Pronti senza nulla da pagare (€ 0), da ritirare o spedire{conta(aZero)}</span>}
            schede={aZero} href="/assistenza?fase=zero" vuoto="Nessuna scheda a € 0 in attesa di consegna." />
          <Elenco titolo={<span className="flex items-center gap-2"><FileQuestion className="w-4 h-4" /> In attesa di preventivo</span>}
            schede={daPrev} href="/assistenza?stato=da_preventivare" vuoto="Nessuna scheda da preventivare." />
          <Elenco titolo={<span className="flex items-center gap-2"><Clock className="w-4 h-4" /> Ultime schede</span>}
            schede={ultime} href="/assistenza?stato=tutte" vuoto="Nessuna scheda." />
        </div>
      )}
    </div>
  );
}

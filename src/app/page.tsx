"use client";

import { MEPA_STATI, etichettaMepa, type Mepa } from "@/lib/mepa";
import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { listSessions, getReconciliationToday, getStatistics, getScheduleStats, getMailDraftsCount } from "@/lib/api";
import { ClipboardList, Wrench, Package, AlertTriangle, Users, Mail } from "lucide-react";
import Link from "next/link";
import { STATUS_CONFIG, getStatusConfig } from "@/lib/constants";
import { usePermessi } from "@/components/permessi";
import { useAttivita } from "@/components/attivita";
import { HomeApple } from "./HomeApple";
import { DaGestireTarature } from "@/components/DaGestireTarature";
// 13/11/2026: formato all'italiana (12/11/2026 · 200,08 €) invece di 2026-11-12 · EUR 200.08
import { data as dataIt, euro } from "@/lib/formato";

interface ReconciliationSnapshot {
  total_groups?: number;
  total_records_to_merge?: number;
  snapshot_date?: string | null;
}

// HOME PER DIVISIONE (04/10/2026): con il selettore su «Apple» la home è la panoramica delle schede di assistenza.
export default function Home() {
  const { attivita } = useAttivita();
  return attivita === "apple" ? <HomeApple /> : <HomeTarature />;
}

function HomeTarature() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState({ oggi: 0, attive: 0, pronti: 0, scadenze: 0 });
  const [reconciliation, setReconciliation] = useState<ReconciliationSnapshot | null>(null);
  // Contatore bozze mail per casella — solo titolare.
  const [bozze, setBozze] = useState<{ accounts: { account: string; label: string; count: number }[]; totale: number; aggiornato_il: string | null } | null>(null);
  // statistiche e riconciliazione clienti sono del titolare: l'operatore non le chiede (il backend risponderebbe 403).
  // All'operatore le scadenze dei prossimi 30 giorni arrivano dallo scadenzario, che è anche suo.
  const { admin, caricato } = usePermessi();

  useEffect(() => {
    if (!caricato) return;   // si aspetta di sapere chi è collegato: niente chiamate che darebbero 403
    setLoading(true);
    setError(null);
    // Data di OGGI in ora italiana. toISOString() da' la data UTC: tra
    // mezzanotte e le 02:00 (ora legale) restituiva IERI e "Sessioni oggi"
    // contava il giorno sbagliato. Audit 16/07.
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Rome",
    }).format(new Date());
    // 05/12/2026 (revisione): i tre contatori si calcolavano sulle ULTIME 20 sessioni caricate per l'elenco, quindi non
    // superavano mai 20 e saltavano le sessioni aperte più vecchie (verificato: 12 «attive» a video, 15 vere).
    // Ora si legge il «total» del backend con gli stessi filtri (una riga sola per chiamata).
    const totale = (p: { status?: string; date?: string }) =>
      listSessions({ ...p, limit: 1 }).then((r: { total?: number }) => (typeof r?.total === "number" ? r.total : null)).catch(() => null);
    Promise.all([
      listSessions({ limit: 20 }).catch(() => null),
      admin ? getReconciliationToday().catch(() => null) : Promise.resolve(null),
      admin
        ? getStatistics().catch(() => null)
        : getScheduleStats().then((s: { entro_30_giorni?: number }) => ({ scadenze_prossime_30gg: s?.entro_30_giorni ?? 0 })).catch(() => null),
      totale({ date: today }),
      totale({}),
      totale({ status: "completata" }),
      totale({ status: "pronto_ritiro" }),
    ])
      .then(([data, recon, statistics, nOggi, nTutte, nCompletate, nPronti]) => {
        if (data) {
          const all = data.sessions || [];
          setSessions(all);
          setStats({
            // se un conteggio non arriva si ripiega sul vecchio calcolo (ultime 20), mai uno zero inventato
            oggi: nOggi ?? all.filter((s: any) => s.session_date === today).length,
            attive: nTutte != null && nCompletate != null
              ? Math.max(0, nTutte - nCompletate)
              : all.filter((s: any) => s.status !== "completata").length,
            pronti: nPronti ?? all.filter((s: any) => s.status === "pronto_ritiro").length,
            // Prima era cablato a 0: la card mostrava "0 Scadenze prossime" anche
            // con centinaia di tarature in scadenza. Ora dal backend. Audit 16/07.
            scadenze: statistics?.scadenze_prossime_30gg ?? 0,
          });
        } else {
          setError("Errore di connessione al backend. Potrebbe essere in fase di avvio, riprova tra qualche secondo.");
        }
        if (recon) setReconciliation(recon);
      })
      .finally(() => setLoading(false));
    // Bozze mail da vedere: solo il titolare (il backend risponde 403 all'operatore).
    if (admin) {
      getMailDraftsCount()
        .then((b) => setBozze(b))
        .catch(() => setBozze(null));
    }
  }, [admin, caricato]);

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-gray-900">Registro giornaliero</h2>

      {/* 12/11/2026: notifiche e avvisi delle Tarature qui, come sul banco Apple (non più pulsante fisso) */}
      <DaGestireTarature />

      <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 rounded-lg">
              <ClipboardList className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.oggi}</p>
              <p className="text-sm text-gray-500">Sessioni oggi</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-yellow-100 rounded-lg">
              <Wrench className="w-5 h-5 text-yellow-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.attive}</p>
              <p className="text-sm text-gray-500">Sessioni attive</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-100 rounded-lg">
              <Package className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.pronti}</p>
              <p className="text-sm text-gray-500">Pronti per ritiro</p>
            </div>
          </div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-red-100 rounded-lg">
              <AlertTriangle className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <p className="text-2xl font-bold">{stats.scadenze}</p>
              <p className="text-sm text-gray-500">Scadenze prossime</p>
            </div>
          </div>
        </Card>
      </div>

      {admin && bozze && bozze.totale > 0 && (
        <Card className="p-4 border-indigo-200 bg-indigo-50">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-200 rounded-lg">
              <Mail className="w-5 h-5 text-indigo-800" />
            </div>
            <div className="flex-1">
              <p className="font-semibold text-indigo-900">
                Bozze mail da vedere: {bozze.totale}
              </p>
              <p className="text-sm text-indigo-800">
                {bozze.accounts
                  .filter((a) => a.count > 0)
                  .map((a) => `${a.label}: ${a.count}`)
                  .join(" · ") || "nessuna"}
              </p>
            </div>
          </div>
        </Card>
      )}

      {reconciliation && (reconciliation.total_groups ?? 0) > 0 && (
        <Link href="/clienti?riconciliazione=1">
          <Card className="p-4 border-amber-300 bg-amber-50 hover:bg-amber-100 transition-colors cursor-pointer">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-200 rounded-lg">
                <Users className="w-5 h-5 text-amber-800" />
              </div>
              <div className="flex-1">
                <p className="font-semibold text-amber-900">
                  Riconciliazione clienti: {reconciliation.total_groups} gruppi duplicati
                </p>
                <p className="text-sm text-amber-800">
                  {reconciliation.total_records_to_merge} record da mergere
                  {reconciliation.snapshot_date && ` · snapshot del ${dataIt(reconciliation.snapshot_date)}`}
                  · clicca per aprire
                </p>
              </div>
              <div className="text-amber-700 font-bold">→</div>
            </div>
          </Card>
        </Link>
      )}

      <Card>
        <div className="p-4 border-b">
          <h3 className="font-semibold">Sessioni recenti</h3>
        </div>
        <div className="divide-y">
          {loading ? (
            <p className="p-6 text-center text-gray-500">Caricamento sessioni...</p>
          ) : error ? (
            <p className="p-6 text-center text-red-500">{error}</p>
          ) : sessions.length === 0 ? (
            <p className="p-6 text-center text-gray-500">
              Nessuna sessione trovata.
            </p>
          ) : (
            sessions.map((session: any) => (
              <Link
                key={session.id}
                href={`/sessioni/${session.id}`}
                className={`flex items-center justify-between p-4 transition-colors cursor-pointer ${
                  session.status === "attesa_strumenti" ? "bg-orange-50 border-l-4 border-orange-500 hover:bg-orange-100" : "hover:bg-gray-50"}`}
              >
                <div>
                  <p className="font-medium text-gray-900">
                    {session.customers?.company_name || "Cliente N/D"}
                  </p>
                  <p className="text-sm text-gray-500">
                    {dataIt(session.session_date)} · {session.total_instruments || 0} {(session.total_instruments || 0) === 1 ? "strumento" : "strumenti"}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium">
                    {euro(parseFloat(session.total_amount || 0))}
                  </span>
                  {session.mepa && <Badge className={MEPA_STATI[(session.mepa as Mepa).stato]?.color}>{etichettaMepa(session.mepa)}</Badge>}
                  {(() => {
                    const cfg = getStatusConfig(session.status, session);
                    return (
                      <Badge className={cfg.color}>
                        {cfg.label}
                      </Badge>
                    );
                  })()}
                </div>
              </Link>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}

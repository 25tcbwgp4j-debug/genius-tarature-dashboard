"use client";

// FORNITURE — registro unico di ciò che è ordinato ai fornitori (GENIUS LAB, 05/12/2026).
// Una riga = un articolo da ordinare / ordinato / arrivato / consegnato, per un cliente (rivendita) o per il magazzino.
// Dal banco: «Arrivato» quando il fornitore consegna (con le matricole, se servono) e «Bolla da firmare» quando il
// cliente ritira: crea il documento di trasporto delle righe arrivate, lo manda in stampa e le segna consegnate.
// Il margine (prezzi senza IVA) è scritto su ogni riga: rosso = non si ordina senza l'ok di Christian.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FileSignature, Loader2, PackageCheck, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { fetchAPI } from "@/lib/api";
import { toastErrore } from "@/lib/errori";
import { useOperatore, SceltaOperatore } from "@/components/Operatore";

type Stato = "da_ordinare" | "ordinato" | "arrivato" | "consegnato" | "annullato";
type Fornitura = {
  id: string; anagrafica_id: string | null; cliente_nome: string | null; descrizione: string; codice: string | null;
  quantita: number; prezzo_vendita: number | null; costo: number | null; fornitore_nome: string | null;
  ordine_fornitore: string | null; stato: Stato; atteso_il: string | null; matricole: string[]; fattura_numero: string | null;
  ddt_id: string | null; note: string | null; ricavo: number | null; margine: number | null; margine_pct: number | null; avviso: string | null;
};
type Totali = { righe: number; ricavo: number; costo: number; margine: number; margine_pct: number | null; con_avviso: number };

const ETICHETTA: Record<Stato, string> = { da_ordinare: "Da ordinare", ordinato: "In arrivo", arrivato: "Arrivato: da consegnare", consegnato: "Consegnato", annullato: "Annullato" };
const COLORE: Record<Stato, string> = {
  da_ordinare: "bg-amber-100 text-amber-900", ordinato: "bg-sky-100 text-sky-900", arrivato: "bg-emerald-100 text-emerald-900",
  consegnato: "bg-slate-100 text-slate-700", annullato: "bg-slate-100 text-slate-400 line-through",
};
const eur = (v: number | null) => v == null ? "—" : new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR", useGrouping: "always" }).format(v);
const giorno = (d: string | null) => d ? d.slice(0, 10).split("-").reverse().join("/") : "";
const oggi = () => new Date().toISOString().slice(0, 10);

export default function ForniturePage() {
  const [righe, setRighe] = useState<Fornitura[]>([]);
  const [totali, setTotali] = useState<Totali | null>(null);
  const [tutte, setTutte] = useState(false);
  const [cerca, setCerca] = useState("");
  const [carica, setCarica] = useState(true);
  const [inCorso, setInCorso] = useState("");
  const [op, setOp] = useOperatore();

  const [giro, setGiro] = useState(0);
  const leggi = useCallback(() => { setCarica(true); setGiro(g => g + 1); }, []);
  useEffect(() => {
    let vivo = true;
    fetchAPI(`/api/forniture?${tutte ? "" : "aperte=true"}`)
      .then(r => { if (vivo) { setRighe(r.forniture || []); setTotali(r.totali || null); } })
      .catch(toastErrore)
      .finally(() => { if (vivo) setCarica(false); });
    return () => { vivo = false; };
  }, [tutte, giro]);

  const gruppi = useMemo(() => {
    const q = cerca.trim().toLowerCase();
    const viste = righe.filter(r => !q || [r.cliente_nome, r.descrizione, r.codice, r.fornitore_nome, r.ordine_fornitore, ...(r.matricole || [])]
      .some(v => (v || "").toLowerCase().includes(q)));
    const m = new Map<string, { nome: string; id: string | null; righe: Fornitura[] }>();
    for (const r of viste) {
      const k = r.anagrafica_id || "magazzino";
      if (!m.has(k)) m.set(k, { nome: r.cliente_nome || "Magazzino", id: r.anagrafica_id, righe: [] });
      m.get(k)!.righe.push(r);
    }
    return [...m.values()];
  }, [righe, cerca]);

  async function arrivato(r: Fornitura) {
    const sn = window.prompt(`«${r.descrizione}» è arrivato.\nMatricole (facoltative, separate da spazio o virgola):`, "");
    if (sn === null) return;
    setInCorso(r.id);
    try {
      await fetchAPI("/api/forniture/arrivo", { method: "POST", body: JSON.stringify({ operatore: op, ids: [r.id], matricole: sn.trim() ? { [r.id]: sn } : {} }) });
      toast.success("Segnato come arrivato");
      leggi();
    } catch (e) { toastErrore(e); } finally { setInCorso(""); }
  }

  async function bolla(g: { nome: string; id: string | null; righe: Fornitura[] }) {
    const pronte = g.righe.filter(r => r.stato === "arrivato" && !r.ddt_id);
    if (!g.id || !pronte.length) return;
    if (!window.confirm(`Bolla di consegna per ${g.nome}: ${pronte.length} ${pronte.length === 1 ? "riga" : "righe"} arrivate.\nViene stampata in 2 copie da far firmare a chi ritira. Procedo?`)) return;
    setInCorso(g.id);
    try {
      const e = await fetchAPI("/api/forniture/ddt", { method: "POST", body: JSON.stringify({ operatore: op, anagrafica_id: g.id }) });
      try {
        await fetchAPI(`/api/documenti/${e.ddt.id}/stampa`, { method: "POST", body: JSON.stringify({ copie: 2 }) });
        toast.success(`${e.ddt.sigla} creato e mandato in stampa (2 copie): farne firmare una`);
      } catch { toast.warning(`${e.ddt.sigla} creato, ma la stampa non è partita: stamparlo da Ordini e preventivi → DDT`); }
      leggi();
    } catch (e) { toastErrore(e); } finally { setInCorso(""); }
  }

  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Forniture</h1>
        <Input className="max-w-xs" placeholder="Cerca cliente, articolo, ordine, matricola…" value={cerca} onChange={e => setCerca(e.target.value)} />
        <Button variant={tutte ? "default" : "outline"} size="sm" onClick={() => { setCarica(true); setTutte(v => !v); }}>{tutte ? "Tutte" : "Solo aperte"}</Button>
        <Button variant="outline" size="sm" onClick={leggi} disabled={carica}>{carica ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}</Button>
        <div className="ml-auto"><SceltaOperatore value={op} onChange={setOp} compatto /></div>
      </div>

      {totali && totali.righe > 0 && (
        <p className="text-sm text-muted-foreground">
          {totali.righe} righe · ricavo {eur(totali.ricavo)} · costo {eur(totali.costo)} · margine <b>{eur(totali.margine)}</b>
          {totali.margine_pct != null && ` (${totali.margine_pct.toLocaleString("it-IT")}% sul costo)`}
          {totali.con_avviso > 0 && <span className="text-red-700"> · {totali.con_avviso} da controllare</span>}
        </p>
      )}

      {!carica && gruppi.length === 0 && <Card className="p-6 text-sm text-muted-foreground">Nessuna fornitura {tutte ? "" : "aperta"}.</Card>}

      {gruppi.map(g => {
        const pronte = g.righe.filter(r => r.stato === "arrivato" && !r.ddt_id).length;
        return (
          <Card key={g.id || "magazzino"} className="p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-semibold">{g.nome}</h2>
              {g.id && pronte > 0 && (
                <Button size="sm" onClick={() => bolla(g)} disabled={inCorso === g.id}>
                  {inCorso === g.id ? <Loader2 className="size-4 animate-spin" /> : <FileSignature className="size-4" />} Bolla da firmare ({pronte})
                </Button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr><th className="py-1 pr-3">Articolo</th><th className="pr-3">Q.tà</th><th className="pr-3">Fornitore e ordine</th><th className="pr-3">Stato</th>
                    <th className="pr-3 text-right">Vendita</th><th className="pr-3 text-right">Costo</th><th className="pr-3 text-right">Margine</th><th /></tr>
                </thead>
                <tbody>
                  {g.righe.map(r => {
                    const inRitardo = r.stato === "ordinato" && !!r.atteso_il && r.atteso_il < oggi();
                    return (
                      <tr key={r.id} className="border-t align-top">
                        <td className="py-2 pr-3">
                          <div>{r.descrizione}{r.codice ? <span className="text-muted-foreground"> · {r.codice}</span> : null}</div>
                          {r.matricole?.length > 0 && <div className="text-xs text-muted-foreground">S/N {r.matricole.join(", ")}</div>}
                          {r.note && <div className="text-xs text-muted-foreground">{r.note}</div>}
                        </td>
                        <td className="pr-3">{Number(r.quantita).toLocaleString("it-IT")}</td>
                        <td className="pr-3">{r.fornitore_nome || "—"}{r.ordine_fornitore ? <div className="text-xs text-muted-foreground">{r.ordine_fornitore}</div> : null}</td>
                        <td className="pr-3">
                          <span className={`inline-block rounded px-2 py-0.5 text-xs ${COLORE[r.stato]}`}>{ETICHETTA[r.stato]}</span>
                          {r.stato === "ordinato" && r.atteso_il && <div className={`text-xs ${inRitardo ? "text-red-700 font-medium" : "text-muted-foreground"}`}>{inRitardo ? "in ritardo: era atteso il " : "atteso il "}{giorno(r.atteso_il)}</div>}
                          {r.fattura_numero && <div className="text-xs text-muted-foreground">fattura {r.fattura_numero}</div>}
                        </td>
                        <td className="pr-3 text-right whitespace-nowrap">{eur(r.prezzo_vendita)}</td>
                        <td className="pr-3 text-right whitespace-nowrap">{eur(r.costo)}</td>
                        <td className="pr-3 text-right whitespace-nowrap">
                          {eur(r.margine)}{r.margine_pct != null && <span className="text-muted-foreground"> · {r.margine_pct.toLocaleString("it-IT")}%</span>}
                          {r.avviso && <div className="text-xs text-red-700">{r.avviso}</div>}
                        </td>
                        <td className="text-right">
                          {(r.stato === "ordinato" || r.stato === "da_ordinare") && (
                            <Button size="sm" variant="outline" onClick={() => arrivato(r)} disabled={inCorso === r.id}>
                              {inCorso === r.id ? <Loader2 className="size-4 animate-spin" /> : <PackageCheck className="size-4" />} Arrivato
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

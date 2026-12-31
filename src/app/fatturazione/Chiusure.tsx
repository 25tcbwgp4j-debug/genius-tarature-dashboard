"use client";

// Chiusura di giornata, riepilogo mensile e pacchetto per il commercialista.

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Archive, CalendarDays, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { fattChiusura, fattUrlChiusura, fattUrlPacchetto } from "@/lib/api";
import { eur, rifMargine } from "./util";
import { oggiRoma } from "@/lib/date";

interface Dati {
  etichetta: string; n_emesse: number; n_ricevute: number; n_incassi: number;
  tot_emesse: { imponibile: number; iva: number; totale: number };
  tot_ricevute: { imponibile: number; iva: number; totale: number };
  tot_incassi: number; incassi_per_modalita: Record<string, number>; imponibile_per_aliquota: Record<string, number>;
  /** registro del regime del margine (beni usati) del periodo: fatture + scontrini */
  regime_margine?: { righe: number; corrispettivi: number; costi: number; margine: number; iva: number; senza_costo: number };
}

export function Chiusure({ societa }: { societa: string }) {
  const [giorno, setGiorno] = useState(oggiRoma);
  const [periodo, setPeriodo] = useState<"giorno" | "mese">("giorno");
  const [d, setD] = useState<(Dati & { _k: string }) | null>(null);
  const [err, setErr] = useState<{ k: string; m: string } | null>(null);
  const [tentativo, setTentativo] = useState(0);
  const soc = societa;
  const chiave = `${soc}|${periodo}|${giorno}`;
  const errore = err?.k === chiave ? err.m : "";
  const loading = d?._k !== chiave && !errore;

  useEffect(() => {
    let vivo = true;
    fattChiusura(soc, periodo, giorno)
      .then((r: Dati) => { if (vivo) setD({ ...r, _k: `${soc}|${periodo}|${giorno}` }); })
      .catch((e: Error) => { if (vivo) { setErr({ k: `${soc}|${periodo}|${giorno}`, m: e.message }); toast.error(e.message); } });
    return () => { vivo = false; };
  }, [soc, periodo, giorno, tentativo]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarDays className="size-4" />
        <input type="date" className="h-8 rounded-md border border-input bg-background px-2 text-sm" value={giorno} onChange={(e) => setGiorno(e.target.value)} />
        <Button size="sm" variant={periodo === "giorno" ? "default" : "outline"} onClick={() => setPeriodo("giorno")}>Giornata</Button>
        <Button size="sm" variant={periodo === "mese" ? "default" : "outline"} onClick={() => setPeriodo("mese")}>Mese</Button>
        <a href={fattUrlChiusura(soc, periodo, giorno)} target="_blank" rel="noreferrer" className="ml-auto">
          <Button size="sm" variant="outline"><Printer /> Stampa / PDF</Button>
        </a>
        <a href={fattUrlPacchetto(soc, giorno)}><Button size="sm"><Archive /> Pacchetto commercialista (ZIP del mese)</Button></a>
      </div>
      {errore ? (
        <div className="space-y-2 rounded-md border border-red-300 p-3 text-sm"><div className="text-red-700">Non riesco a caricare la chiusura: {errore}</div>
          <Button size="sm" variant="outline" onClick={() => { setErr(null); setTentativo((t) => t + 1); }}>Riprova</Button></div>
      ) : loading || !d || d._k !== chiave ? <div className="flex justify-center py-8"><Loader2 className="animate-spin" /></div> : (
        <>
          <div className="text-sm text-muted-foreground">{periodo === "giorno" ? "Chiusura di giornata" : "Riepilogo mensile"} {d.etichetta}</div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Card className="p-3"><div className="text-xs text-muted-foreground">Fatture emesse</div><div className="text-lg font-semibold">{d.n_emesse}</div><div className="text-xs">{eur(d.tot_emesse.totale)}</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Imponibile vendite</div><div className="text-lg font-semibold">{eur(d.tot_emesse.imponibile)}</div><div className="text-xs">IVA {eur(d.tot_emesse.iva)}</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Incassato</div><div className="text-lg font-semibold">{eur(d.tot_incassi)}</div><div className="text-xs">{d.n_incassi} incassi</div></Card>
            <Card className="p-3"><div className="text-xs text-muted-foreground">Fatture ricevute</div><div className="text-lg font-semibold">{d.n_ricevute}</div><div className="text-xs">{eur(d.tot_ricevute.totale)} · IVA {eur(d.tot_ricevute.iva)}</div></Card>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <Card className="p-3">
              <div className="mb-2 text-sm font-medium">Incassi per modalità</div>
              {Object.entries(d.incassi_per_modalita).map(([k, v]) => <div key={k} className="flex justify-between text-sm"><span>{k}</span><span className="tabular-nums">{eur(v)}</span></div>)}
              {!Object.keys(d.incassi_per_modalita).length && <div className="text-sm text-muted-foreground">Nessun incasso</div>}
            </Card>
            <Card className="p-3">
              <div className="mb-2 text-sm font-medium">Imponibile vendite per aliquota</div>
              {Object.entries(d.imponibile_per_aliquota).map(([k, v]) => <div key={k} className="flex justify-between text-sm"><span>{k}</span><span className="tabular-nums">{eur(v)}</span></div>)}
            </Card>
          </div>
          {!!d.regime_margine?.righe && (
            <Card className="p-3">
              <div className="mb-2 text-sm font-medium">Regime del margine — beni usati ({rifMargine(oggiRoma())})</div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-0.5 text-sm sm:grid-cols-4">
                <span>Vendite ({d.regime_margine.righe})</span><span className="tabular-nums">{eur(d.regime_margine.corrispettivi)}</span>
                <span>Prezzi di acquisto</span><span className="tabular-nums">{eur(d.regime_margine.costi)}</span>
                <span>Margine</span><span className="tabular-nums">{eur(d.regime_margine.margine)}</span>
                <span className="font-medium">IVA sul margine (22/122)</span><span className="font-medium tabular-nums">{eur(d.regime_margine.iva)}</span>
              </div>
              {d.regime_margine.senza_costo > 0 && <div className="mt-1 text-xs text-red-700 dark:text-red-300">{d.regime_margine.senza_costo} righe senza prezzo di acquisto: l&apos;IVA è calcolata sull&apos;intero prezzo, completale.</div>}
            </Card>
          )}
          <p className="text-xs text-muted-foreground">Gli scontrini del registratore di cassa non sono ancora compresi: si aggiungono con il collegamento alla cassa.</p>
        </>
      )}
    </div>
  );
}

"use client";

// 14/12/2026 (esame integrale Apple, punto C): POS SumUp e PayPal → fatture.
// Il gestionale abbina da solo (ogni 30 minuti in orario di negozio, o con «Abbina adesso») SOLO i casi certi: stesso
// importo al centesimo, una sola fattura e un solo movimento, stesso cliente se il movimento ha un nome. Qui restano i
// casi dubbi con le proposte: niente è stato scritto, si decide a mano.

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CheckCircle2, ExternalLink, Link2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { incAbbinaPos, incAzione, incPosDaAbbinare, type PosDaAbbinare, type PosPropostaFattura } from "@/lib/api";
import { toastErrore } from "@/lib/errori";
import { dataIt, eur } from "./util";

const NOME: Record<string, string> = { pos: "POS", paypal: "PayPal" };

export function PosDaAbbinareLista({ onApriFattura, onCambiato }: { onApriFattura: (id: string) => void; onCambiato: () => void }) {
  const [voci, setVoci] = useState<PosDaAbbinare[] | null>(null);
  const [busy, setBusy] = useState("");

  const carica = useCallback(async () => {
    try { setVoci((await incPosDaAbbinare()).voci); } catch (e) { toastErrore(e); setVoci([]); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- prima lettura della lista dal gestionale
  useEffect(() => { carica(); }, [carica]);

  async function abbinaAdesso() {
    setBusy("giro");
    try {
      const r = await incAbbinaPos();
      toast.success(r.abbinati || r.gia_nel_registro
        ? `Abbinati da soli: ${r.abbinati} · già nel registro: ${r.gia_nel_registro} · da abbinare a mano: ${r.da_abbinare}`
        : `Nessun abbinamento certo · da abbinare a mano: ${r.da_abbinare}`);
      onCambiato();
      await carica();
    } catch (e) { toastErrore(e); } finally { setBusy(""); }
  }

  async function segna(v: PosDaAbbinare, p: PosPropostaFattura) {
    // somma di più movimenti: ogni movimento si registra sulla fattura (incasso parziale finché la somma non la chiude)
    const ids = p.tipo === "somma" ? (p.incassi || []).map((x) => x.id) : [v.incasso.id];
    const cosa = p.tipo === "somma" ? `i ${ids.length} movimenti (${(p.incassi || []).map((x) => eur(x.importo)).join(" + ")})`
      : `il ${NOME[v.incasso.fonte] || v.incasso.fonte} di ${eur(v.incasso.importo)} del ${dataIt(v.incasso.data)}`;
    const diff = p.differenza ? `\nATTENZIONE: differenza di ${eur(Math.abs(p.differenza))} con quanto resta da incassare.` : "";
    if (!confirm(`Registrare ${cosa} sulla fattura ${p.numero} (${p.cliente || ""})?${diff}`)) return;
    setBusy(v.incasso.id + p.id);
    try {
      for (const id of ids) await incAzione(id, { azione: "fattura_pagata", fattura_ids: [p.id] });
      toast.success(`Fattura ${p.numero}: incasso registrato`);
      onCambiato();
      await carica();
    } catch (e) { toastErrore(e); await carica(); } finally { setBusy(""); }
  }

  return (
    <div className="space-y-2 rounded-lg border border-sky-500/40 bg-sky-500/5 p-3" data-testid="pos-da-abbinare">
      <div className="flex flex-wrap items-center gap-2">
        <Link2 className="size-4" />
        <span className="text-sm font-medium">POS e PayPal da abbinare a mano{voci ? ` (${voci.length})` : ""}</span>
        <Button size="xs" className="ml-auto" disabled={!!busy} onClick={abbinaAdesso}
          title="Abbina adesso i casi certi (stesso importo al centesimo, una sola fattura e un solo movimento)">
          {busy === "giro" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Abbina adesso
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Ogni 30 minuti, in orario di negozio, il gestionale abbina da solo i casi certi.
        Qui sotto i casi dubbi: non è stato scritto nulla.</p>
      {voci === null && <Loader2 className="size-4 animate-spin" />}
      {voci?.length === 0 && <div className="text-xs text-muted-foreground">Nessun caso dubbio.</div>}
      {voci?.map((v, i) => (
        <div key={`${v.incasso.id}-${i}`} className="space-y-1 rounded-md bg-background p-2 text-sm">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="rounded bg-muted px-1.5 py-0.5 text-xs">{NOME[v.incasso.fonte] || v.incasso.fonte}</span>
            <b className="tabular-nums">{eur(v.incasso.importo)}</b>
            <span className="text-xs">{v.incasso.ordinante}</span>
            <span className="ml-auto text-xs text-muted-foreground">{dataIt(v.incasso.data)}</span>
          </div>
          <div className="text-xs text-amber-700 dark:text-amber-300">{v.motivo}</div>
          {v.proposte.map((p) => (
            <div key={p.id + (p.incassi || []).map((x) => x.id).join()} className="flex flex-wrap items-center gap-1.5 text-xs">
              <span>Fattura <b>{p.numero}</b> del {dataIt(p.data)} · {p.cliente} · resta {eur(p.residuo)}
                {p.tipo === "somma" && ` · somma: ${(p.incassi || []).map((x) => `${eur(x.importo)} (${dataIt(x.data)})`).join(" + ")}`}
                {p.differenza ? ` · differenza ${eur(p.differenza)}` : ""}</span>
              <Button size="xs" variant="outline" disabled={!!busy} onClick={() => segna(v, p)}>
                {busy === v.incasso.id + p.id ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Registra su questa fattura</Button>
              <Button size="xs" variant="ghost" onClick={() => onApriFattura(p.id)}><ExternalLink /> Apri</Button>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

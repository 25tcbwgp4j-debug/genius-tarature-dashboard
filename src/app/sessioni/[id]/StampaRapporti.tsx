"use client";

// 03/11/2026 (Christian): «Stampa rapporti» chiede quali stampare, così per rifarne uno non si ristampano tutti.
// 01/12/2026 (Christian): la stessa identica scelta vale per le ETICHETTE (pecette): tutte, nessuna o solo alcune.
import { useState } from "react";
import { Printer, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export interface RapportoDaStampare { rdt: string; descrizione: string }

const TESTI = {
  rapporti: { titolo: "Quali rapporti vuoi stampare?", uno: "1 rapporto", tanti: "rapporti" },
  etichette: { titolo: "Quali etichette vuoi stampare?", uno: "1 etichetta", tanti: "etichette" },
} as const;

export function StampaRapportiDialog({ rapporti, onChiudi, onStampa, cosa = "rapporti" }: {
  rapporti: RapportoDaStampare[]; onChiudi: () => void; onStampa: (rdt: string[]) => void;
  cosa?: "rapporti" | "etichette";
}) {
  const [scelti, setScelti] = useState<string[]>(rapporti.map((r) => r.rdt));
  const cambia = (rdt: string) => setScelti((x) => (x.includes(rdt) ? x.filter((y) => y !== rdt) : [...x, rdt]));
  const t = TESTI[cosa];
  const Icona = cosa === "etichette" ? Tag : Printer;
  return (
    <Dialog open onOpenChange={(aperto) => { if (!aperto) onChiudi(); }}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>{t.titolo}</DialogTitle></DialogHeader>
        <div className="flex gap-3 text-sm">
          <button type="button" className="underline" onClick={() => setScelti(rapporti.map((r) => r.rdt))}>Tutti</button>
          <button type="button" className="underline" onClick={() => setScelti([])}>Nessuno</button>
        </div>
        <div className="space-y-1">
          {rapporti.map((r) => (
            <label key={r.rdt} className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm hover:bg-muted">
              <input type="checkbox" className="size-4" checked={scelti.includes(r.rdt)} onChange={() => cambia(r.rdt)} />
              <span className="font-mono font-semibold">{r.rdt}</span>
              <span className="min-w-0 flex-1 break-words">{r.descrizione}</span>
            </label>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onChiudi}>Annulla</Button>
          <Button disabled={!scelti.length} onClick={() => onStampa(scelti.length === rapporti.length ? [] : scelti)}>
            <Icona className="size-4" /> Stampa {scelti.length === 1 ? t.uno : `${scelti.length} ${t.tanti}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

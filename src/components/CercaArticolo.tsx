"use client";

// Ricerca articolo unica (fattura, cassa del giorno, dal 01/12/2026 anche il preventivo della scheda di assistenza): cerca per descrizione, codice o codice a barre nel
// MAGAZZINO e nel LISTINO di fatturazione (tarature, assistenza, spedizioni…). Con la pistola dei codici a
// barre il codice arriva seguito da Invio: se corrisponde a un prodotto lo aggiunge subito.

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { magPerCodice, magProdotti, type Prodotto } from "@/lib/api";
import { BadgeAttivita, useAttivita, type Attivita } from "@/components/attivita";
import { euro as euroFmt } from "@/lib/formato";   // 14/12/2026 (lotto 3 punto 5): un solo formato euro

export interface ArticoloScelto { descrizione: string; prezzo_ivato: number | null; aliquota: number; prodotto_id?: string | null; codice?: string | null;
  /** 01/12/2026: dati del magazzino per chi li usa (preventivo della scheda): codice a barre, giacenza, pezzo col seriale */
  barcode?: string | null; giacenza?: number | null; gestisce_giacenza?: boolean; serializzato?: boolean;
  /** 01/12/2026: usato/ricondizionato in regime del margine (iPhone, Mac del magazzino usato): si vende solo dalla Cassa */
  margine?: boolean }

/** 01/12/2026: un articolo del magazzino come scelta (una sola regola per scanner e clic sull'elenco). */
const daProdotto = (p: Prodotto): ArticoloScelto => ({
  descrizione: p.descrizione, prezzo_ivato: Number(p.prezzo), aliquota: Number(p.aliquota), prodotto_id: p.id, codice: p.codice,
  barcode: p.barcode, giacenza: p.giacenza != null ? Number(p.giacenza) : null, gestisce_giacenza: !!p.gestisce_giacenza,
  serializzato: !!(p.serializzato || p.pezzo),
  margine: p.regime_iva === "margine" || p.categoria_merce === "usato_margine" || p.categoria_merce === "ricondizionato" });
export interface VoceListino { codice?: string | null; descrizione: string; prezzo_ivato: number | null; aliquota: number; gruppo?: string; attivita?: string | null }

// prima le voci della divisione scelta, poi quelle senza divisione, in fondo quelle dell'altra (con il badge):
// es. «spedizione» → in Apple esce prima «Spese di spedizione A/R» a 28 €, in Tarature quella a 36,60 € (02/10/2026)
const peso = (a: string | null | undefined, att: Attivita) => (a === att ? 0 : a ? 2 : 1);

const eur = (v: number) => euroFmt(v || 0);
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export function CercaArticolo({ onScelto, listino = [], placeholder = "Cerca articolo: nome, codice o spara il codice a barre…", className = "", attivita, evidenziato = false }: {
  onScelto: (a: ArticoloScelto) => void; listino?: VoceListino[]; placeholder?: string; className?: string; evidenziato?: boolean;
  /** divisione del documento (fattura); se manca vale il selettore in alto */
  attivita?: Attivita;
}) {
  const { attivita: attSelettore } = useAttivita();
  const att = attivita || attSelettore;
  const [q, setQ] = useState("");
  const [prod, setProd] = useState<Prodotto[]>([]);
  const [qProd, setQProd] = useState("");   // la ricerca che ha prodotto «prod» (le risposte vecchie si scartano)
  const ultima = useRef("");
  const [aperto, setAperto] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) return;
    const cerca = q.trim();
    const t = setTimeout(() => {
      ultima.current = cerca;
      magProdotti(cerca, false, 15)
        .then((r) => { if (ultima.current === cerca) { setProd(r.prodotti || []); setQProd(cerca); } })
        .catch(() => { if (ultima.current === cerca) { setProd([]); setQProd(cerca); } });
    }, 200);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const fuori = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setAperto(false); };
    document.addEventListener("mousedown", fuori);
    return () => document.removeEventListener("mousedown", fuori);
  }, []);

  // ogni parola cercata deve comparire (es. «tar multi» trova «Taratura multimetro»)
  const parole = norm(q).split(/\s+/).filter(Boolean);
  const dalMagazzino = q.trim().length < 2 ? [] : [...prod].sort((a, b) => peso(a.attivita, att) - peso(b.attivita, att));
  const codiciMagazzino = new Set(dalMagazzino.map((p) => p.codice).filter(Boolean));
  const dalListino = q.trim().length < 2 ? [] : listino.filter((v) => {
    if (v.codice && codiciMagazzino.has(v.codice)) return false;   // già nell'elenco del magazzino: niente doppioni
    const t = norm(`${v.descrizione} ${v.codice || ""} ${v.gruppo || ""}`);
    return parole.every((p) => t.includes(p));
  }).sort((a, b) => peso(a.attivita, att) - peso(b.attivita, att)).slice(0, 12);
  const aggiornati = qProd === q.trim();   // i risultati del magazzino corrispondono a quello che c'è scritto adesso

  function scegli(a: ArticoloScelto) { onScelto(a); setQ(""); setProd([]); setQProd(""); ultima.current = ""; setAperto(false); }

  async function invio() {
    const c = q.trim();
    if (!c) return;
    // sembra un codice: provo il codice a barre (anche la sigla Apple «MW493ZM/A» o «1PMW493ZM-A» letta dall'etichetta)
    if (/^[0-9A-Za-z/()-]{6,}$/.test(c) && !c.includes(" ")) {
      try {
        const p = await magPerCodice(c);
        scegli(daProdotto(p));
        return;
      } catch { /* non è un codice: resta la ricerca per testo */ }
    }
    const primo = dalMagazzino[0] ? daProdotto(dalMagazzino[0])
      : dalListino[0] ? { descrizione: dalListino[0].descrizione, prezzo_ivato: dalListino[0].prezzo_ivato, aliquota: dalListino[0].aliquota } : null;
    // scelta automatica solo se i risultati sono quelli della parola scritta ADESSO (non della ricerca precedente)
    if (primo && aggiornati && dalMagazzino.length + dalListino.length === 1) scegli(primo);
  }

  const vuoto = q.trim().length >= 2 && !dalListino.length && !dalMagazzino.length;
  return (
    <div ref={box} className={`relative ${className}`}>
      <Search className={`pointer-events-none absolute left-2 ${evidenziato ? "top-3 size-5 text-primary" : "top-2 size-4 text-muted-foreground"}`} />
      <Input className={evidenziato ? "h-11 border-2 border-primary pl-9 text-base font-medium shadow-sm ring-2 ring-primary/20 placeholder:text-foreground/60" : "h-8 pl-8"} placeholder={placeholder} value={q}
        onChange={(e) => { setQ(e.target.value); setAperto(true); if (e.target.value.trim().length < 2) setProd([]); }}
        onFocus={() => setAperto(true)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); invio(); } if (e.key === "Escape") setAperto(false); }} />
      {aperto && (dalListino.length > 0 || dalMagazzino.length > 0 || vuoto) && (
        <div className="absolute z-30 mt-1 max-h-80 w-full min-w-[min(320px,calc(100vw-2rem))] overflow-auto rounded-md border bg-popover text-sm shadow-lg">
          {dalMagazzino.length > 0 && <div className="px-2 pt-2 text-[10px] font-semibold uppercase text-muted-foreground">Magazzino</div>}
          {dalMagazzino.map((p) => (
            <button key={p.id} type="button" className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left hover:bg-muted"
              onClick={() => scegli(daProdotto(p))}>
              <span className="truncate">{p.descrizione}{p.barcode ? <span className="ml-1 text-xs text-muted-foreground">{p.barcode}</span> : null}
                {p.attivita && p.attivita !== att ? <BadgeAttivita a={p.attivita} className="ml-1" /> : null}</span>
              <span className="shrink-0 tabular-nums">{eur(Number(p.prezzo))}{p.gestisce_giacenza ? <span className="ml-1 text-xs text-muted-foreground">({Number(p.giacenza)} pz)</span> : null}</span>
            </button>
          ))}
          {dalListino.length > 0 && <div className="px-2 pt-2 text-[10px] font-semibold uppercase text-muted-foreground">Listino</div>}
          {dalListino.map((v, i) => (
            <button key={`${v.codice}-${i}`} type="button" className="flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left hover:bg-muted"
              onClick={() => scegli({ descrizione: v.descrizione, prezzo_ivato: v.prezzo_ivato, aliquota: v.aliquota, codice: v.codice })}>
              <span className="truncate">{v.descrizione.replace(/^Rapporto di Taratura per /, "Taratura ").replace(/ n\. RDT \d+-$/, "")}
                {v.attivita && v.attivita !== att ? <BadgeAttivita a={v.attivita} className="ml-1" /> : null}</span>
              <span className="shrink-0 tabular-nums">{v.prezzo_ivato !== null ? eur(v.prezzo_ivato) : "prezzo libero"}</span>
            </button>
          ))}
          {vuoto && <div className="px-2 py-2 text-muted-foreground">Nessun articolo trovato: scrivi la descrizione a mano o aggiungilo in Magazzino.</div>}
        </div>
      )}
    </div>
  );
}

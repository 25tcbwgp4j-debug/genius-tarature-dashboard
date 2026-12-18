"use client";

// Trattativa MePA della sessione (18/12/2026, migr. 260, caso Capitale Lavoro).
// Numero, stato, CIG e termini stanno sulla sessione e passano da soli nella bozza di fattura.
// La fattura non parte finché la trattativa non è stipulata e non c'è il CIG (lo controlla il backend).

import { useState } from "react";
import { Landmark } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateSession } from "@/lib/api";
import { MEPA_STATI, type Mepa, type MepaStato } from "@/lib/mepa";

const data = (v?: string) => (v ? v.slice(0, 10).split("-").reverse().join("/") : "");

const CAMPI: { k: keyof Mepa; label: string; tipo?: string; ph?: string; max?: number }[] = [
  { k: "numero", label: "N. trattativa", ph: "es. 7043066", max: 20 },
  { k: "procedura", label: "Nostra procedura n.", ph: "es. 3813242", max: 20 },
  { k: "cig", label: "CIG", ph: "10 caratteri", max: 10 },
  { k: "cup", label: "CUP (se indicato)", ph: "15 caratteri", max: 15 },
  { k: "offerta_il", label: "Offerta inviata il", tipo: "date" },
  { k: "termine_stipula", label: "Stipula prevista entro", tipo: "date" },
  { k: "stipulata_il", label: "Stipulata il", tipo: "date" },
  { k: "giorni_pagamento", label: "Pagamento (giorni da fattura)", tipo: "number", ph: "es. 30" },
  { k: "oggetto", label: "Oggetto", max: 200 },
  { k: "referente", label: "Punto ordinante / referente", max: 200 },
  { k: "note", label: "Note", max: 500 },
];

export function TrattativaMepa({ sessionId, mepa, onSalvato }: {
  sessionId: string; mepa?: Mepa | null; onSalvato: () => void;
}) {
  const [apri, setApri] = useState(false);
  const [d, setD] = useState<Mepa>(mepa || { stato: "da_pubblicare", giorni_pagamento: 30, split_payment: false });
  const [salvo, setSalvo] = useState(false);

  const salva = async (dati: Mepa | Record<string, never>, testo: string) => {
    setSalvo(true);
    try {
      await updateSession(sessionId, { mepa: dati });
      toast.success(testo);
      setApri(false);
      onSalvato();
    } catch (e) {
      toast.error(`Trattativa non salvata: ${e instanceof Error ? e.message : e}`);
    } finally {
      setSalvo(false);
    }
  };

  const modulo = (
    <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <label className="space-y-1 text-xs text-sky-900">Stato
        <select className="h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground" value={d.stato}
          onChange={(e) => setD({ ...d, stato: e.target.value as MepaStato })}>
          {Object.entries(MEPA_STATI).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </label>
      {CAMPI.map((c) => (
        <label key={c.k} className="space-y-1 text-xs text-sky-900">{c.label}
          <Input type={c.tipo || "text"} min={c.tipo === "number" ? 0 : undefined} maxLength={c.max} placeholder={c.ph}
            className="text-foreground" value={String(d[c.k] ?? "")} onChange={(e) => setD({ ...d, [c.k]: e.target.value })} />
        </label>
      ))}
      <label className="flex items-center gap-2 text-sm text-sky-900 sm:col-span-2">
        <input type="checkbox" checked={!!d.split_payment} onChange={(e) => setD({ ...d, split_payment: e.target.checked })} />
        Split payment (l&apos;IVA la versa l&apos;ente: ci paga solo l&apos;imponibile)
      </label>
      <div className="flex gap-2 sm:col-span-2 lg:col-span-4">
        <Button size="sm" disabled={salvo} onClick={() => salva(d, "Trattativa MePA salvata")}>Salva trattativa</Button>
        <Button size="sm" variant="outline" disabled={salvo} onClick={() => { setApri(false); if (mepa) setD(mepa); }}>Annulla</Button>
      </div>
    </div>
  );

  if (!mepa) {
    return apri ? (
      <div className="rounded-lg border-2 border-sky-400 bg-sky-50 p-3">
        <p className="text-sm font-semibold text-sky-900">Trattativa MePA di questa sessione</p>
        {modulo}
      </div>
    ) : (
      <div>
        <Button size="sm" variant="outline" onClick={() => setApri(true)}>
          <Landmark className="mr-1 size-4" /> È una trattativa MePA
        </Button>
      </div>
    );
  }

  const st = MEPA_STATI[mepa.stato] || MEPA_STATI.da_pubblicare;
  const righe = [
    mepa.procedura && `nostra procedura ${mepa.procedura}`,
    mepa.offerta_il && `offerta inviata il ${data(mepa.offerta_il)}`,
    mepa.stipulata_il ? `stipulata il ${data(mepa.stipulata_il)}` : mepa.termine_stipula && `stipula prevista entro il ${data(mepa.termine_stipula)}`,
    mepa.giorni_pagamento != null && mepa.giorni_pagamento !== "" && `pagamento a ${mepa.giorni_pagamento} giorni`,
    mepa.split_payment && "split payment",
  ].filter(Boolean).join(" · ");
  const manca = [mepa.stato !== "stipulata" && "la stipula", !mepa.cig && "il CIG"].filter(Boolean).join(" e ");

  return (
    <div className="rounded-lg border-2 border-sky-600 bg-sky-50 p-4" data-testid="trattativa-mepa">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-lg font-extrabold tracking-wide text-sky-800">
            <Landmark className="mr-1 inline size-5" /> TRATTATIVA MEPA {mepa.numero ? `N. ${mepa.numero}` : "(numero da ricevere)"}
            <span className={`ml-2 rounded px-2 py-0.5 align-middle text-xs font-semibold ${st.color}`}>{st.label}</span>
          </p>
          {mepa.oggetto && <p className="text-sm font-medium text-sky-900">{mepa.oggetto}</p>}
          <p className="text-sm text-sky-900">CIG: <strong>{mepa.cig || "non ancora ricevuto"}</strong>{mepa.cup ? ` · CUP: ${mepa.cup}` : ""}{righe ? ` · ${righe}` : ""}</p>
          {mepa.referente && <p className="text-sm text-sky-900">Referente: {mepa.referente}</p>}
          {mepa.note && <p className="mt-1 text-sm text-sky-900">{mepa.note}</p>}
          <p className="mt-1 text-xs font-semibold text-sky-800">
            {mepa.stato === "non_aggiudicata" ? "Trattativa non aggiudicata: la fattura MePA non si può emettere."
              : manca ? `Non si può ancora fatturare: manca ${manca}.` : "Pronta per la fattura: ordine, CIG e termini entrano da soli nella bozza."}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button size="sm" variant="outline" onClick={() => setApri((v) => !v)}>Modifica</Button>
          <Button size="sm" variant="outline" disabled={salvo}
            onClick={() => { if (confirm("Togliere i dati della trattativa MePA da questa sessione?")) salva({}, "Trattativa MePA tolta"); }}>
            Togli
          </Button>
        </div>
      </div>
      {apri && modulo}
    </div>
  );
}

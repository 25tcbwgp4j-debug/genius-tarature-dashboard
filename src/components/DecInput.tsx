"use client";

// Campo importo/quantità «all'italiana»: accetta la virgola (e il punto), tiene il testo mentre si scrive
// e passa fuori il numero. Niente type="number": su Safari/iPad la virgola darebbe un valore vuoto.

import { useState } from "react";
import { Input } from "@/components/ui/input";

// 14/12/2026 (lotto 3 punto 5): il lettore degli importi vive in lib/importi.ts (unico per tutte le pagine);
// qui si ripubblica per chi lo importava da DecInput.
import { aMeta, parseDec, fmtDec } from "@/lib/importi";
export { parseDec, dec0, fmtDec } from "@/lib/importi";

export function DecInput({ value, onValue, vuotoSeZero = false, ...props }: {
  value: number | null | undefined; onValue: (v: number | null) => void; vuotoSeZero?: boolean;
} & Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type">) {
  const [t, setT] = useState(fmtDec(value, vuotoSeZero));
  const [prec, setPrec] = useState(value);
  if (value !== prec) {   // valore cambiato da fuori (altro giorno, server, riga tolta): riallineo il testo
    setPrec(value);
    if (parseDec(t) !== (value ?? null)) setT(fmtDec(value, vuotoSeZero));
  }
  const v = parseDec(t);
  return (
    <Input type="text" inputMode="decimal" autoComplete="off" aria-invalid={v !== null && Number.isNaN(v) && !aMeta(t) ? true : undefined} {...props} value={t}
      onChange={(e) => {
        setT(e.target.value);
        const n = parseDec(e.target.value);
        if (n === null || !Number.isNaN(n)) onValue(n);
      }} />
  );
}

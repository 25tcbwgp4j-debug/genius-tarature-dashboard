"use client";

// LIVELLI DI ACCESSO (01/10/2026): cosa può fare l'utente collegato, chiesto UNA volta al backend
// (/api/autorizzazioni/io) e condiviso con sidebar e pagine. Per l'amministratore tiene anche il numero
// di richieste di autorizzazione in attesa (badge della voce «Autorizzazioni»).
// Nascondere i pulsanti è solo comodità: il blocco vero è sul backend (403).

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { autIo, type Permessi } from "@/lib/api";
import { aggiornaRiepilogo, azzeraRiepilogo, iscriviRiepilogo } from "@/lib/riepilogo";

const PUBBLICHE = ["/login", "/forgot-password", "/reset-password"];

interface Ctx {
  permessi: Permessi | null;
  /** true solo quando il backend ha confermato che è un amministratore (mentre carica: false) */
  admin: boolean;
  caricato: boolean;
  nInAttesa: number;
  aggiornaInAttesa: () => void;
}
const PermessiCtx = createContext<Ctx>({ permessi: null, admin: false, caricato: false, nInAttesa: 0, aggiornaInAttesa: () => undefined });

export function usePermessi() { return useContext(PermessiCtx); }

export function PermessiProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const pubblica = PUBBLICHE.some((p) => pathname === p || pathname.startsWith(p + "/"));
  // i permessi valgono per la sessione: passando da una pagina pubblica (login) si richiedono di nuovo (può essere un altro utente)
  const [caricati, setCaricati] = useState<Permessi | null>(null);
  const daRileggere = useRef(true);
  const [nInAttesa, setNInAttesa] = useState(0);
  const permessi = pubblica ? null : caricati;

  useEffect(() => {
    if (pubblica) { daRileggere.current = true; azzeraRiepilogo(); return; }
    if (!daRileggere.current) return;
    let annullato = false;
    // se fallisce (backend in avvio) si riprova al prossimo cambio pagina
    autIo().then((p) => { if (!annullato) { daRileggere.current = false; setCaricati(p); } }).catch(() => undefined);
    return () => { annullato = true; };
  }, [pubblica, pathname]);

  const admin = !!permessi?.admin;
  const aggiornaInAttesa = useCallback(() => {
    if (!admin) return;
    void aggiornaRiepilogo("autorizzazioni");
  }, [admin]);

  useEffect(() => {
    if (!admin) return;
    // 31/12/2026 (S-51): il numero arriva col riepilogo condiviso, non più con una chiamata a parte ogni 30 s
    return iscriviRiepilogo("autorizzazioni", (d) => setNInAttesa(Array.isArray(d) ? d.length : 0));
  }, [admin]);

  return (
    <PermessiCtx.Provider value={{ permessi, admin, caricato: !!permessi, nInAttesa: admin ? nInAttesa : 0, aggiornaInAttesa }}>
      {children}
    </PermessiCtx.Provider>
  );
}

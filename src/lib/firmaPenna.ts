// 01/12/2026 (Christian): collegamento tra la scheda (banco) e lo SCHERMO FIRMA sulla Wacom (/firma), nello stesso browser.
import type { TipoFirma } from "@/lib/assistenza";

export const CANALE_FIRMA = "firma-penna";
export type MessaggioFirma =
  | { k: "ping" } | { k: "presente" }
  | { k: "richiesta"; sid: string; tipo: TipoFirma }
  | { k: "annulla" }
  | { k: "firmata"; sid: string; tipo: TipoFirma };

const CHIAVE_POS = "firma-penna-finestra";
// iMac SX: la Wacom One è a SINISTRA dello schermo dell'iMac (CGDisplayBounds -1920, -103, 1920×1080, verificato 01/12/2026)
const POS_WACOM = { left: -1920, top: -103, width: 1920, height: 1080 };

/** Lo schermo firma ricorda dov'è stato messo (la Wacom), così la prossima finestra si apre lì. */
export function salvaPosizioneFinestra() {
  try {
    localStorage.setItem(CHIAVE_POS, JSON.stringify({ left: window.screenX, top: window.screenY, width: window.outerWidth, height: window.outerHeight }));
  } catch { /* archivio del browser non disponibile */ }
}

function posizione() {
  try {
    const p = JSON.parse(localStorage.getItem(CHIAVE_POS) || "null");
    if (p && [p.left, p.top, p.width, p.height].every((n) => Number.isFinite(n)) && p.width > 300 && p.height > 300) return p;
  } catch { /* niente */ }
  return POS_WACOM;
}

/** Apre lo schermo firma (sulla Wacom se il browser lo consente). Con sid/tipo parte subito con quella firma. */
export function apriSchermoFirma(sid?: string, tipo?: TipoFirma): Window | null {
  const p = posizione();
  const url = sid && tipo ? `/firma?sid=${encodeURIComponent(sid)}&tipo=${tipo}` : "/firma";
  return window.open(url, "firma-penna", `popup=yes,left=${p.left},top=${p.top},width=${p.width},height=${p.height}`);
}

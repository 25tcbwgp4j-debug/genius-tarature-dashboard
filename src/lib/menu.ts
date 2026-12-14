// CHI VEDE COSA NEL MENU (14/12/2026, esame integrale lotto 3 punto 10). Regola pura (la provano i test), usata dalla sidebar.
// Il blocco vero resta nel backend (403); qui si evita di mostrare voci che poi rispondono «non abilitato».
import { paginaDelTitolare } from "./riservate";

// voci che si vedono solo a chi vede le schede di assistenza (titolare + operatori abilitati: dal 23/10/2026 anche GSX,
// voci e prezzi ufficiali). 28/10/2026: la Chat WhatsApp Apple la vedono tutti.
// 14/12/2026 (lotto 3 punto 10): anche «Riparazioni Apple GSX» e «Ricambi da ordinare» lavorano sulle schede (il backend
// le ferma per l'operatore non abilitato): prima comparivano a tutti e davano errore.
// Il Magazzino ricambi (23/10/2026, Christian) lo vedono e lo modificano tutti: non è qui.
export const DELLE_SCHEDE = new Set([
  "/assistenza", "/assistenza/voci", "/assistenza/gsx", "/assistenza/ricambi-gsx", "/assistenza/prezzi-ufficiali", "/rubrica-apple",
  "/assistenza/gsx-riparazioni", "/assistenza/ricambi-da-ordinare",
]);

export type ChiGuarda = { admin: boolean; assistenzaOperatori: boolean; bustePaga?: boolean };

/** true se la voce del menu `href` va mostrata a chi guarda. */
export function voceVisibile(href: string, c: ChiGuarda): boolean {
  if (!c.admin && paginaDelTitolare(href)) return false;
  if (DELLE_SCHEDE.has(href) && !c.admin && !c.assistenzaOperatori) return false;
  // buste paga (16/10/2026): solo l'account del titolare, non ogni amministratore
  if (href === "/buste-paga" && !c.bustePaga) return false;
  return true;
}

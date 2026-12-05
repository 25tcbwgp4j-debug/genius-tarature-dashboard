// Preventivo a righe delle schede di assistenza: portato da genius-lab-dashboard/src/lib/banco/estimate.ts (02/10/2026).
// Stesse regole del backend (assistenza_api.totale_righe / testo_righe).
/**
 * Il preventivo è fatto di righe, non di due caselle.
 *
 * Due specie di riga:
 *  · voce fissa (opt === null)  → si somma sempre
 *  · ipotesi    (opt = 0,1,2…)  → sono ALTERNATIVE fra cui il cliente sceglie,
 *                                 e nel totale entra solo quella con on = true
 *
 * Nasce da come Genius Lab scrive i preventivi da anni: il 24% ha
 * «1° IPOTESI: riparazione …» e «2° IPOTESI: sostituzione integrale …».
 */

export type EstimateLine = {
  t: string                 // la voce
  p: number | string        // importo ('' se ancora da decidere)
  iva?: boolean             // clienti business e rivenditori
  listino?: number | null   // prezzo barrato: «(scontato da € 530)» NON è un addebito
  nota?: string | null      // 'compreso | senza | solo recupero dati'
  opt?: number | null       // null = voce fissa; 0,1,2… = ipotesi alternativa
  on?: boolean              // l'ipotesi scelta (per le aggiungibili: presa)
  b?: number                // blocco: 0 = preventivo, 1… = preventivo aggiuntivo (05/10/2026)
  agg?: boolean             // ipotesi AGGIUNGIBILE: si somma all'ipotesi scelta (es. solo recupero backup)
  voce_id?: string          // voce di preventivo da cui viene
  acc?: boolean             // 28/10/2026: voce di un preventivo già accettato (le voci nuove vanno nell'aggiuntivo)
  // 01/12/2026 (Christian): ARTICOLO DI MAGAZZINO scansionato nel preventivo. `p` resta il prezzo della RIGA (= pu × qta):
  // accettato il preventivo esce dalla giacenza (una volta sola), rifiutato o tolto rientra (backend assistenza_magazzino)
  prodotto_id?: string | null
  codice?: string | null    // codice a barre / codice articolo letto
  qta?: number              // pezzi (1-99)
  pu?: number | null        // prezzo di vendita del singolo pezzo, IVA compresa
}

/** 01/12/2026: la riga è un articolo di magazzino (mouse, cavo, alimentatore…) */
export const eArticolo = (r: EstimateLine) => !!r.prodotto_id
/** 01/12/2026: cambia i pezzi di un articolo ricalcolando il prezzo della riga dal prezzo unitario */
export const conQuantita = (r: EstimateLine, q: number): EstimateLine => {
  const qta = Math.max(1, Math.min(99, Math.round(q) || 1))
  return { ...r, qta, p: r.pu != null ? Math.round(r.pu * qta * 100) / 100 : r.p }
}

/** 05/12/2026 (revisione Apple): STESSA regola di backend/importi.py (leggi_importo). Prima qui «1.200» diventava 1,20 €
 *  (il PRONTO partiva al cliente con 1,20 € e lo schermo del preventivo mostrava 1,20 € mentre il backend salvava 1.200 €).
 *  «1.200» · «1.200,00» · «1200,5» · «1200.5» · «€ 1.200,50» → 1200 · 1200 · 1200,5 · 1200,5 · 1200,5.
 *  null = vuoto o senza cifre; NaN = scritto in modo ambiguo («1,2,3», «1.200.50»): chi chiama mostra l'errore. */
export const leggiImporto = (v: unknown): number | null => {
  if (v == null || typeof v === 'boolean') return null
  if (typeof v === 'number') return v
  let t = String(v).replace(/€|EUR/g, '').replace(/[\s\u00a0']/g, '')
  if (!t || !/\d/.test(t)) return null
  const segno = t.startsWith('-') ? -1 : 1
  t = t.replace(/^[+-]+/, '')
  if (!/^[\d.,]+$/.test(t) || !/^\d/.test(t)) return NaN
  const migliaia = (s: string, sep: string) => new RegExp(`^[1-9]\\d{0,2}(?:\\${sep}\\d{3})+$`).test(s)
  const p = t.includes('.'), c = t.includes(',')
  if (p && c) {
    const [dec, mil] = t.lastIndexOf(',') > t.lastIndexOf('.') ? [',', '.'] : ['.', ',']
    const i = t.lastIndexOf(dec), intero = t.slice(0, i), d = t.slice(i + 1)
    if (intero.includes(dec) || !/^\d+$/.test(d) || !migliaia(intero, mil)) return NaN
    return segno * Number(intero.split(mil).join('') + '.' + d)
  }
  if (c) {
    const pezzi = t.split(',')
    if (pezzi.length === 2) return pezzi[0] && pezzi[1] ? segno * Number(pezzi[0] + '.' + pezzi[1]) : NaN
    return migliaia(t, ',') ? segno * Number(t.split(',').join('')) : NaN
  }
  if (p) {
    const pezzi = t.split('.')
    if (pezzi.length === 2) {
      if (!pezzi[0] || !pezzi[1]) return NaN
      return segno * (pezzi[1].length === 3 && migliaia(t, '.') ? Number(pezzi[0] + pezzi[1]) : Number(t))
    }
    return migliaia(t, '.') ? segno * Number(t.split('.').join('')) : NaN
  }
  return segno * Number(t)
}

export const num = (v: unknown): number => {
  const n = leggiImporto(v)
  return n != null && Number.isFinite(n) ? n : 0
}

export const isActive = (r: EstimateLine) => r.opt == null || r.on === true

export const IVA = 0.22

/**
 * Quanto pesa una riga sul totale.
 *
 * Se la voce è scritta «+IVA» l'importo è il NETTO e il cliente paga il lordo:
 * su 561 preventivi dell'archivio scritti così, in 9 casi su 10 il prezzo
 * segnato sulla scheda è esattamente l'importo × 1,22. Sommare il netto voleva
 * dire copiare un preventivo da 378 € e ritrovarselo a 310.
 */
export const rowTotal = (r: EstimateLine): number =>
  Math.round(num(r.p) * (r.iva ? 1 + IVA : 1) * 100) / 100

export const total = (lines: EstimateLine[]): number =>
  Math.round((lines ?? []).filter(isActive).reduce((t, r) => t + rowTotal(r), 0) * 100) / 100

/** Il totale se il cliente scegliesse l'ipotesi i-esima (voci fisse comprese). */
export const totalWith = (lines: EstimateLine[], opt: number): number => {
  const fixed = lines.filter((r) => r.opt == null).reduce((t, r) => t + rowTotal(r), 0)
  const alt = lines.find((r) => r.opt === opt)
  return Math.round((fixed + (alt ? rowTotal(alt) : 0)) * 100) / 100
}

/** Il testo che finisce nella mail e nel PDF del cliente. */
export function estimateText(lines: EstimateLine[]): string {
  const one = (r: EstimateLine) => {
    let s = r.t
    if (r.prodotto_id && (r.qta ?? 1) > 1) s += ` (${r.qta} PZ)`   // 01/12/2026: come il backend (testo_riga)
    if (r.p !== '' && r.p != null) s += ` € ${r.p}`
    if (r.iva) s += '+IVA'
    if (r.listino) s += ` (scontato da € ${r.listino})`
    if (r.nota) s += ` (${r.nota})`
    return s
  }
  const fixed = lines.filter((r) => r.opt == null).map(one)
  const alts = lines.filter((r) => r.opt != null)
  const out = [...fixed]
  alts.forEach((r, i) => out.push(`${i + 1}° IPOTESI: ${one(r)}`))
  return out.join('\n')
}

/* ─────────────────────────────────────────────────────────────────────────────
   Rileggere un preventivo già scritto, per riusarlo su un lavoro uguale.
   Verificato su 6.688 preventivi accettati: il totale ricalcolato coincide
   col prezzo di scheda nel 79% dei casi, zero errori di lettura.
   ──────────────────────────────────────────────────────────────────────────── */

const RE_LISTINO = /\(\s*(?:scont\w*\s*da|da\s*listino)\s*€\s*(\d+)\s*\)?/i
const RE_NOTA = /\((compreso|probabile|senza|solo)\s+recupero\s+(?:dati|backup)\)?/i

/** Nei preventivi vecchi l'euro è scritto EURO, EUR o €. */
const normEuro = (t: string) =>
  String(t).replace(/\bEUR(?:O)?\b\.?/gi, '€').replace(/€\s*€/g, '€').replace(/\s+/g, ' ').trim()

function readLine(txt: string, opt: number | null): EstimateLine {
  let t = normEuro(txt)
  let listino: number | null = null
  let nota: string | null = null
  let iva = false

  const mL = t.match(RE_LISTINO)
  if (mL) { listino = Number(mL[1]); t = t.replace(mL[0], ' ') }   // non è un addebito
  const mN = t.match(RE_NOTA)
  if (mN) { nota = mN[0].replace(/[()]/g, '').trim().toLowerCase().replace(/^compreso/, 'probabile'); t = t.replace(mN[0], ' ') }
  if (/\+\s*IVA/i.test(t)) { iva = true; t = t.replace(/\+\s*IVA/gi, ' ') }

  const mP = t.match(/€\s*(\d+(?:[.,]\d+)?)/)              // il primo importo è il prezzo
  const p = mP ? Math.round(parseFloat(mP[1].replace(',', '.'))) : ''
  if (mP) t = t.replace(mP[0], ' ')

  t = t.replace(/\s+/g, ' ').replace(/^[\s,;.:()-]+|[\s,;.:()-]+$/g, '').trim()
  return { t, p, iva, listino, nota, opt, on: opt === 0 }
}

export function parseEstimate(text: string): EstimateLine[] {
  const t = normEuro(text)
  if (!t) return []
  const marks = [...t.matchAll(/(\d)\s*°\s*(?:IPOTESI\s*:?)?/gi)]
  const out: EstimateLine[] = []

  const readFixed = (chunk: string) => {
    const re = /(.+?)€\s*\d+(?:[.,]\d+)?\s*(?:\+\s*IVA)?(?:\s*\((?:scont|da listino)[^)]*\))?(?:\s*\((?:compreso|senza|solo)[^)]*\))?/gi
    let m: RegExpExecArray | null
    let end = 0
    while ((m = re.exec(chunk)) !== null) { out.push(readLine(m[0], null)); end = re.lastIndex }
    const rest = chunk.slice(end).trim()
    if (rest.length > 4) out.push({ t: rest, p: '', iva: false, listino: null, nota: null, opt: null, on: false })
  }

  if (!marks.length) { readFixed(t); return out.length ? out : [{ t, p: '', opt: null }] }

  const head = t.slice(0, marks[0].index).trim()
  if (head.length > 4) readFixed(head)            // spese di spedizione, test in ingresso…
  marks.forEach((mk, i) => {
    const from = (mk.index ?? 0) + mk[0].length
    const to = i + 1 < marks.length ? (marks[i + 1].index ?? t.length) : t.length
    const line = readLine(t.slice(from, to), i)
    if (line.t || line.p !== '') out.push(line)
  })
  return out
}

/* ─────────────────────────────────────────────────────────────────────────────
   05/10/2026 — blocchi (preventivo aggiuntivo), ipotesi aggiungibili e spedizione a flag.
   Stesse regole del backend (assistenza_preventivo.py). Prezzi IVA COMPRESA.
   ──────────────────────────────────────────────────────────────────────────── */

export const NOTE_RECUPERO = ['probabile recupero dati', 'senza recupero dati', 'solo recupero dati']
export const blocco = (r: EstimateLine) => r.b ?? 0
export const blocchi = (lines: EstimateLine[]): number[] => {
  const s = [...new Set((lines ?? []).map(blocco))].sort((a, b) => a - b)
  return s.length ? s : [0]
}
export type Ipotesi = { opt: number; n: number; agg: boolean; righe: { r: EstimateLine; i: number }[]; totale: number; scelta: boolean }
/** Ipotesi del blocco (righe con lo stesso opt = un'ipotesi fatta di più voci), con l'indice della riga nell'elenco. */
export function ipotesiDelBlocco(lines: EstimateLine[], b: number): Ipotesi[] {
  const g = new Map<number, { r: EstimateLine; i: number }[]>()
  lines.forEach((r, i) => { if (blocco(r) === b && r.opt != null) g.set(r.opt, [...(g.get(r.opt) ?? []), { r, i }]) })
  return [...g.keys()].sort((a, b2) => a - b2).map((opt, k) => {
    const righe = g.get(opt)!
    return { opt, n: k + 1, agg: righe.some((x) => x.r.agg), righe, totale: Math.round(righe.reduce((t, x) => t + rowTotal(x.r), 0) * 100) / 100,
      scelta: righe.every((x) => x.r.on) }
  })
}
export const totaleConSpedizione = (lines: EstimateLine[], spedizione: number) => Math.round((total(lines) + (spedizione || 0)) * 100) / 100
/** Prossimo numero di ipotesi libero nel blocco. */
export const nuovoOpt = (lines: EstimateLine[], b: number) => Math.max(-1, ...lines.filter((r) => blocco(r) === b && r.opt != null).map((r) => r.opt as number)) + 1
/** Scegli l'ipotesi (alternativa) del blocco: le altre alternative si spengono, le aggiungibili restano come sono. */
export const scegliIpotesi = (lines: EstimateLine[], b: number, opt: number) =>
  lines.map((r) => (blocco(r) !== b || r.opt == null || r.agg ? r : { ...r, on: r.opt === opt }))

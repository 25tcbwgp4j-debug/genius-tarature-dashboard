import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE_NAME } from "@/lib/auth";
import { controllaSessione } from "@/lib/authRoute";

/**
 * Proxy server-side: inoltra le richieste del frontend al backend Railway.
 *
 * Auth a 2 livelli:
 *   1) Bearer JWT — letto dal cookie httpOnly "gt-auth" (utente loggato).
 *      Il backend identifica l'utente e applica il ruolo (admin/operator).
 *   2) Nessun ripiego con la chiave di servizio: senza JWT nessuna credenziale (13/11/2026).
 *
 * Cosi' la dashboard fa azioni come l'utente loggato (con audit log corretto)
 * e i DELETE admin-only fallano per gli operatori, non per la chiave globale.
 */

// tempo massimo di attesa della risposta del backend (le operazioni più lunghe, es. decodifica GSX, stanno sotto i 60 s)
const UPSTREAM_TIMEOUT_MS = 150_000;

const BACKEND_URL =
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "https://tarature-api-production.up.railway.app";


// Headers della richiesta originale che inoltriamo al backend
const FORWARDED_REQ_HEADERS = new Set([
  "content-type",
  "accept",
  "accept-language",
  "cache-control",
  // autorizzazione sul posto: l'amministratore digita la sua password sul dispositivo dell'operatore
  "x-admin-email",
  "x-admin-password",
  "x-motivo",
  // Genius Lab Gestionale: attività scelta nel selettore (tarature | apple)
  "x-attivita",
  // 15/11/2026 (piano Genius 5.2 e 5.5): versione della scheda letta (409 se un altro operatore l'ha salvata nel frattempo)
  // e chiave di idempotenza degli incassi (stessa richiesta ripetuta = stesso esito, mai un secondo incasso)
  "x-scheda-versione",
  "idempotency-key",
  "x-chiave-idempotenza",
]);

// Headers della risposta backend che restituiamo al client
const FORWARDED_RES_HEADERS = new Set([
  "content-type",
  "content-disposition",
  "content-length",
  "cache-control",
  "etag",
  "last-modified",
  // 05/12/2026: allegati WhatsApp dei clienti (/api/chat-apple-staff/media): il backend li manda con
  // «Content-Security-Policy: sandbox» e «nosniff»; senza inoltrarle la protezione si perdeva qui
  "content-security-policy",
  "x-content-type-options",
]);

async function forward(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<NextResponse> {
  // 15/11/2026 (B-34): fuori dal proxy, il JWT si verifica qui (stesse risposte 401 di prima)
  const sessione = await controllaSessione(request);
  if (sessione instanceof NextResponse) return sessione;
  const { path } = await context.params;
  const pathname = "/" + (path || []).join("/");
  const search = request.nextUrl.search || "";
  const url = `${BACKEND_URL}${pathname}${search}`;

  // Prepara headers da inoltrare al backend.
  // Headers.set() lancia TypeError "The string did not match the expected pattern"
  // se il valore contiene caratteri non-token (newline, null, control chars).
  // Wrap in try/catch per non bloccare richiesta su cookie/header corrotti.
  const outHeaders = new Headers();
  const safeSet = (name: string, value: string) => {
    try {
      // Strip newline/CR/null (WebIDL bytestring violators) per evitare reject
      const sanitized = value.replace(/[\r\n\0]/g, "").trim();
      if (sanitized) outHeaders.set(name, sanitized);
    } catch {
      // Skip header malformato (es. JWT con caratteri non-ASCII)
    }
  };
  for (const [k, v] of request.headers.entries()) {
    if (FORWARDED_REQ_HEADERS.has(k.toLowerCase())) {
      safeSet(k, v);
    }
  }
  // Auth: preferisci JWT utente (cookie) → identifica l'utente lato backend.
  // Fallback X-API-Key per chiamate pre-login (health) o legacy compat.
  // 08/10/2026 (sicurezza fase 0): la chiave di servizio NON si aggiunge più alle chiamate degli operatori.
  // Prima partiva sempre insieme al JWT: un JWT scaduto o di un utente disattivato passava grazie alla chiave.
  // Il backend accetta il JWT dello staff anche sugli endpoint «a chiave» (auth.chiave_o_staff).
  const userJwt = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  // 13/11/2026 (revisione sicurezza): senza cookie NON si aggiunge più la chiave di servizio (ramo mai usato: il proxy
  // Next risponde già 401 a /api/* senza sessione). Senza JWT la richiesta parte senza credenziali e il backend la rifiuta.
  if (userJwt) {
    safeSet("Authorization", `Bearer ${userJwt}`);
  }

  // Corpo richiesta (solo per POST/PUT/PATCH/DELETE con body)
  let body: BodyInit | undefined = undefined;
  if (!["GET", "HEAD"].includes(request.method)) {
    body = await request.arrayBuffer();
  }

  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: request.method,
      headers: outHeaders,
      body,
      // Edge runtime: disabilita cache
      cache: "no-store",
      // 05/12/2026 (manutenzione B-25): se il backend non risponde, si chiude dopo 150 s con un 504 chiaro invece di
      // tenere la funzione Vercel appesa fino al limite di 300 s (il 05/12 mattina 75 richieste ferme 5 minuti l'una).
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      return NextResponse.json(
        { detail: "Il gestionale non ha risposto in tempo: riprova fra poco" },
        { status: 504 },
      );
    }
    const msg = err instanceof Error ? err.message : "upstream error";
    return NextResponse.json(
      { detail: `Backend non raggiungibile: ${msg}` },
      { status: 502 },
    );
  }

  // Prepara response per il client
  const resHeaders = new Headers();
  for (const [k, v] of upstream.headers.entries()) {
    if (FORWARDED_RES_HEADERS.has(k.toLowerCase())) {
      resHeaders.set(k, v);
    }
  }
  const resBody = await upstream.arrayBuffer();

  return new NextResponse(resBody, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: resHeaders,
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return forward(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return forward(request, context);
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return forward(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return forward(request, context);
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return forward(request, context);
}

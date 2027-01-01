import { NextRequest, NextResponse } from "next/server";
import { verifyJwt, AUTH_COOKIE_NAME } from "@/lib/auth";
import { paginaDelTitolare } from "@/lib/riservate";

// Proxy Next.js 16 (ex middleware): protegge tutte le route tranne /login e static.
// Verifica il JWT HS256 nel cookie httpOnly, redirige a /login se mancante o invalido.
// La pagina /utenti e' admin-only — controllo aggiuntivo qui.
//
// Audit P1.15 (06/05/2026): refresh sliding del JWT. Se il token e' a meno
// di 7 giorni dalla scadenza (TTL totale 30gg backend), chiamiamo
// /api/auth/refresh per ottenere un nuovo cookie con TTL fresco. Evita
// che operatori trovino logout improvviso al 31° giorno di uso silenzioso.

const PUBLIC_PATHS = ["/login", "/forgot-password", "/reset-password"];
// livelli di accesso: le sezioni del titolare sono in lib/riservate.ts (02/10/2026: il magazzino, carico
// compreso, è anche dell'operatore)
// Soglia refresh: rinnova se mancano <7gg alla scadenza
const REFRESH_THRESHOLD_SEC = 7 * 24 * 60 * 60;

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Route pubbliche (pagina login)
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return NextResponse.next();
  }

  const secret = process.env.AUTH_JWT_SECRET || process.env.AUTH_SECRET || "";

  // Se l'auth non e' configurata sul deploy, blocca tutto per sicurezza
  if (!secret) {
    const url = new URL("/login", request.url);
    url.searchParams.set("error", "not_configured");
    return NextResponse.redirect(url);
  }

  // Per chiamate API (fetch dal client), restituisci 401 JSON invece di redirect HTML
  const isApiCall = pathname.startsWith('/api/');

  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token) {
    if (isApiCall) {
      return NextResponse.json({ detail: 'Non autenticato' }, { status: 401 });
    }
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("from", pathname);
    return NextResponse.redirect(url);
  }
  const payload = await verifyJwt(token, secret);
  if (!payload) {
    if (isApiCall) {
      return NextResponse.json({ detail: 'Sessione scaduta' }, { status: 401 });
    }
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("from", pathname);
    return NextResponse.redirect(url);
  }

  // Gating admin-only su rotte server-rendered (oltre al backend che gia' rifiuta)
  // L'operatore che apre a mano l'URL vede «Riservato al titolare» (l'indirizzo resta quello che ha scritto)
  if (!isApiCall && paginaDelTitolare(pathname) && payload.role !== "admin") {
    return NextResponse.rewrite(new URL("/riservato", request.url));
  }
  // Buste paga del lavoro domestico (16/10/2026): SOLO l'account del titolare, non ogni amministratore
  if (!isApiCall && (pathname === "/buste-paga" || pathname.startsWith("/buste-paga/"))
      && String(payload.email || "").toLowerCase() !== "info@avantifiori.it") {
    return NextResponse.rewrite(new URL("/riservato", request.url));
  }

  // Espone i dati utente alle pagine via header di RICHIESTA.
  //
  // Prima si faceva res.headers.set(...) su NextResponse.next(): quelli sono header
  // di RISPOSTA (verso il browser), mentre headers() nei server component/action
  // legge quelli della RICHIESTA. I due non comunicavano, quindi ensureAdmin()
  // vedeva sempre role=null e /utenti e /audit erano rotti anche per l'admin —
  // e per giunta email/ruolo/id finivano nella risposta HTTP verso il browser.
  // La forma corretta e' NextResponse.next({ request: { headers } }), vedi
  // node_modules/next/dist/docs/.../proxy.md "Setting Headers". Audit 16/07.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-user-email", payload.email);
  requestHeaders.set("x-user-role", payload.role);
  requestHeaders.set("x-user-id", payload.sub);
  const res = NextResponse.next({ request: { headers: requestHeaders } });

  // Refresh sliding (audit P1.15): se il token scade entro 7gg, chiamiamo
  // backend /api/auth/refresh e settiamo nuovo cookie. Best-effort: se la
  // chiamata fallisce, l'utente continua con il vecchio token finche' valido.
  const nowSec = Math.floor(Date.now() / 1000);
  const msToExp = (payload.exp || 0) - nowSec;
  if (msToExp > 0 && msToExp < REFRESH_THRESHOLD_SEC) {
    try {
      const apiUrl =
        process.env.NEXT_PUBLIC_API_URL ||
        "https://tarature-api-production.up.railway.app";
      const refreshRes = await fetch(`${apiUrl}/api/auth/refresh`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        // edge runtime fetch: no body needed
        // 01/01/2027: tempo massimo, se il backend non risponde la pagina si apre col token vecchio (prima restava appesa)
        signal: AbortSignal.timeout(5_000),
      });
      if (refreshRes.ok) {
        const data = (await refreshRes.json()) as { token?: string };
        if (data.token) {
          // Setta nuovo cookie httpOnly. TTL coerente con backend (30gg).
          res.cookies.set({
            name: AUTH_COOKIE_NAME,
            value: data.token,
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: 30 * 24 * 60 * 60,
          });
        }
      }
    } catch {
      // Best-effort: se Railway e' irraggiungibile dal Edge runtime,
      // l'utente continua con il vecchio token finche' valido.
    }
  }

  return res;
}

export const config = {
  // Escludi asset statici e favicon dal proxy (non servono auth)
  // 15/11/2026 (B-34, consumi Vercel): /api/backend e /api/riepilogo controllano il JWT da sole (lib/authRoute), /api/versione
  // è pubblica (solo il numero di build): passando dal proxy ogni chiamata costava due invocazioni.
  matcher: ["/((?!api/backend/|api/backend$|api/riepilogo|api/versione|\\.well-known|_next/static|_next/image|_next/data|favicon.ico|robots.txt|sitemap.xml|manifest.json|sw.js|workbox-.*|icon-.*\\.png|apple-touch-icon.*\\.png).*)"],
};

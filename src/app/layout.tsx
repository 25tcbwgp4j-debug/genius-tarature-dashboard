import { AggiornaVersione } from "@/components/AggiornaVersione";
import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { OperatoreRichiesto } from "@/components/Operatore";
import { Sidebar } from "@/components/sidebar";
import { ThemeProvider } from "@/components/theme-provider";
import { PermessiProvider } from "@/components/permessi";
import { AutorizzazioneDialog } from "@/components/AutorizzazioneDialog";
import { GuardiaTitolare } from "@/components/RiservatoTitolare";
import { BonificiAvviso } from "@/components/BonificiAvviso";
import { DaRichiamare } from "@/components/DaRichiamare";
import { SoloConAccesso } from "@/components/SoloConAccesso";
import { ChiamataInArrivo } from "@/components/ChiamataInArrivo";
import { DopoBonifico } from "@/components/DopoBonifico";
import { StripeAvviso } from "@/components/StripeAvviso";
import { PilaAvvisi } from "@/components/PilaAvvisi";
import { AttivitaProvider } from "@/components/attivita";
import { DialoghiApp } from "@/components/Conferma";
import { TabelleSchede } from "@/components/TabelleSchede";

const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // 15/11/2026 (piano 2.13): ogni pagina ha il suo titolo nella scheda del browser («Scontrino · Genius Lab»)
  title: { default: "Genius Lab Gestionale", template: "%s · Genius Lab" },
  description: "Gestionale Genius Lab: laboratorio tarature F-GAS e assistenza Mac e iPhone",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Genius Lab",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180" },
      { url: "/apple-touch-icon-167.png", sizes: "167x167" },
      { url: "/apple-touch-icon-152.png", sizes: "152x152" },
    ],
  },
};

export const viewport: Viewport = {
  // 15/11/2026 (piano 2.14): barra di stato scura col tema scuro di sistema
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#10b981" },
    { media: "(prefers-color-scheme: dark)", color: "#030712" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

const SW_REGISTER = `
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // updateViaCache 'none' + update(): il service worker nuovo si prende subito, senza cache HTTP di mezzo (04/10/2026)
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then((reg) => reg.update()).catch((err) => {
      console.warn('SW registration failed:', err);
    });
  });
}
`;

// 15/11/2026 (piano 2.14): il tema scuro si applica PRIMA che la pagina si disegni (niente lampo bianco all'apertura
// della PWA). Stessa regola di ThemeProvider: scelta salvata su questo dispositivo, altrimenti quella del sistema.
const TEMA_SUBITO = `try{var t=localStorage.getItem('tarature-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="it" className={`${geist.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: TEMA_SUBITO }} />
      </head>
      {/* 15/11/2026 (piano 2.2): la pagina ha altezza FISSA (h-dvh) e scorre solo <main>: così le testate «sticky» (scheda,
          elenchi) restano davvero ferme in alto e il menu laterale non scorre via. In stampa torna tutto a flusso normale. */}
      <body className="flex h-dvh overflow-hidden bg-gray-50 dark:bg-gray-950 print:block print:h-auto print:overflow-visible">
        <a href="#contenuto" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow dark:focus:bg-gray-900">Vai al contenuto</a>
        <ThemeProvider>
          <PermessiProvider>
           <AttivitaProvider>
            <Sidebar />
            {/* 13/11/2026: spazio di sicurezza in fondo pari all'altezza della pila degli avvisi (e della barra verde del bonifico),
                così nessun pulsante fisso copre l'ultimo contenuto della pagina. min-w-0: la pagina non scorre mai di lato */}
            {/* 15/11/2026 (piano 2.12): sotto i 1024px c'è la barra superiore fissa del menu (alta 3rem + zona della tacca):
                <main> parte SOTTO la barra, così niente scorre sotto il pulsante del menu */}
            <main id="contenuto" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto overscroll-contain outline-none bg-gray-50 dark:bg-gray-950 p-3 sm:p-6 max-lg:mt-[calc(3rem+env(safe-area-inset-top))] print:mt-0 print:overflow-visible pb-[calc(var(--pila-avvisi-h,0px)+var(--barra-bonifico-h,0px)+0.75rem)] sm:pb-[calc(var(--pila-avvisi-h,0px)+var(--barra-bonifico-h,0px)+1.5rem)] print:p-0">
              <GuardiaTitolare>{children}</GuardiaTitolare>
              <AggiornaVersione />
            </main>
            {/* operazioni protette dell'operatore: password dell'admin sul posto o richiesta in attesa */}
            <AutorizzazioneDialog />
            {/* 13/11/2026: avvisi fissi solo a sessione confermata dal backend (mai prima dell'accesso) */}
            <SoloConAccesso>
            {/* 13/11/2026: fila unica in basso a destra per bonifici, Stripe e da richiamare (prima si coprivano coi contenuti) */}
            <PilaAvvisi />
            {/* bonifici arrivati sul conto SumUp: pulsante rosso su ogni pagina (02/10/2026) */}
            <BonificiAvviso />
            {/* pagamenti Stripe ricevuti (riconciliati da soli o NON abbinati): stesso stile, sopra i bonifici (07/10/2026) */}
            <StripeAvviso />
            {/* 12/11/2026: le cose da gestire delle Tarature non sono più qui ma nella home Tarature (DaGestireTarature) */}
            {/* 04/11/2026: telefonate col flag «da richiamare», su ogni pagina finché qualcuno non le segna fatte */}
            <DaRichiamare />
            {/* 05/11/2026: chi sta chiamando mentre il telefono squilla, con le sue ultime schede (collegamento CTI del centralino) */}
            <ChiamataInArrivo />
            {/* dopo l'abbinamento di un bonifico: avviso ritiro / etichetta / spedizione della scheda (29/10/2026) */}
            <DopoBonifico />
            </SoloConAccesso>
           </AttivitaProvider>
          </PermessiProvider>
          <Toaster richColors position="top-right" />
          {/* 15/11/2026 (piano 2.5): conferme e motivi con i dialoghi dell'app, non quelli del browser */}
          <DialoghiApp />
          {/* 30/11/2026 (Christian): operatore scelto da dentro qualsiasi finestra, senza chiuderla */}
          <OperatoreRichiesto />
          {/* 15/11/2026 (piano 2.9): le tabelle con classe «tabella-schede» diventano schede su iPhone */}
          <TabelleSchede />
        </ThemeProvider>
        <Script id="sw-register" strategy="afterInteractive">
          {SW_REGISTER}
        </Script>
      </body>
    </html>
  );
}

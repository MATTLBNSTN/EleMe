import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Plus_Jakarta_Sans, Inter } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "ElementMe — Product Intelligence",
  description:
    "Scan a cosmetics or skincare product to get ingredients, pricing, and social sentiment.",
};

/*
  LAY-1: viewportFit=cover lets us paint into the notch/status-bar/home-indicator
  zone so env(safe-area-inset-*) insets (applied on TopNav and the ProfileForm
  bottom bar) actually take effect. themeColor is split per scheme so the
  browser chrome matches the active theme (THEME-1).
*/
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FDFBF7" },
    { media: "(prefers-color-scheme: dark)", color: "#1a1c1a" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // ICON-1: toggle html.icons-ready once the Material Symbols font is confirmed
  // loaded. document.fonts.load() rejects if the font can't be fetched, so on
  // failure the class is never added and the icon spans stay hidden (see the
  // opacity gate in globals.css) rather than leaking raw ligature text.
  const iconFontReady = `(function(){try{document.fonts&&document.fonts.load('24px "Material Symbols Outlined"').then(function(){document.documentElement.classList.add('icons-ready')}).catch(function(){/* font unavailable: keep icons hidden */});}catch(e){/* no FontFaceSet support: surface icons to avoid permanent blank */document.documentElement.classList.add('icons-ready');}})();`;

  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${inter.variable} h-full antialiased`}
      // The icon-font-ready script (below) mutates documentElement.className
      // before hydration (adds 'icons-ready' once the Material Symbols font
      // loads), so the server-rendered className differs from the client DOM
      // by that appended class. suppressHydrationWarning tells React to keep
      // the DOM value — without it React would (a) warn and (b) reconcile the
      // class away, re-hiding the icons the script just enabled. This is the
      // documented pattern for inline-script DOM mutations (see Next.js
      // "preventing-flash-before-hydration" guide).
      suppressHydrationWarning
    >
      <head>
        {/* Material Symbols Outlined (icon font used throughout the mockups) */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap"
        />
        {/*
          ICON-1: toggle html.icons-ready once the Material Symbols font is
          confirmed loaded. Rendered via next/script (not a raw <script>) so
          Next.js 16 actually executes it client-side — raw <script> tags in
          Server Components are emitted but never run, leaving icons hidden.
          beforeInteractive injects into <head> and runs before hydration so
          the class is toggled at first paint (no raw ligature flash).
        */}
        <Script id="icon-font-ready" strategy="beforeInteractive">
          {iconFontReady}
        </Script>
      </head>
      <body className="min-h-full flex flex-col bg-surface text-on-surface font-body-md">
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}

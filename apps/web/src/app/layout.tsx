import type { Metadata, Viewport } from "next";
import { tools } from "@toolwright/tools";
import { CommandPalette } from "../components/command-palette";
import { ReportDialog } from "../components/report-dialog";
import { ServiceWorkerRegister } from "../components/service-worker";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { THEME_INIT_SCRIPT } from "../components/theme-toggle";
import { fontClasses } from "../lib/fonts";
import { SITE } from "../lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.homeTitle, template: `%s | ${SITE.name}` },
  description: SITE.metaDescription,
  applicationName: SITE.name,
  manifest: "/manifest.webmanifest",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // No themeColor here: the theme is the visitor's choice, so THEME_INIT_SCRIPT adds the tag and the toggle updates it.
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontClasses} suppressHydrationWarning>
      <head>
        <link rel="alternate" type="application/atom+xml" title={SITE.name} href="/feed.xml" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-dvh flex-col font-sans">
        <a href="#main" className="sr-only z-50 bg-foreground px-4 py-2 text-background focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="flex-1">
          {children}
        </main>
        <SiteFooter />
        <CommandPalette toolCount={tools.length} />
        <ReportDialog />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}

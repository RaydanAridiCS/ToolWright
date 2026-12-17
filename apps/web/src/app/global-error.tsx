"use client";

import { useEffect } from "react";
import { CrashMessage } from "../components/crash-message";
import { ReportDialog } from "../components/report-dialog";
import { applySavedTheme } from "../components/theme-toggle";
import { fontClasses } from "../lib/fonts";
import "./globals.css";

/** Shown when the layout itself fails, so it draws the whole document: nothing of the normal page is left. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => applySavedTheme(), []);
  return (
    <html lang="en" className={fontClasses} suppressHydrationWarning>
      <body className="flex min-h-dvh flex-col font-sans">
        <title>Something went wrong | Toolwright</title>
        <main id="main" className="flex-1">
          <CrashMessage error={error} reset={reset} />
        </main>
        <ReportDialog />
      </body>
    </html>
  );
}

"use client";

import { useEffect } from "react";
import { Button, ReportLink } from "@toolwright/ui";

/** What a visitor sees when a page stops working: try again, or tell us. Used by `error.tsx` and `global-error.tsx`. */
export function CrashMessage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-28 text-center">
      <h1 className="text-3xl font-bold tracking-tight">Something went wrong</h1>
      <p className="mt-3 text-muted-foreground">An unexpected error stopped this page. The site does not report errors by itself, so please tell us if it keeps happening.</p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-4">
        <Button variant="primary" size="lg" onClick={reset}>
          Try again
        </Button>
        <ReportLink error={error.message}>Report this problem</ReportLink>
      </div>
    </div>
  );
}

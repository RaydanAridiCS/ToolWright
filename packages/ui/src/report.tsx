"use client";

import type { MouseEvent, ReactNode } from "react";
import { cn } from "./cn";

/** Asks the site to open the problem report. Whoever shows it calls `preventDefault()` on the event. */
export const REPORT_EVENT = "tw:report-problem";

export interface ReportRequest {
  /** The message the visitor was shown. It is offered in the report, never added by itself: it may hold a file name. */
  error?: string | null;
}

/**
 * "Report it": opens the problem report over the page, so the visitor's work stays where it is. It is a link to the
 * contact page, which still works when the report cannot be shown.
 */
export function ReportLink({ error = null, className, children = "Report it" }: ReportRequest & { className?: string; children?: ReactNode }) {
  const open = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const request = new CustomEvent<ReportRequest>(REPORT_EVENT, { detail: { error }, cancelable: true });
    window.dispatchEvent(request);
    if (request.defaultPrevented) event.preventDefault();
  };
  return (
    <a href="/contact" onClick={open} aria-haspopup="dialog" className={cn("font-semibold underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground", className)}>
      {children}
    </a>
  );
}

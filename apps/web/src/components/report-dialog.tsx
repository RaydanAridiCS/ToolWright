"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button, buttonClasses, CopyButton, REPORT_EVENT, Textarea, type ReportRequest } from "@toolwright/ui";
import { buildReport, issueLink, mailLink, withErrorText } from "@toolwright/core/problem-report";
import { SITE } from "../lib/site";

/** The name of the open tool, from the page's own heading. Nothing inside the tool is read. */
const toolName = () => document.querySelector("h1[data-tool-name]")?.getAttribute("data-tool-name") ?? null;

/**
 * "Report a problem". Shows the whole report, lets the visitor change it, and hands it to their own mail app or GitHub
 * account. It sends nothing itself. Opened by `ReportLink` from anywhere on the page.
 */
export function ReportDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const [request, setRequest] = useState<{ error: string | null } | null>(null);
  const [text, setText] = useState("");
  const [addError, setAddError] = useState(false);

  useEffect(() => {
    const onRequest = (event: Event) => {
      event.preventDefault();
      setText(buildReport({ address: window.location.pathname, toolName: toolName(), userAgent: navigator.userAgent, width: window.innerWidth, height: window.innerHeight }));
      setAddError(false);
      setRequest({ error: (event as CustomEvent<ReportRequest>).detail?.error ?? null });
    };
    window.addEventListener(REPORT_EVENT, onRequest);
    return () => window.removeEventListener(REPORT_EVENT, onRequest);
  }, []);

  useEffect(() => {
    if (!request || dialog.current?.open) return;
    dialog.current?.showModal();
    // Start typing under the first question.
    const start = (field.current?.value.indexOf("\n") ?? -1) + 1;
    field.current?.focus();
    field.current?.setSelectionRange(start, start);
  }, [request]);

  if (!request) return null;

  const issue = issueLink(SITE.repo, text);
  const mail = SITE.contactEmail ? mailLink(SITE.contactEmail, text) : null;

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={() => setRequest(null)}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto border border-foreground bg-card p-5 text-card-foreground shadow-xl backdrop:bg-foreground/40 sm:p-6"
    >
      <h2 id={titleId} className="font-display text-3xl font-extrabold tracking-tight">
        Report a problem
      </h2>
      <p className="mt-2 text-sm">
        This page sends nothing. Read the text, change what you like, then send it yourself from your own {mail ? "mail app or GitHub account" : "GitHub account"}. Reports on GitHub are public.
      </p>
      <p className="mt-2 text-sm text-muted-foreground">Please leave out private files and real data. A made-up example is enough.</p>
      <Textarea ref={field} aria-label="Your report" rows={13} value={text} onChange={(e) => setText(e.target.value)} className="mt-4 text-[13px]" />
      {request.error ? (
        <label className="mt-3 flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            checked={addError}
            onChange={(e) => {
              setAddError(e.target.checked);
              setText((current) => withErrorText(current, e.target.checked ? request.error : null));
            }}
            className="mt-0.5 size-4 shrink-0 accent-primary"
          />
          Add the error text. It may contain a file name.
        </label>
      ) : null}
      {issue.cut || mail?.cut ? (
        <p role="status" className="mt-3 text-sm text-warning">
          The text is too long for a link, so part of it will be missing there. Copy it here and paste it in.
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {mail ? (
          <a href={mail.url} className={buttonClasses("primary", "md")}>
            Send an email
          </a>
        ) : null}
        <a href={issue.url} target="_blank" rel="noopener noreferrer" className={buttonClasses(mail ? "outline" : "primary", "md")}>
          Open a GitHub issue
        </a>
        <CopyButton text={text} label="Copy the text" size="md" />
        <Button variant="ghost" className="ml-auto" onClick={() => dialog.current?.close()}>
          Close
        </Button>
      </div>
    </dialog>
  );
}

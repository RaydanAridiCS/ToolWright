"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CLOCK_SLACK, MAX_EMAIL_HEADER_CHARS, formatDelay, headerPart, readEmailHeaders, type EmailReport, type RouteStep } from "@toolwright/core/email-headers";
import { Alert, CopyButton, Panel, ResultSlab, ScrollArea, cn, useDebounced } from "@toolwright/ui";
import { TextSource } from "../../shared/text-source";
import { useTextHandoff } from "../../shared/use-text-handoff";

const SAMPLE = `Received: from mx2.inbox.example (mx2.inbox.example [10.0.0.4])
        by store.inbox.example with LMTP id 71; Tue, 1 Dec 2026 10:00:09 +0000
Received: from out7.mailer.example.net (out7.mailer.example.net [203.0.113.7])
        by mx2.inbox.example with ESMTPS id 70; Tue, 1 Dec 2026 10:00:07 +0000
Authentication-Results: mx2.inbox.example;
        spf=pass smtp.mailfrom=bounce-77@mailer.example.net;
        dkim=pass header.d=shop.example;
        dmarc=pass header.from=shop.example
Return-Path: <bounce-77@mailer.example.net>
Received: from app-3.shop.example ([198.51.100.20])
        by out7.mailer.example.net with ESMTP id 69; Tue, 1 Dec 2026 12:30:00 +0000
From: =?UTF-8?Q?Caf=C3=A9_Example?= <news@shop.example>
Reply-To: help@shop.example
To: ann@inbox.example
Subject: =?UTF-8?Q?Your_order_=E2=80=93_thank_you?=
Date: Tue, 1 Dec 2026 10:00:00 +0000
Message-ID: <1@shop.example>`;

/** Reads only the start of a saved mail and keeps the headers, so the body never reaches the page. */
async function readMail(file: File): Promise<{ text: string } | { problem: string }> {
  const start = file.slice(0, MAX_EMAIL_HEADER_CHARS);
  const magic = new Uint8Array(await start.slice(0, 4).arrayBuffer());
  if (magic[0] === 0xd0 && magic[1] === 0xcf) return { problem: "This is an Outlook .msg file, which this page cannot read. Copy the headers out of Outlook instead, as described below." };
  const text = headerPart(await start.text());
  return readEmailHeaders(text) ? { text } : { problem: "No email headers were found at the start of this file." };
}

const utc = (time: number) => `${new Date(time).toISOString().slice(0, 19).replace("T", " ")} UTC`;
const short = (text: string, max = 300) => (text.length > max ? `${text.slice(0, max)}…` : text);

function Step({ step, number }: { step: RouteStep; number: number }) {
  const close = step.delay !== undefined && step.delay < 0 && step.delay >= -CLOCK_SLACK;
  return (
    <li className={cn("flex gap-4 border-b border-border bg-card px-4 py-3", step.problem && "border-l-4 border-l-marker pl-3")}>
      <span aria-hidden className="font-mono text-sm leading-6 text-muted-foreground">
        {String(number).padStart(2, "0")}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="break-all font-semibold">{step.by ?? "A server without a name"}</p>
        {step.from || step.ip ? (
          <p className="break-all text-sm text-muted-foreground">
            received it from {step.reverse ?? step.from ?? "a server"}
            {step.ip && step.ip !== (step.reverse ?? step.from) ? ` (${step.ip})` : ""}
            {step.reverse && step.from && step.from.toLowerCase() !== step.reverse ? `, which called itself ${step.from}` : ""}
          </p>
        ) : null}
        <p className="break-words font-mono text-[13px]">
          {step.time === undefined ? (step.date ? `No usable time: ${step.date}` : "No time") : utc(step.time)}
          {step.delay !== undefined && step.delay >= 0 ? ` · ${formatDelay(step.delay)} after the step before` : ""}
          {close ? ` · clocks differ by ${formatDelay(step.delay!)}` : ""}
        </p>
        {step.problem ? <p className="text-sm font-semibold">{step.problem}</p> : null}
      </div>
    </li>
  );
}

function Route({ report }: { report: EmailReport }) {
  const { steps, ownServer } = report;
  const claimed = steps.filter((s) => !s.reliable).length;
  if (!steps.length) return <p className="text-sm text-muted-foreground">There is no Received line in these headers, so the route is not known. A mail you sent yourself or a forwarded copy often has none.</p>;
  return (
    <>
      {claimed ? (
        <>
          <p className="max-w-[68ch] text-sm text-muted-foreground">Written by other servers. A sender can make these lines up, so read them as a claim.</p>
          <ol aria-label="Steps that can be forged" className="border-x border-t border-border">
            {steps.slice(0, claimed).map((s, i) => (
              <Step key={i} step={s} number={i + 1} />
            ))}
          </ol>
        </>
      ) : null}
      <p className="max-w-[68ch] text-sm text-muted-foreground">
        Written by <span className="break-all font-semibold text-foreground">{ownServer ?? "the last server"}</span>. Every server adds its line at the top, so a sender cannot write above it. This page takes the server at the top as your mail provider. If it is, these are the reliable lines.
      </p>
      <ol aria-label="Steps of the receiving side" className="border-x border-t border-border">
        {steps.slice(claimed).map((s, i) => (
          <Step key={i} step={s} number={claimed + i + 1} />
        ))}
      </ol>
    </>
  );
}

function Rows({ label, rows }: { label: string; rows: { key: string; name: string; value: string; note: string; strong?: boolean }[] }) {
  return (
    <ul aria-label={label} className="border-t border-border">
      {rows.map((r) => (
        <li key={r.key} className="grid gap-x-6 gap-y-1 border-b border-border py-3 sm:grid-cols-[9rem_1fr]">
          <p className="label-plate pt-1">{r.name}</p>
          <div className="min-w-0">
            {r.value ? <p className={cn("break-all font-semibold", r.strong && "border-l-4 border-l-marker pl-3")}>{r.value}</p> : null}
            <p className="break-words text-sm text-muted-foreground">{r.note}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Source({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="font-medium text-primary underline" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

const WHERE: [string, string][] = [
  ["Gmail", "In a browser, open the mail. Next to Reply, select More, then Show original, then Copy to clipboard."],
  ["Outlook", "In the new Outlook and on the web: More actions, View, View message details. In classic Outlook, double-click the mail, then File, Properties, and copy the box Internet headers."],
  ["Apple Mail", "Open the mail, then View, Message, All Headers."],
];

export default function Tool() {
  const [text, setText] = useState("");
  const carried = useTextHandoff("email-header-analyzer");
  useEffect(() => {
    if (carried) setText(carried.text);
  }, [carried]);
  const input = useDebounced(text, 200);
  const report = useMemo(() => (input.trim() ? readEmailHeaders(input) : null), [input]);
  const handover = report?.handover === undefined ? undefined : report.steps[report.handover];
  const from = report?.from.map((a) => (a.name ? `${a.name} <${a.address || "no address"}>` : a.address)).join(", ");

  return (
    <div className="flex flex-col gap-6">
      <TextSource label="Email headers" value={text} onChange={setText} sample={SAMPLE} accept=".eml,.txt,message/rfc822,text/plain" readFile={readMail} maxFileMB={1000} mono placeholder="Paste the headers of an email, or open a saved .eml file. Only its headers are read." />

      {input.trim() && !report ? <Alert tone="warning">No email headers were found in this text. They are lines such as Received: and From:, and most mail programs hide them.</Alert> : null}

      {report ? (
        <>
          {report.repairs.length ? (
            <Alert tone="info" title="How the text was read">
              {report.repairs.join(" ")}
            </Alert>
          ) : null}

          {handover ? (
            <ResultSlab
              label="Came in from"
              size="md"
              valueTestId="handover"
              value={<span className="break-all">{handover.reverse ?? handover.ip ?? handover.from}</span>}
              note={
                <span className="break-words">
                  {handover.ip ? `Address ${handover.ip}, ` : ""}noted by {handover.by ?? "the receiving server"} itself. {handover.reverse || !handover.from || handover.from === handover.ip ? "" : `It called itself ${handover.from}. `}A mail service sends for many customers, so this is not always the person who wrote the mail.
                </span>
              }
            />
          ) : null}

          <Panel title="The mail">
            <dl aria-label="The mail" className="border-t border-border">
              {(
                [
                  ["Subject", report.subject],
                  ["From", from],
                  ["To", report.to],
                  ["Date", report.date],
                ] as const
              ).map(([name, value]) => (
                <div key={name} className="grid gap-x-6 border-b border-border py-2 sm:grid-cols-[9rem_1fr]">
                  <dt className="label-plate pt-1">{name}</dt>
                  <dd className="min-w-0 break-words">{value ? <bdi>{short(value, 500)}</bdi> : <span className="text-muted-foreground">Not in these headers</span>}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-muted-foreground">These four lines are written by the sender, who can put anything there.</p>
          </Panel>

          <Panel title="SPF, DKIM and DMARC">
            {report.checkedBy ? (
              <p className="max-w-[68ch] text-sm text-muted-foreground">
                As recorded by <span className="break-all font-semibold text-foreground">{report.checkedBy}</span>. This page does not look anything up and does not verify the signature itself.
              </p>
            ) : null}
            {report.checksClaimed ? <Alert tone="warning">These results do not stand among the reliable lines, so the sender may have written them.</Alert> : null}
            <Rows label="Recorded results" rows={report.checks.map((c, i) => ({ key: String(i), name: c.method, value: c.domain ? `${c.result}, ${c.domain}` : c.result, note: c.meaning, strong: /fail/.test(c.result) }))} />
            {report.otherResults.length ? <p className="break-words text-sm text-muted-foreground">Results in the name of {report.otherResults.map((s) => short(s, 80)).join(", ")} were left out, because only those of the receiving server count.</p> : null}
            <p className="max-w-[68ch] text-sm text-muted-foreground">A pass shows which domain answers for the mail. It does not say that the sender is honest.</p>
          </Panel>

          <Panel title="Compared with the From address">
            <Rows label="Addresses" rows={report.addresses.map((a) => ({ key: a.id, name: a.label, value: a.value ? short(a.value) : "None", note: a.note }))} />
          </Panel>

          <Panel title="Route, oldest step first">
            <Route report={report} />
          </Panel>

          <Panel title={`All headers (${report.headers.length.toLocaleString("en-US")})`} actions={<CopyButton text={report.headers.map((h) => `${h.name}: ${h.decoded}`).join("\n")} label="Copy unfolded" size="sm" variant="ghost" />}>
            <ScrollArea label="All headers in order" className="max-h-96 border border-border bg-card">
              <dl className="font-mono text-[13px]">
                {report.headers.slice(0, 300).map((h, i) => (
                  <div key={i} className="border-b border-border px-4 py-2 last:border-b-0">
                    <dt className="break-all font-bold">{h.name}</dt>
                    <dd className="break-all text-muted-foreground">
                      <bdi>{short(h.decoded, 2000)}</bdi>
                    </dd>
                  </div>
                ))}
              </dl>
            </ScrollArea>
            {report.headers.length > 300 ? <p className="text-sm text-muted-foreground">The first 300 are shown. Copy unfolded gives you all of them.</p> : null}
          </Panel>
        </>
      ) : null}

      <Panel title="Where to find the headers">
        <Rows label="Mail programs" rows={WHERE.map(([name, how]) => ({ key: name, name, value: "", note: how }))} />
        <p className="max-w-[68ch] text-sm text-muted-foreground">
          From the help pages of <Source href="https://support.google.com/mail/answer/29436">Google</Source> (Gmail and Apple Mail) and{" "}
          <Source href="https://support.microsoft.com/en-us/outlook/view-internet-message-headers-in-outlook">Microsoft</Source> (Outlook), read on 17 December 2026.
        </p>
      </Panel>
    </div>
  );
}

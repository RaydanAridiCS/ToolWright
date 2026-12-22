"use client";

import { X } from "lucide-react";
import { Button, CopyButton, Panel, ScrollArea, formatFileSize } from "@toolwright/ui";
import type { HarBody, HarDetails, HarPair } from "@toolwright/core/har";
import { formatInt } from "../../shared/format";
import { wholeText } from "../../shared/row-details";

const PHASES: Record<string, string> = { blocked: "waiting for a connection", dns: "looking up the host", connect: "connecting", ssl: "encryption, part of connecting", send: "sending", wait: "waiting for the answer", receive: "receiving" };

/** Text of the file, shown as text and never as a page or a picture. */
function PlainText({ label, children }: { label: string; children: string }) {
  return (
    <ScrollArea label={label} className="max-h-80">
      <pre dir="auto" className="font-mono text-xs break-all whitespace-pre-wrap">
        {children}
      </pre>
    </ScrollArea>
  );
}
const NOTHING = <span className="text-muted-foreground">None in the file.</span>;
const lines = (pairs: readonly HarPair[], sign: string) => pairs.map(({ name, value }) => `${name}${sign}${wholeText(value)}`).join("\n");

function Body({ label, body }: { label: string; body: HarBody }) {
  if (body.missing === "binary") return <span className="text-muted-foreground">Not text ({body.mime || "unknown type"}), so it is not shown.</span>;
  if (body.text === null) return NOTHING;
  return (
    <>
      <PlainText label={label}>{wholeText(body.text)}</PlainText>
      {body.length > body.text.length ? (
        <p className="mt-2 text-xs text-muted-foreground">
          The first {formatInt(body.text.length)} of {formatInt(body.length)} characters.
        </p>
      ) : null}
    </>
  );
}

/** One request in full, with its cURL command. */
export function RequestDetails({ details, time, onClose }: { details: HarDetails; time: string; onClose: () => void }) {
  const { row } = details;
  const fields = [
    { name: "Address", value: <span className="font-mono text-xs break-all">{row.url}</span> },
    { name: "Request", value: [row.method, details.version, details.started].filter(Boolean).join(", ") },
    { name: "Answer", value: [row.status ? `${row.status}${details.statusText ? ` ${details.statusText}` : ""}` : "None", row.size === null ? "" : formatFileSize(row.size)].filter(Boolean).join(", ") },
    {
      name: "Time",
      value: (
        <>
          {time}
          {details.timings.length ? (
            <ul className="mt-1 text-muted-foreground">
              {details.timings.map(({ name, ms }) => (
                <li key={name}>
                  {ms.toFixed(ms < 10 ? 1 : 0)} ms {PHASES[name] ?? name}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ),
    },
    ...(details.query.length ? [{ name: "Query", value: <PlainText label="Query">{lines(details.query, " = ")}</PlainText> }] : []),
    { name: "Request headers", value: details.requestHeaders.length ? <PlainText label="Request headers">{lines(details.requestHeaders, ": ")}</PlainText> : NOTHING },
    { name: "Sent body", value: <Body label="Sent body" body={details.sent} /> },
    { name: "Response headers", value: details.responseHeaders.length ? <PlainText label="Response headers">{lines(details.responseHeaders, ": ")}</PlainText> : NOTHING },
    { name: "Received body", value: <Body label="Received body" body={details.received} /> },
  ];
  return (
    <Panel
      title={`Request ${formatInt(row.index + 1)}`}
      actions={
        <div className="flex gap-2">
          <CopyButton text={details.curl} label="Copy as cURL" />
          <Button size="sm" variant="ghost" onClick={onClose}>
            <X /> Close
          </Button>
        </div>
      }
    >
      <dl data-testid="request-details" className="border-x border-t border-border bg-card text-sm">
        {fields.map(({ name, value }) => (
          <div key={name} className="flex flex-wrap gap-x-6 gap-y-1 border-b border-border px-4 py-2">
            <dt className="w-36 shrink-0 font-semibold">{name}</dt>
            <dd className="min-w-0 flex-1 basis-48 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">The cURL command holds the cookies and tokens of this request. To share it, clean the file, open the cleaned one here, and copy the command from there.</p>
    </Panel>
  );
}

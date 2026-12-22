"use client";

import type { ReactNode } from "react";
import { Alert, CopyButton, Panel } from "@toolwright/ui";
import { daysLeft, validityOf, type CertItem, type Certificate, type NamePart } from "@toolwright/core/certificate";
import { formatInt, pluralize } from "../../shared/format";

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const date = (iso: string) => `${DATE.format(new Date(iso))} UTC`;

/** The validity in a few words and in one sentence. */
export function describeValidity(item: Certificate, now: number): { short: string; text: string; bad: boolean } {
  const days = daysLeft(item, now);
  switch (validityOf(item, now)) {
    case "early":
      return { short: "not valid yet", text: `Not valid yet. It starts on ${date(item.notBefore)}.`, bad: true };
    case "expired": {
      const ago = `${days >= -1 ? "less than a day" : pluralize(-days - 1, "day")} ago`;
      return { short: `expired ${ago}`, text: `Expired ${ago}, on ${date(item.notAfter)}.`, bad: true };
    }
    case "valid": {
      const left = `${days === 0 ? "Less than one day" : pluralize(days, "day")} left`;
      return { short: left.toLowerCase(), text: `${left}, until ${date(item.notAfter)}.`, bad: false };
    }
  }
}

function Lines({ children }: { children: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {children.map((text, i) => (
        <li key={i} dir="auto" className="break-words">
          {text}
        </li>
      ))}
    </ul>
  );
}
const named = (name: readonly NamePart[]) => (name.length ? <Lines>{name.map(({ label, value }) => `${label}: ${value}`)}</Lines> : "Empty");

export function CertificateDetails({ item, title, fingerprint, signed, remarks, now }: { item: CertItem; title: string; fingerprint: string; signed?: boolean | null; remarks: string[]; now: number }) {
  const rows: { name: string; value: ReactNode }[] = [{ name: "Issued to", value: named(item.subject) }];
  if (item.kind === "certificate") {
    rows.push({ name: "Issued by", value: named(item.issuer) }, { name: "Valid from", value: date(item.notBefore) }, { name: "Valid until", value: `${date(item.notAfter)} (${describeValidity(item, now).short})` });
  }
  rows.push(
    { name: item.kind === "certificate" ? "Valid for" : "Asked for", value: item.names.length ? <Lines>{item.names.map(({ kind, value }) => (kind === "Domain" ? value : `${kind}: ${value}`))}</Lines> : "No alternative names" },
    { name: "Public key", value: [item.key.type, item.key.bits ? `${formatInt(item.key.bits)} bits` : "", item.key.detail].filter(Boolean).join(", ") },
    { name: "Signature", value: `${item.signature.name}${signed === undefined ? "" : signed === null ? ". This browser cannot check it." : signed ? ". It was made with the key of this request." : ". It was not made with the key of this request."}` },
  );
  if (item.usage) rows.push({ name: "Key may be used for", value: item.usage.join(", ") || "Nothing" });
  if (item.purposes) rows.push({ name: "Purpose", value: item.purposes.join(", ") });
  if (item.authority) rows.push({ name: "May sign others", value: item.authority.ca ? `Yes${item.authority.pathLength === null ? "" : item.authority.pathLength === 0 ? ", but those may not sign others" : `, with up to ${pluralize(item.authority.pathLength, "intermediate certificate")} below it`}` : "No" });
  if (item.kind === "certificate") {
    rows.push({ name: "Serial number", value: <span className="font-mono text-xs break-all">{item.serial}</span> });
    if (item.issuerUrls.length) rows.push({ name: "Issuer certificate at", value: <Lines>{item.issuerUrls}</Lines> });
    if (item.revocationUrls.length) rows.push({ name: "Revocation at", value: <Lines>{item.revocationUrls}</Lines> });
  }
  rows.push({
    name: "SHA-256 fingerprint",
    value: (
      <span className="flex flex-wrap items-start gap-2">
        <span className="min-w-0 flex-1 basis-56 font-mono text-xs leading-5 break-all">{fingerprint}</span>
        <CopyButton text={fingerprint} label="Copy" />
      </span>
    ),
  });
  if (item.extensions.length) rows.push({ name: "Extensions", value: <Lines>{item.extensions.map(({ name, critical }) => `${name}${critical ? ", critical" : ""}`)}</Lines> });

  return (
    <Panel title={<span className="break-words">{title}</span>}>
      {remarks.length ? (
        <Alert tone="warning">
          <Lines>{remarks}</Lines>
        </Alert>
      ) : null}
      <dl data-testid="certificate" className="border-x border-t border-border bg-card text-sm">
        {rows.map(({ name, value }) => (
          <div key={name} className="flex flex-wrap gap-x-6 gap-y-1 border-b border-border px-4 py-2">
            <dt className="w-40 shrink-0 font-semibold">{name}</dt>
            <dd className="min-w-0 flex-1 basis-48 break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

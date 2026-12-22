"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, Sparkles } from "lucide-react";
import { Alert, Button, CopyButton, FileDropzone, LiveRegion, Panel, Textarea, useDebounced } from "@toolwright/ui";
import {
  CERT_LIMITS,
  buildChains,
  fingerprint,
  holdsPrivateKey,
  isSameKey,
  isSignedBy,
  issuerName,
  readCertificates,
  remarks,
  shortName,
  toPem,
  withoutPrivateKeys,
  type CertItem,
  type Certificate,
  type Chain,
  type ReadCertificates,
  type SigningRequest,
} from "@toolwright/core/certificate";
import { errorMessage, pluralize } from "../../shared/format";
import { CertificateDetails, describeValidity } from "./CertificateDetails";
import { SAMPLE } from "./sample";

interface Checked {
  read: ReadCertificates;
  chains: Chain[];
  certificates: Certificate[];
  requests: SigningRequest[];
  fingerprints: Map<CertItem, string>;
  /** Whether a request was signed with its own key. Null when this browser cannot check it. */
  requestSigned: Map<SigningRequest, boolean | null>;
  now: number;
}

async function check(text: string): Promise<Checked> {
  const read = readCertificates(text);
  const certificates = read.items.filter((item) => item.kind === "certificate");
  const requests = read.items.filter((item) => item.kind === "request");
  const [chains, prints, signed] = await Promise.all([buildChains(certificates), Promise.all(read.items.map(({ der }) => fingerprint(der))), Promise.all(requests.map((item) => isSignedBy(item, item.key)))]);
  return { read, chains, certificates, requests, fingerprints: new Map(read.items.map((item, i) => [item, prints[i] as string])), requestSigned: new Map(requests.map((item, i) => [item, signed[i] as boolean | null])), now: Date.now() };
}

/** What stands between a certificate and the one after it. */
function describeLink(item: Certificate, next: Chain["links"][number]["next"], after: Certificate | undefined): { text: string; wrong: boolean } {
  switch (next) {
    case "signed":
      return { text: `Signed by ${after ? shortName(after) : issuerName(item)}. The signature fits.`, wrong: false };
    case "unchecked":
      return { text: `Names ${issuerName(item)} as its issuer. This browser cannot check the kind of signature.`, wrong: false };
    case "wrong":
      return { text: `Names ${issuerName(item)} as its issuer, but the signature was made with another key. This is not the right issuer certificate.`, wrong: true };
    case "self":
      return { text: "Signed by itself, as root certificates are.", wrong: false };
    case "missing":
      return { text: `Its issuer, ${issuerName(item)}, is not in the list. That is normal for a root certificate, which devices already have. An intermediate certificate has to come from the server.`, wrong: false };
  }
}

export default function Tool() {
  // React state only: nothing goes into the address.
  const [text, setText] = useState("");
  const [sawKey, setSawKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Checked | null>(null);
  const settled = useDebounced(text, 200);

  /** A private key never stays on the screen. */
  const take = (next: string) => {
    setError(null);
    const found = holdsPrivateKey(next);
    if (found) setSawKey(true);
    setText(found ? withoutPrivateKeys(next) : next);
  };
  async function open(files: File[]) {
    let added = "";
    let key = false;
    const problems: string[] = [];
    for (const file of files) {
      if (file.size > CERT_LIMITS.fileBytes) {
        problems.push(`${file.name} is larger than 1 MB. Certificates are much smaller.`);
        continue;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const written = new TextDecoder().decode(bytes);
      if (written.includes("-----BEGIN ")) {
        key ||= holdsPrivateKey(written);
        added += `${withoutPrivateKeys(written)}\n`;
        continue;
      }
      const { items, privateKeys, unread } = readCertificates(bytes);
      key ||= privateKeys > 0;
      added += toPem(items);
      if (unread[0]) problems.push(`${file.name}: ${unread[0].reason}`);
    }
    if (added.trim()) setText((old) => [old.trim(), added.trim()].filter(Boolean).join("\n"));
    if (key) setSawKey(true);
    setError(problems.join(" ") || null);
  }

  useEffect(() => {
    let live = true;
    if (!settled.trim()) return;
    check(settled).then(
      (next) => {
        if (!live) return;
        setResult(next);
        // A key without the lines around it is found only by reading it.
        if (next.read.privateKeys) {
          setSawKey(true);
          if (!next.read.items.length) setText("");
        }
      },
      (err: unknown) => {
        if (!live) return;
        setResult(null);
        setError(errorMessage(err, "This text could not be read."));
      },
    );
    return () => {
      live = false;
    };
  }, [settled]);

  const shown = text.trim() ? result : null;
  // Next to the certificate that a request belongs to, it says nothing that the others of the chain have other keys.
  const pairs = useMemo(
    () =>
      (shown?.requests ?? []).flatMap((request) => {
        const all = (shown?.certificates ?? []).map((certificate) => ({ request, certificate, same: isSameKey(request, certificate) }));
        return all.some(({ same }) => same) ? all.filter(({ same }) => same) : all;
      }),
    [shown],
  );
  const several = (shown?.certificates.length ?? 0) > 1;
  const unordered = shown?.chains.length === 1 && !shown.chains[0]?.inOrder;
  const ordered = shown?.chains[0]?.links.map(({ index }) => shown.certificates[index] as Certificate) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <Panel
        title="Certificates or signing requests"
        actions={
          text || sawKey ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                take("");
                setSawKey(false);
              }}
            >
              Clear
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => take(SAMPLE)}>
              <Sparkles /> Sample
            </Button>
          )
        }
      >
        <Textarea aria-label="Certificates as text" rows={text ? 6 : 3} value={text} onChange={(e) => take(e.target.value)} placeholder="-----BEGIN CERTIFICATE-----" className="break-all" />
        <FileDropzone multiple accept=".pem,.crt,.cer,.der,.csr,.req,.txt,application/x-x509-ca-cert,application/pkix-cert,application/pkcs10" maxSizeMB={1} label="Or drop certificate files, or click to browse" className="min-h-20 py-4" onFiles={(files) => void open(files)} onReject={setError} />
        {sawKey ? (
          <Alert tone="warning" title="There was a private key in it">
            It was not read, and it is no longer on the screen. Whoever has the private key can pose as the server. Do not share it, and replace the key if it was sent to someone.
          </Alert>
        ) : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
        {shown?.read.unread.length ? (
          <Alert tone="error" title={`${pluralize(shown.read.unread.length, "part")} could not be read`}>
            <ul className="flex flex-col gap-0.5">
              {shown.read.unread.slice(0, 10).map(({ block, reason }) => (
                <li key={block}>{shown.read.unread.length + shown.read.items.length + shown.read.privateKeys > 1 ? `Part ${block}: ${reason}` : reason}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
      </Panel>

      <LiveRegion className="sr-only">{shown ? `${pluralize(shown.certificates.length, "certificate")} and ${pluralize(shown.requests.length, "signing request")} read.` : ""}</LiveRegion>

      {shown?.certificates.length ? (
        <Panel title={several ? "The chain" : "In short"}>
          <div data-testid="chains" className="flex flex-col gap-5">
            {shown.chains.map((chain, c) => (
              <ol key={c} aria-label={shown.chains.length > 1 ? `Chain ${c + 1}` : "Chain"} className="border-t border-border">
                {chain.links.map(({ index, next }, i) => {
                  const item = shown.certificates[index] as Certificate;
                  const after = chain.links[i + 1];
                  const link = describeLink(item, next, after ? shown.certificates[after.index] : undefined);
                  const { text: validity, bad } = describeValidity(item, shown.now);
                  return (
                    <li key={index} className="flex gap-4 border-b border-border py-3 text-sm">
                      <span className="w-6 shrink-0 font-mono text-xs leading-5 text-muted-foreground">{i + 1}</span>
                      <div className="flex min-w-0 flex-col gap-1">
                        <strong dir="auto" className="break-words">
                          {shortName(item)}
                        </strong>
                        <span className={bad ? "font-semibold text-destructive" : undefined}>{validity}</span>
                        <span className={link.wrong ? "font-semibold text-destructive" : "text-muted-foreground"}>{link.text}</span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ))}
          </div>
          {several && shown.chains.length > 1 ? <p className="text-sm">These certificates do not form one chain.</p> : null}
          {unordered ? (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="flex items-center gap-2">
                <ArrowUpDown aria-hidden className="size-4" /> They came in another order. Servers send them in the order above.
              </span>
              <CopyButton text={toPem(ordered)} label="Copy in this order" />
            </div>
          ) : null}
          <p className="text-sm text-muted-foreground">This page does not ask whether a certificate was revoked, and it does not know which roots a device trusts.</p>
        </Panel>
      ) : null}

      {pairs.length ? (
        <Panel title="Request and certificate">
          <ul data-testid="same-key" className="border-t border-border text-sm">
            {pairs.map(({ request, certificate, same }, i) => (
              <li key={i} className="border-b border-border py-2">
                The request for {shortName(request)} and the certificate for {shortName(certificate)} have <strong>{same ? "the same public key" : "different public keys"}</strong>.
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {shown?.read.items.map((item, i) => (
        <CertificateDetails key={i} item={item} title={`${item.kind === "certificate" ? "Certificate" : "Signing request"}: ${shortName(item)}`} fingerprint={shown.fingerprints.get(item) ?? ""} signed={item.kind === "request" ? (shown.requestSigned.get(item) ?? null) : undefined} remarks={remarks(item)} now={shown.now} />
      ))}
    </div>
  );
}

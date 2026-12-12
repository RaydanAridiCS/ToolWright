"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Badge,
  Button,
  CopyButton,
  FileDropzone,
  FileListItem,
  Panel,
  Stat,
  StatGrid,
} from "@toolwright/ui";
import { QR_SCAN_LIMITS, type ParsedQrPayload } from "@toolwright/core/qr-code-scanner";
import { scanQrImageFile, type DecodedQrCode } from "../../shared/qr-decode";
import { errorMessage, formatInt, pluralize } from "../../shared/format";
import { ImageHandoffBanner, useImageHandoff } from "../../shared/image-handoff-ui";

interface ScanState {
  fileName: string;
  fileSize: number;
  previewUrl: string | null;
  width: number;
  height: number;
  codes: DecodedQrCode[];
}

function PayloadDetails({ parsed }: { parsed: ParsedQrPayload }) {
  if (parsed.kind === "url") {
    return (
      <div className="flex flex-col gap-3">
        <div className="border border-border bg-background p-3 font-mono text-xs break-all leading-relaxed">
          <span className="text-muted-foreground">{parsed.prefix}</span>
          <mark className="bg-marker px-1 py-0.5 font-semibold text-marker-foreground">{parsed.domain}</mark>
          <span>{parsed.suffix}</span>
        </div>
        <dl className="grid gap-2 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Domain</dt>
            <dd className="font-mono font-medium text-foreground">{parsed.host}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Protocol</dt>
            <dd className="font-mono text-foreground">{parsed.protocol.replace(/:$/, "")}</dd>
          </div>
          {parsed.pathname && parsed.pathname !== "/" ? (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Path</dt>
              <dd className="font-mono break-all text-foreground">{parsed.pathname}</dd>
            </div>
          ) : null}
          {parsed.search ? (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Query</dt>
              <dd className="font-mono break-all text-foreground">{parsed.search}</dd>
            </div>
          ) : null}
        </dl>
        <p className="text-xs text-muted-foreground">
          Check the highlighted domain carefully before visiting. This tool shows where the code leads; it does not judge whether the destination is safe.{" "}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/tools/url-parser" className="font-medium text-foreground underline underline-offset-2">
            Check this address in URL Parser
          </a>
          {" or "}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/tools/url-cleaner" className="font-medium text-foreground underline underline-offset-2">
            strip tracking parameters
          </a>
          .
        </p>
      </div>
    );
  }

  if (parsed.kind === "wifi") {
    return (
      <dl className="grid gap-2 border border-border bg-background p-3 text-xs sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Network name (SSID)</dt>
          <dd className="font-mono font-medium text-foreground">{parsed.ssid || "(empty)"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Security</dt>
          <dd className="font-mono text-foreground">{parsed.auth}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Password</dt>
          <dd className="font-mono break-all text-foreground">{parsed.password || "(none)"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Hidden network</dt>
          <dd className="font-mono text-foreground">{parsed.hidden ? "Yes" : "No"}</dd>
        </div>
      </dl>
    );
  }

  if (parsed.kind === "vcard") {
    return (
      <dl className="grid gap-2 border border-border bg-background p-3 text-xs sm:grid-cols-2">
        {parsed.fields.map((f, idx) => (
          <div key={`${f.label}-${idx}`}>
            <dt className="text-muted-foreground">{f.label}</dt>
            <dd className="font-mono break-words text-foreground">{f.value}</dd>
          </div>
        ))}
      </dl>
    );
  }

  if (parsed.kind === "email") {
    return (
      <dl className="grid gap-2 border border-border bg-background p-3 text-xs">
        <div>
          <dt className="text-muted-foreground">To</dt>
          <dd className="font-mono text-foreground">{parsed.to || "(empty)"}</dd>
        </div>
        {parsed.subject ? (
          <div>
            <dt className="text-muted-foreground">Subject</dt>
            <dd className="font-mono text-foreground">{parsed.subject}</dd>
          </div>
        ) : null}
        {parsed.body ? (
          <div>
            <dt className="text-muted-foreground">Body</dt>
            <dd className="font-mono whitespace-pre-wrap text-foreground">{parsed.body}</dd>
          </div>
        ) : null}
      </dl>
    );
  }

  if (parsed.kind === "sms") {
    return (
      <dl className="grid gap-2 border border-border bg-background p-3 text-xs">
        <div>
          <dt className="text-muted-foreground">Number</dt>
          <dd className="font-mono text-foreground">{parsed.to || "(empty)"}</dd>
        </div>
        {parsed.message ? (
          <div>
            <dt className="text-muted-foreground">Message</dt>
            <dd className="font-mono whitespace-pre-wrap text-foreground">{parsed.message}</dd>
          </div>
        ) : null}
      </dl>
    );
  }

  if (parsed.kind === "phone") {
    return (
      <div className="border border-border bg-background p-3 font-mono text-sm text-foreground">
        {parsed.number}
      </div>
    );
  }

  if (parsed.kind === "geo") {
    return (
      <dl className="grid gap-2 border border-border bg-background p-3 text-xs sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Latitude</dt>
          <dd className="font-mono text-foreground">{parsed.latitude}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Longitude</dt>
          <dd className="font-mono text-foreground">{parsed.longitude}</dd>
        </div>
        {parsed.query ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Label</dt>
            <dd className="font-mono text-foreground">{parsed.query}</dd>
          </div>
        ) : null}
      </dl>
    );
  }

  return (
    <pre className="max-h-60 overflow-auto border border-border bg-background p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
      {parsed.text}
    </pre>
  );
}

export default function Tool() {
  // Decoded QR payloads can hold Wi-Fi passwords or private links, so nothing is written to the URL.
  const [scan, setScan] = useState<ScanState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const runIdRef = useRef(0);

  const revokePreview = useCallback(() => {
    if (previewUrlRef.current && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  useEffect(() => revokePreview, [revokePreview]);

  const clear = useCallback(() => {
    runIdRef.current++;
    revokePreview();
    setScan(null);
    setError(null);
    setBusy(false);
  }, [revokePreview]);

  const scanFile = useCallback(
    async (file: File) => {
      const id = ++runIdRef.current;
      revokePreview();
      setError(null);
      setScan(null);
      setBusy(true);
      try {
        const outcome = await scanQrImageFile(file);
        if (runIdRef.current !== id) return;
        let previewUrl: string | null = null;
        if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
          previewUrl = URL.createObjectURL(file);
          previewUrlRef.current = previewUrl;
        }
        setScan({
          fileName: file.name || "pasted-image.png",
          fileSize: file.size,
          previewUrl,
          width: outcome.width,
          height: outcome.height,
          codes: outcome.codes,
        });
      } catch (err) {
        if (runIdRef.current !== id) return;
        setError(errorMessage(err, "Could not scan this image."));
      } finally {
        if (runIdRef.current === id) setBusy(false);
      }
    },
    [revokePreview],
  );

  const handoff = useImageHandoff(([incoming]) => {
    if (incoming) void scanFile(incoming);
  });

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            void scanFile(new File([blob], "pasted-image.png", { type: blob.type || "image/png" }));
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [scanFile]);

  return (
    <div className="flex flex-col gap-5">
      <ImageHandoffBanner state={handoff} onClear={clear} />
      {scan ? (
        <ul>
          <FileListItem
            name={scan.fileName}
            size={scan.fileSize}
            detail={`${formatInt(scan.width)} × ${formatInt(scan.height)} px`}
            onRemove={clear}
          />
        </ul>
      ) : (
        <FileDropzone
          accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/svg+xml,image/*"
          maxSizeMB={Math.round(QR_SCAN_LIMITS.maxImageBytes / (1024 * 1024))}
          label={busy ? "Scanning image…" : "Drop an image here, click to browse, or paste (Ctrl+V)"}
          hint="Reads QR codes from image files and screenshots only (no camera access). Processed in this tab and never uploaded."
          disabled={busy}
          onReject={setError}
          onFiles={([f]) => f && void scanFile(f)}
        />
      )}

      {error ? <Alert tone="error">{error}</Alert> : null}

      {busy ? <p className="text-sm text-muted-foreground">Scanning image for QR codes…</p> : null}

      {scan ? (
        <>
          <StatGrid>
            <Stat label="Codes found" value={formatInt(scan.codes.length)} />
            <Stat label="Dimensions" value={`${formatInt(scan.width)} × ${formatInt(scan.height)}`} />
          </StatGrid>

          {scan.codes.length === 0 ? (
            <Alert tone="warning" title="No QR code found in this image">
              Tried standard, inverted, contrast-enhanced and rotated scans. Try cropping closer to the QR code, using a sharper screenshot, or checking that the quiet white border around the code is visible.
            </Alert>
          ) : (
            <div className="flex flex-col gap-4">
              {scan.codes.map((code, idx) => (
                <Panel key={`${idx}-${code.raw.slice(0, 32)}`} title={`Code ${idx + 1} · ${code.parsed.label}`}>
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge>{code.parsed.label}</Badge>
                        <Badge>{code.format}</Badge>
                      </div>
                      <CopyButton text={code.raw} label="Copy value" />
                    </div>
                    <PayloadDetails parsed={code.parsed} />
                  </div>
                </Panel>
              ))}
            </div>
          )}

          {scan.previewUrl ? (
            <div className="flex flex-col gap-2 border border-border bg-card p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-muted-foreground">Scanned image</p>
                <Button type="button" variant="outline" size="sm" onClick={clear}>
                  Scan another image
                </Button>
              </div>
              <div className="flex justify-center border border-border bg-background p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={scan.previewUrl}
                  alt={`Uploaded image ${scan.fileName}`}
                  className="max-h-64 max-w-full object-contain"
                />
              </div>
            </div>
          ) : null}

          <p className="text-xs text-muted-foreground">
            Found {pluralize(scan.codes.length, "QR code")}. Links are never opened automatically, and decoded text is shown as plain text only.
          </p>
        </>
      ) : null}
    </div>
  );
}

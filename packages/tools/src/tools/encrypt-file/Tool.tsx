"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  CopyButton,
  DownloadButton,
  Field,
  FileDropzone,
  Input,
  SegmentedControl,
  Stat,
  StatGrid,
  Textarea,
  formatFileSize,
} from "@toolwright/ui";
import {
  DEFAULT_PBKDF2_ITERATIONS,
  ENCRYPT_LIMITS,
  assessPasswordStrength,
  decryptFrom,
  decryptText,
  decryptedFilename,
  encryptFrom,
  encryptText,
  inspectEncryptedHeader,
  type EncryptedHeader,
} from "@toolwright/core/encrypt-file";
import { BigFileQuestion, useBigFileGate } from "../../shared/big-file";
import { createBlobWriter } from "../../shared/blob-writer";
import { readRanges } from "../../shared/read-into";

type ActionMode = "encrypt" | "decrypt";
type PayloadKind = "file" | "text";

interface FileResult {
  blob: Blob;
  filename: string;
  inputBytes: number;
  outputBytes: number;
  url: string;
}

export default function Tool() {
  // Plain React state only: passwords, files and messages must never go into the URL or storage.
  const [action, setAction] = useState<ActionMode>("encrypt");
  const [payloadKind, setPayloadKind] = useState<PayloadKind>("file");
  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);

  const [file, setFile] = useState<File | null>(null);
  const [headerInfo, setHeaderInfo] = useState<EncryptedHeader | null>(null);
  const [textInput, setTextInput] = useState<string>("");

  const [busy, setBusy] = useState<boolean>(false);
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [fileResult, setFileResult] = useState<FileResult | null>(null);
  const [textOutput, setTextOutput] = useState<string>("");

  const resultUrlRef = useRef<string | null>(null);
  const runRef = useRef<AbortController | null>(null);
  const gate = useBigFileGate("encrypt");

  /** Also stops a run, because its result would belong to an earlier choice. */
  const clearResult = () => {
    runRef.current?.abort();
    runRef.current = null;
    gate.dismiss();
    setBusy(false);
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setFileResult(null);
    setTextOutput("");
    setError(null);
    setProgress(0);
  };

  useEffect(() => {
    return () => {
      runRef.current?.abort();
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  const strength = useMemo(() => assessPasswordStrength(password), [password]);

  // An encrypted file is slightly larger than its original, so what this page encrypted can also be opened again.
  const maxBytes = action === "encrypt" ? ENCRYPT_LIMITS.maxFileBytes : ENCRYPT_LIMITS.maxEncryptedBytes;
  const maxSize = action === "encrypt" ? "1 GB" : "1,050 MB";

  const handleSelectFile = (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    clearResult();
    setHeaderInfo(null);
    setFile(null);
    if (picked.size > maxBytes) {
      setError(`This file is ${formatFileSize(picked.size)}. Files up to ${maxSize} can be ${action === "encrypt" ? "encrypted" : "decrypted"} here.`);
      return;
    }
    gate.admit([picked], () => void openFile(picked));
  };

  const openFile = async (picked: File) => {
    setFile(picked);
    if (action === "decrypt") {
      try {
        const headBytes = new Uint8Array(await picked.slice(0, 64).arrayBuffer());
        setHeaderInfo(inspectEncryptedHeader(headBytes));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not read encrypted file header.");
      }
    }
  };

  const handleRun = async () => {
    clearResult();
    if (!password) {
      setError(action === "encrypt" ? "Enter a password before encrypting." : "Enter the password to decrypt.");
      return;
    }
    if (action === "encrypt" && confirmPassword !== password) {
      setError("Passwords do not match. Re-enter the same password in both fields.");
      return;
    }

    if (payloadKind === "file") {
      if (!file) {
        setError(action === "encrypt" ? "Select a file to encrypt." : "Select an encrypted .twenc file to decrypt.");
        return;
      }
      const { signal } = (runRef.current = new AbortController());
      setBusy(true);
      try {
        const output = createBlobWriter();
        const work = action === "encrypt" ? encryptFrom : decryptFrom;
        await work(readRanges(file), file.size, password, output.write, { signal, onProgress: (done) => !signal.aborted && setProgress(done) });
        if (signal.aborted) return;
        const blob = output.finish("application/octet-stream");
        const url = typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : "";
        resultUrlRef.current = url || null;
        const filename = action === "encrypt" ? `${file.name}.twenc` : decryptedFilename(file.name);
        setFileResult({
          blob,
          filename,
          inputBytes: file.size,
          outputBytes: blob.size,
          url,
        });
      } catch (err) {
        if (!signal.aborted) setError(err instanceof Error ? err.message : "Operation failed.");
      } finally {
        if (!signal.aborted) setBusy(false);
      }
      return;
    }

    if (!textInput.trim()) {
      setError(action === "encrypt" ? "Enter text to encrypt." : "Paste an encrypted message to decrypt.");
      return;
    }
    const { signal } = (runRef.current = new AbortController());
    setBusy(true);
    try {
      const work = action === "encrypt" ? encryptText : decryptText;
      const out = await work(textInput, password, { signal, onProgress: (done) => !signal.aborted && setProgress(done) });
      if (!signal.aborted) setTextOutput(out);
    } catch (err) {
      if (!signal.aborted) setError(err instanceof Error ? err.message : "Operation failed.");
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  const handleClearAll = () => {
    clearResult();
    setFile(null);
    setHeaderInfo(null);
    setTextInput("");
    setPassword("");
    setConfirmPassword("");
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <SegmentedControl
          label="Action"
          value={action}
          onValueChange={(next: ActionMode) => {
            clearResult();
            setHeaderInfo(null);
            setAction(next);
          }}
          options={[
            { value: "encrypt", label: "Encrypt" },
            { value: "decrypt", label: "Decrypt" },
          ]}
        />

        <SegmentedControl
          label="Input type"
          value={payloadKind}
          onValueChange={(next: PayloadKind) => {
            clearResult();
            setPayloadKind(next);
          }}
          options={[
            { value: "file", label: "File" },
            { value: "text", label: "Text" },
          ]}
        />
      </div>

      {payloadKind === "file" ? (
        <div className="flex flex-col gap-3">
          <FileDropzone
            onFiles={handleSelectFile}
            label={
              file
                ? `${file.name} (${formatFileSize(file.size)})`
                : action === "encrypt"
                  ? "Drop any file to encrypt"
                  : "Drop an encrypted .twenc file to decrypt"
            }
            maxSizeMB={Infinity} // handleSelectFile checks the size and says what is allowed
            hint={`Up to ${maxSize}. Processed in 1 MiB authenticated chunks locally in your browser.`}
          />
          <BigFileQuestion gate={gate} />
          {headerInfo ? (
            <p className="font-mono text-xs text-muted-foreground">
              TWENC v{headerInfo.version} · AES-256-GCM · PBKDF2-SHA-256 ({headerInfo.iterations.toLocaleString("en-US")} iterations) ·{" "}
              {formatFileSize(headerInfo.chunkSize)} chunks
            </p>
          ) : null}
        </div>
      ) : (
        <Field label={action === "encrypt" ? "Plaintext" : "Encrypted message"}>
          {(id) => (
            <Textarea
              id={id}
              rows={7}
              value={textInput}
              onChange={(e) => {
                clearResult();
                setTextInput(e.target.value);
              }}
              placeholder={
                action === "encrypt"
                  ? "Type or paste sensitive text to encrypt."
                  : "Paste the -----BEGIN TOOLWRIGHT ENCRYPTED MESSAGE----- block here."
              }
            />
          )}
        </Field>
      )}

      <div className="grid gap-4 border border-border bg-card p-4 sm:grid-cols-2">
        <Field label="Password">
          {(id) => (
            <div className="flex gap-2">
              <Input
                id={id}
                type={showPassword ? "text" : "password"}
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={action === "encrypt" ? "Choose a long password or passphrase" : "Enter the password used to encrypt"}
              />
              <Button variant="outline" size="sm" onClick={() => setShowPassword((s) => !s)}>
                {showPassword ? "Hide" : "Show"}
              </Button>
            </div>
          )}
        </Field>

        {action === "encrypt" ? (
          <Field label="Confirm password">
            {(id) => (
              <Input
                id={id}
                type={showPassword ? "text" : "password"}
                autoComplete="off"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter the password"
              />
            )}
          </Field>
        ) : (
          <div className="flex items-end">
            <p className="text-xs text-muted-foreground">
              If the password is wrong or any byte was altered, decryption fails with no partial output.
            </p>
          </div>
        )}

        {action === "encrypt" ? (
          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
            <div>
              <span className="font-mono font-medium text-foreground">{strength.label}:</span>{" "}
              <span className="text-muted-foreground">{strength.hint}</span>
            </div>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/tools/password-generator" className="tap-area font-mono text-primary underline underline-offset-2">
              Generate a strong password
            </a>
          </div>
        ) : null}
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={handleRun} disabled={busy}>
          {busy
            ? `${action === "encrypt" ? "Encrypting" : "Decrypting"}… (${Math.round(progress * 100)}%)`
            : action === "encrypt"
              ? payloadKind === "file"
                ? "Encrypt file"
                : "Encrypt text"
              : payloadKind === "file"
                ? "Decrypt file"
                : "Decrypt text"}
        </Button>
        <Button variant="ghost" onClick={handleClearAll} disabled={busy}>
          Clear all
        </Button>
      </div>

      {fileResult ? (
        <div className="flex flex-col gap-4 border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-semibold">
              {action === "encrypt" ? "Encrypted file ready" : "Decrypted file ready"}
            </h2>
            <DownloadButton
              data={fileResult.blob}
              filename={fileResult.filename}
              mime="application/octet-stream"
              label={`Download ${fileResult.filename}`}
            />
          </div>
          <StatGrid>
            <Stat label="Input size" value={formatFileSize(fileResult.inputBytes)} />
            <Stat label="Output size" value={formatFileSize(fileResult.outputBytes)} />
            <Stat
              label="Cipher"
              value={`AES-256-GCM (${DEFAULT_PBKDF2_ITERATIONS.toLocaleString("en-US")} PBKDF2)`}
            />
          </StatGrid>
          {action === "encrypt" ? (
            <p className="text-xs text-muted-foreground">
              The filename and approximate file size are not hidden inside the encrypted file. Rename the .twenc file before sharing if the original name is sensitive.
            </p>
          ) : null}
        </div>
      ) : null}

      {textOutput ? (
        <div className="flex flex-col gap-3 border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold">
              {action === "encrypt" ? "Encrypted message" : "Decrypted text"}
            </h2>
            <CopyButton text={textOutput} label="Copy result" />
          </div>
          <Field label="Result">
            {(id) => <Textarea id={id} rows={7} readOnly value={textOutput} />}
          </Field>
        </div>
      ) : null}

      <section aria-label="Security boundaries" className="grid gap-4 border border-border bg-card p-4 text-sm sm:grid-cols-2">
        <div>
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-foreground">What this protects against</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>Reading your file or text without the password (AES-256-GCM through the browser Web Crypto API).</li>
            <li>Undetected tampering, bit flips, chunk reordering or file truncation (each 1 MiB chunk is authenticated with the header and index).</li>
            <li>Server interception: your file, text and password are never sent over the network, put into the URL or saved in this site&apos;s storage.</li>
          </ul>
        </div>
        <div>
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-foreground">What this does not protect against</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            <li>Weak, short or reused passwords: PBKDF2 slows offline guessing but cannot protect an easily guessed password.</li>
            <li>Lost passwords: nobody can recover your file or message if you lose the password.</li>
            <li>Metadata leaks: the filename and approximate file size stay visible unless you rename the file yourself.</li>
            <li>Traces on this device: while the tab is open, your browser may keep parts of a big result, decrypted or not, in a temporary file of its own.</li>
            <li>Compromised devices, malicious browser extensions, or live messaging threats (this is not a replacement for end-to-end encrypted messaging).</li>
          </ul>
        </div>
      </section>
    </div>
  );
}

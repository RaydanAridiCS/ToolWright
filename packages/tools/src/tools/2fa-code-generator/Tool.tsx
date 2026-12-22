"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dices } from "lucide-react";
import { Alert, Button, CopyButton, Field, FileDropzone, Input, LiveRegion, Panel, ResultSlab, Select, Toggle } from "@toolwright/ui";
import {
  OTP_ALGORITHMS,
  OTP_DEFAULTS,
  OTP_LIMITS,
  checkCode,
  codeMaker,
  counterAt,
  groupKey,
  newKey,
  otpauthLink,
  readKey,
  readSetup,
  secondsLeft,
  type CheckedCode,
  type CodeMaker,
  type OtpAlgorithm,
  type OtpSettings,
} from "@toolwright/core/one-time-code";
import { qrToSvg } from "@toolwright/core/qr";
import { errorMessage, pluralize } from "../../shared/format";
import { SvgPreview } from "../../shared/svg-preview";

/** The time of this device in whole seconds, and nothing before the page runs in a browser. */
function useClock(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000) * 1000);
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const spaced = (code: string) => code.replace(code.length === 8 ? /^(....)/ : /^(...)/, "$1 ");
function duration(seconds: number): string {
  if (seconds < 120) return pluralize(seconds, "second");
  const minutes = Math.floor(seconds / 60);
  return seconds % 60 ? `${pluralize(minutes, "minute")} ${pluralize(seconds % 60, "second")}` : pluralize(minutes, "minute");
}

/** The answer of a check in words. */
function describeCheck(result: CheckedCode): { tone: "success" | "warning" | "error"; title: string; text: string } {
  switch (result.kind) {
    case "now":
      return { tone: "success", title: "The code is right", text: "It fits the key and the time of this device." };
    case "length":
      return { tone: "error", title: "The code has another length", text: `With these settings a code has ${result.digits} digits.` };
    case "none":
      return { tone: "error", title: "The code does not fit", text: "It does not belong to this key and these settings in the hour before or after now. Check the key, the settings and the clock of both devices." };
    case "off": {
      if (result.periods === -1) return { tone: "warning", title: "The code was right a moment ago", text: `It ran out ${duration(-result.to - 1)} ago. Many services still accept the code before the current one.` };
      const behind = result.periods < 0;
      const [near, far] = behind ? [-result.to, -result.from] : [result.from, result.to];
      return {
        tone: "warning",
        title: `The code fits the key at another time`,
        text: `The clock that made it is ${duration(near)} to ${duration(far)} ${behind ? "behind" : "ahead of"} the clock of this device.${behind ? " Or the code is that old." : ""} A service refuses such a code. Set the time on both devices to automatic.`,
      };
    }
  }
}

export default function Tool() {
  // React state only. The key goes neither into the address nor into storage.
  const [key, setKey] = useState("");
  const [settings, setSettings] = useState<OtpSettings>(OTP_DEFAULTS);
  const [period, setPeriod] = useState(String(OTP_DEFAULTS.period));
  const [names, setNames] = useState({ issuer: "", account: "" });
  const [showQr, setShowQr] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [checked, setChecked] = useState<CheckedCode | null>(null);
  const [made, setMade] = useState<{ id: string; make: CodeMaker } | null>(null);
  const [codes, setCodes] = useState<{ id: string; counter: number; now: string; next: string } | null>(null);
  const now = useClock();
  const reading = useRef(0);

  const isLink = /^\s*[a-z][a-z0-9+.-]*:/i.test(key);
  const read = useMemo(() => (key.trim() && !isLink ? readKey(key) : null), [key, isLink]);
  const periodError = /^\d+$/.test(period) && Number(period) >= OTP_LIMITS.minPeriod && Number(period) <= OTP_LIMITS.maxPeriod ? null : `The period must be a whole number from ${OTP_LIMITS.minPeriod} to ${OTP_LIMITS.maxPeriod} seconds.`;
  const id = `${settings.algorithm} ${settings.digits} ${key}`;
  const counter = now === null ? null : counterAt(now, settings.period);

  /** Takes a key as it is typed. A link is taken apart, so that the fields show what is in it. */
  function take(text: string): boolean {
    setChecked(null);
    setError(null);
    if (/^\s*otpauth/i.test(text)) {
      const link = readSetup(text);
      if (link.ok) {
        const { issuer, account, algorithm, digits, period: seconds } = link.setup;
        setKey(groupKey(link.setup.key));
        setSettings({ algorithm, digits, period: seconds });
        setPeriod(String(seconds));
        setNames({ issuer, account });
        return true;
      }
      setKey(text);
      setError(link.error);
      return false;
    }
    setKey(text);
    if (/^\s*[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
      const other = readSetup(text);
      if (!other.ok) setError(other.error);
    }
    return true;
  }
  async function openPicture(files: File[]) {
    const run = ++reading.current;
    setError(null);
    try {
      const { scanQrImageFile } = await import("../../shared/qr-decode");
      const { codes: found } = await scanQrImageFile(files[0] as File);
      if (run !== reading.current) return;
      const link = found.find(({ raw }) => /^otpauth/i.test(raw));
      if (link) {
        if (take(link.raw)) setShowQr(false);
        else setKey("");
      } else setError(found.length ? "The QR code in this picture is not one for setting up codes." : "No QR code was found in this picture. Crop it closer to the code and try again.");
    } catch (err) {
      if (run === reading.current) setError(errorMessage(err, "This picture could not be read."));
    }
  }
  function set(patch: Partial<OtpSettings>) {
    setChecked(null);
    setSettings((old) => ({ ...old, ...patch }));
  }

  useEffect(() => {
    if (!read?.ok) return;
    let live = true;
    codeMaker(read.bytes, settings).then(
      (make) => live && setMade({ id, make }),
      () => live && setError("This browser could not make a code."),
    );
    return () => {
      live = false;
    };
  }, [read, settings, id]);

  const make = read?.ok && !periodError && made?.id === id ? made.make : null;
  useEffect(() => {
    if (!make || counter === null) return;
    let live = true;
    void Promise.all([make(counter), make(counter + 1)]).then(([current, next]) => live && setCodes({ id: `${id} ${settings.period}`, counter, now: current, next }));
    return () => {
      live = false;
    };
  }, [make, counter, id, settings.period]);
  const shown = make && codes?.id === `${id} ${settings.period}` && codes.counter === counter ? codes : null;

  const link = read?.ok && !periodError ? otpauthLink({ ...settings, ...names, key: key.replace(/[\s\u00a0=-]+/g, "").toUpperCase() }) : null;
  const qr = useMemo(() => {
    if (!showQr || !link) return null;
    try {
      return qrToSvg(link, { size: 240 });
    } catch {
      return null;
    }
  }, [showQr, link]);
  const answer = checked ? describeCheck(checked) : null;
  const left = now === null ? 0 : secondsLeft(now, settings.period);

  return (
    <div className="flex flex-col gap-6">
      <Panel
        title="Setup key"
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                take(groupKey(newKey(settings.algorithm)));
                setNames({ issuer: "Test", account: "test" });
                setShowQr(true);
              }}
            >
              <Dices /> New random key
            </Button>
            {key ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  take("");
                  setTyped("");
                  setShowQr(false);
                  setNames({ issuer: "", account: "" });
                }}
              >
                Clear
              </Button>
            ) : null}
          </>
        }
      >
        <Field label="Setup key or otpauth:// link" hint="Services call it setup key, secret or manual entry key.">
          {(field) => <Input id={field} mono value={key} onChange={(e) => take(e.target.value)} placeholder="ABCD EFGH IJKL MNOP" spellCheck={false} autoComplete="off" autoCapitalize="off" />}
        </Field>
        <FileDropzone accept="image/*" maxSizeMB={20} label="Or drop a picture of the QR code, or click to browse" className="min-h-20 py-4" onFiles={(files) => void openPicture(files)} onReject={setError} />
        {error ? <Alert tone="error">{error}</Alert> : null}
        {!error && read && !read.ok ? <Alert tone="error">{read.error}</Alert> : null}
        {read?.ok && read.oddLength ? <Alert tone="warning">This key has an unusual length. A character may be missing or added.</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Algorithm">
            {(field) => (
              <Select id={field} value={settings.algorithm} onChange={(e) => set({ algorithm: e.target.value as OtpAlgorithm })}>
                {OTP_ALGORITHMS.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Digits">
            {(field) => (
              <Select id={field} value={settings.digits} onChange={(e) => set({ digits: Number(e.target.value) })}>
                {[6, 7, 8].map((digits) => (
                  <option key={digits}>{digits}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Period in seconds">
            {(field) => (
              <Input
                id={field}
                inputMode="numeric"
                value={period}
                aria-invalid={periodError ? true : undefined}
                onChange={(e) => {
                  setPeriod(e.target.value);
                  const seconds = Number(e.target.value);
                  if (Number.isInteger(seconds) && seconds >= OTP_LIMITS.minPeriod && seconds <= OTP_LIMITS.maxPeriod) set({ period: seconds });
                }}
              />
            )}
          </Field>
        </div>
        {periodError ? <Alert tone="error">{periodError}</Alert> : <p className="text-xs text-muted-foreground">Most services use SHA-1, 6 digits and 30 seconds. Change this only if yours says so.</p>}
      </Panel>

      {shown ? (
        <div className="flex flex-col gap-3">
          <ResultSlab label="Current code" value={spaced(shown.now)} valueTestId="otp-code" />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
            <CopyButton text={shown.now} label="Copy code" />
            <span data-testid="otp-left" className="tabular-nums">
              {pluralize(left, "second")} left
            </span>
            <span>
              Next code:{" "}
              <strong data-testid="otp-next" className="font-mono tabular-nums">
                {spaced(shown.next)}
              </strong>
            </span>
          </div>
          <p className="text-sm text-muted-foreground">The code depends on the clock of this device, which says {new Date(now ?? 0).toLocaleTimeString("en-GB")}. If a service refuses it, check the clock first.</p>
        </div>
      ) : null}

      {make ? (
        <Panel title="Check a code">
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void checkCode(make, typed, Date.now(), settings).then(setChecked);
            }}
          >
            <Field label="Code from another device" className="w-full max-w-60">
              {(field) => (
                <Input
                  id={field}
                  mono
                  inputMode="numeric"
                  autoComplete="off"
                  value={typed}
                  onChange={(e) => {
                    setTyped(e.target.value);
                    setChecked(null);
                  }}
                />
              )}
            </Field>
            <Button type="submit" variant="outline" disabled={!typed.trim()}>
              Check
            </Button>
          </form>
          {answer ? (
            <LiveRegion data-testid="otp-check">
              <Alert tone={answer.tone} title={answer.title}>
                {answer.text}
              </Alert>
            </LiveRegion>
          ) : null}
        </Panel>
      ) : null}

      {link ? (
        <Panel title="QR code">
          <Toggle checked={showQr} onCheckedChange={setShowQr} label="Show the key as a QR code" />
          {qr ? (
            <div className="flex flex-wrap items-start gap-5">
              <SvgPreview svg={qr} label="QR code with the setup key" className="w-full max-w-64" />
              <div className="flex min-w-0 flex-1 basis-60 flex-col gap-4">
                <Field label="Service">{(field) => <Input id={field} value={names.issuer} maxLength={60} autoComplete="off" onChange={(e) => setNames((old) => ({ ...old, issuer: e.target.value }))} />}</Field>
                <Field label="Account">{(field) => <Input id={field} value={names.account} maxLength={100} autoComplete="off" onChange={(e) => setNames((old) => ({ ...old, account: e.target.value }))} />}</Field>
                <p className="text-sm text-muted-foreground">Scan it with an authenticator app. Some apps only know SHA-1, 6 digits and 30 seconds, and show other codes when the settings differ.</p>
                <div>
                  <CopyButton text={link} label="Copy the link" />
                </div>
              </div>
            </div>
          ) : null}
        </Panel>
      ) : null}

      <Alert tone="info" title="For testing, and for the day your phone is not there">
        For daily use, keep the key in an authenticator app. A key that lies next to the password is no second factor: whoever finds one finds both.
      </Alert>
    </div>
  );
}

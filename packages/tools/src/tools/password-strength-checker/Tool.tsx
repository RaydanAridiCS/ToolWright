"use client";

import { useEffect, useState } from "react";
import { Alert, Panel, ResultSlab, useDebounced } from "@toolwright/ui";
import { MAX_CHECKED, PASSWORD_BANDS, guessesInWords, loadPasswordChecker, type GuessingScenario, type PasswordReport } from "@toolwright/core/password-check";
import { formatInt } from "../../shared/format";
import { PasswordField } from "../../shared/password-field";

const SCENARIOS: Record<GuessingScenario["id"], { title: string; assumption: string }> = {
  website: { title: "Guessing on the login page", assumption: "If the site allows 100 tries an hour." },
  "slow-hash": { title: "Guessing from a stolen database, well protected", assumption: "If each guess is made slow on purpose: 10,000 tries a second." },
  "fast-hash": { title: "Guessing from a stolen database, badly protected", assumption: "If each guess is quick to test: 10 billion tries a second." },
};

type Checker = Awaited<ReturnType<typeof loadPasswordChecker>>;

/** The password lives in this component only: not in the address, in storage, in the page title or in a message. */
export default function Tool() {
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [check, setCheck] = useState<{ run: Checker } | null>(null);
  const [failed, setFailed] = useState(false);
  const settled = useDebounced(password, 200);
  const [report, setReport] = useState<PasswordReport | null>(null);

  const load = () => {
    if (check) return;
    loadPasswordChecker().then(
      (run) => {
        setCheck({ run });
        setFailed(false);
      },
      () => setFailed(true),
    );
  };

  useEffect(() => setReport(check ? check.run(settled) : null), [check, settled]);

  const mostly = report && report.guessesIfRandom - report.guesses >= 3;

  return (
    <div className="flex flex-col gap-6">
      <div onFocusCapture={load}>
        <PasswordField
          label="Password to check"
          value={password}
          onChange={(value) => {
            load();
            setPassword(value);
          }}
          shown={shown}
          onShownChange={setShown}
          hint="It is checked on this page and goes nowhere. The word lists load from this site when you start."
        />
      </div>

      {failed && !check ? (
        <Alert tone="error" title="The word lists did not load.">
          Check your connection, then type again. Without them there is no result.
        </Alert>
      ) : null}
      {password && !check && !failed ? <p className="text-sm text-muted-foreground">Loading the word lists…</p> : null}

      {password && report ? (
        <>
          <ResultSlab
            label="Strength"
            size="md"
            value={PASSWORD_BANDS[report.band]}
            valueTestId="password-band"
            note={`${sentence(guessesInWords(report.guesses))} guesses for a program that tries words, names and patterns first.${
              mostly ? " If you picked every character at random, it is far more." : ""
            }`}
          />

          <Panel title="How long guessing could take">
            <ul aria-label="How long guessing could take" className="border-x border-t border-border">
              {report.scenarios.map((s) => (
                <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-border bg-card px-4 py-3">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="text-sm font-semibold">{SCENARIOS[s.id].title}</p>
                    <p className="text-sm text-muted-foreground">{SCENARIOS[s.id].assumption}</p>
                  </div>
                  <p className="font-display text-lg font-bold" data-testid={`time-${s.id}`}>
                    {sentence(s.time)}
                  </p>
                </li>
              ))}
            </ul>
            <p className="text-sm text-muted-foreground">These are ranges, not promises. Nobody can know how a password was chosen or how fast somebody guesses.</p>
          </Panel>

          <Panel title="What guessing programs see">
            <ol aria-label="What guessing programs see" className="border-x border-t border-border">
              {report.parts.map((part) => (
                <li key={part.from} className="flex flex-wrap gap-x-6 gap-y-1 border-b border-border bg-card px-4 py-3 text-sm">
                  <p className="w-40 shrink-0 break-all font-mono text-[13px]">
                    {shown ? part.text : part.from === part.to ? `Character ${formatInt(part.from)}` : `Characters ${formatInt(part.from)} to ${formatInt(part.to)}`}
                  </p>
                  <p className="min-w-0 flex-1 basis-56">
                    {part.why}
                    {shown && part.hides ? ` It is "${part.hides}".` : ""}
                  </p>
                </li>
              ))}
            </ol>
            {report.length > MAX_CHECKED ? <p className="text-sm text-muted-foreground">Only the first {MAX_CHECKED} characters are looked at.</p> : null}
          </Panel>

          <Panel title="What helps">
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
              {report.advice.map((line) => (
                <li key={line}>{line}</li>
              ))}
              <li>
                Let a program pick it.{" "}
                {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                <a href="/tools/password-generator" className="font-semibold underline underline-offset-4">
                  Make a random password or passphrase
                </a>
              </li>
            </ul>
          </Panel>

          <Alert title="A strong result does not mean that the password has not leaked.">
            Finding that out needs a request to another site, so this page does not do it. If a site you use was broken into, change that password, however strong it is.
          </Alert>
        </>
      ) : null}
    </div>
  );
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

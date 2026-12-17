"use client";

import { useMemo, useState, type ReactNode } from "react";
import { MAX_MESSAGE, checkMessage, type MessageSign } from "@toolwright/core/scam-message";
import { Alert, Panel, ResultSlab, useDebounced } from "@toolwright/ui";
import { formatInt, pluralize } from "../../shared/format";
import { hiddenMark } from "../../shared/hidden-mark";
import { LinkFindings } from "../../shared/link-findings";
import { MarkedText, type TextMark } from "../../shared/marked-text";
import { TextSource } from "../../shared/text-source";

const SAMPLE = `Hi, this is ParcelPost. Your parcel is on hold because of an unpaid customs fee of £1.99.
Pay within 24 hours or it goes back: https://parcelpost.fee-desk.example/pay
Please confirm your card details and reply with the code we sent you.
Your acc0unt will be blocked if you do not answer.`;

const toMark = (s: MessageSign): TextMark => ({
  ...(s.hidden ? hiddenMark(s.hidden) : { index: s.index, length: s.length }),
  title: s.title,
  detail: s.why,
  tone: s.tone,
});

function Source({ href, children }: { href: string; children: string }) {
  return (
    <a className="font-medium text-primary underline" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

const STEPS: [string, ReactNode][] = [
  ["Do not tap the link", "Do not reply and do not call the number in the message either."],
  ["Check another way", "Use the company's own app, the number on your card, or a number you already had. If it claims to be family, call the old number."],
  ["Never share a code", "Nobody needs your PIN, your password or a code you were sent, whoever they say they are."],
  ["If you already sent money or card details", "Call your bank now, with the number on your card."],
  ["If you already gave a password", "Change it now, and also everywhere else you use the same one."],
  ["If you let somebody onto your device", "Change your passwords, tell your bank and update your antivirus program. Somebody who repairs computers can check the device."],
];

export default function Tool() {
  const [text, setText] = useState("");
  const input = useDebounced(text, 200);
  const { signs, links, moreLinks, english, cut } = useMemo(() => checkMessage(input), [input]);
  const marks = useMemo(() => signs.map(toMark), [signs]);
  // One row per kind of sign, in the order they appear.
  const kinds = useMemo(() => [...new Map(signs.map((s) => [s.id === "link" ? s.title : s.id === "disguised" ? s.why : s.id, s])).values()], [signs]);

  return (
    <div className="flex flex-col gap-6">
      <TextSource label="Message to check" value={text} onChange={setText} sample={SAMPLE} accept=".txt,text/plain" placeholder="Paste an English text message, chat message or email." />

      {input.trim() ? (
        <>
          {english ? null : (
            <Alert tone="warning" title="This does not look like an English message.">
              The wording is only checked in English. Links and tricks in the writing are checked in any language.
            </Alert>
          )}

          {cut ? <Alert tone="info">This text is long. Only the first {formatInt(MAX_MESSAGE)} characters are checked.</Alert> : null}

          {signs.length ? (
            <>
              <Panel title="Signs in this message">
                <ol aria-label="Signs found" className="border-x border-t border-border">
                  {kinds.slice(0, 30).map((s, i) => (
                    <li key={i} className="flex gap-4 border-b border-border bg-card px-4 py-3">
                      <span aria-hidden className="font-mono text-sm leading-6 text-muted-foreground">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0">
                        <p className="break-words font-semibold">{s.title}</p>
                        <p className="break-words text-sm text-muted-foreground">{s.why}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                {kinds.length > 30 ? <p className="text-sm text-muted-foreground">And {pluralize(kinds.length - 30, "more sign")}. All are marked below.</p> : null}
                <p className="text-sm text-muted-foreground">An ordinary message can have such a sign too. What counts is whether you expected the message and whether the story holds when you check it another way.</p>
              </Panel>
              <MarkedText text={cut ? input.slice(0, MAX_MESSAGE) : input} marks={marks} label="Where they are" noun="sign" />
            </>
          ) : (
            <ResultSlab label="Result" size="md" value="None of these signs were found." valueTestId="no-signs" note="If you did not expect this message, check with the sender another way." />
          )}
        </>
      ) : null}

      <Panel title="What to do now">
        <ol className="border-t border-border">
          {STEPS.map(([what, how], i) => (
            <li key={what} className="flex gap-4 border-b border-border py-3">
              <span aria-hidden className="font-mono text-sm leading-6 text-muted-foreground">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0">
                <p className="font-semibold">{what}</p>
                <p className="text-sm text-muted-foreground">{how}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="max-w-[68ch] text-sm text-muted-foreground">
          This follows the advice of <Source href="https://stopthinkfraud.campaign.gov.uk/how-to-spot-fraud/how-to-spot-a-fake-text-message/">Stop! Think Fraud</Source> (UK government), the{" "}
          <Source href="https://www.ncsc.gov.uk/collection/phishing-scams/spot-scams">National Cyber Security Centre</Source> and{" "}
          <Source href="https://www.citizensadvice.org.uk/consumer/scams/what-to-do-if-youve-been-scammed/">Citizens Advice</Source>, read on 17 December 2026. Other countries have their own places to report a scam.
        </p>
      </Panel>

      {links.length ? (
        <Panel title="Links in the message">
          <LinkFindings links={links} label="Links in the message" />
          {moreLinks ? <p className="text-sm text-muted-foreground">Only the first {formatInt(links.length)} links are checked.</p> : null}
        </Panel>
      ) : null}
    </div>
  );
}

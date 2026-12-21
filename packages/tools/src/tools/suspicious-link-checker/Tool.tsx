"use client";

import { useEffect, useMemo, useState } from "react";
import { checkLinks } from "@toolwright/core/link-signs";
import { Alert, CopyButton, Panel, ResultSlab, useDebounced } from "@toolwright/ui";
import { formatInt, pluralize } from "../../shared/format";
import { LinkFindings } from "../../shared/link-findings";
import { TextSource } from "../../shared/text-source";
import { useTextHandoff } from "../../shared/use-text-handoff";

const SAMPLE = `Your parcel is waiting. Pay the fee here: https://paypal.com.parcel-fee.example/login
Or use http://www.example.com@203.0.113.7/invoice.pdf.exe
The shop is at https://www.example.com/opening-hours
Copied from a chat: https://p\u0430ypal.example/ and https://example.org/out?url=https%3A%2F%2Fexample.net%2Fwin`;

export default function Tool() {
  const [text, setText] = useState("");
  const carried = useTextHandoff("suspicious-link-checker");
  useEffect(() => {
    if (carried) setText(carried.text);
  }, [carried]);
  const input = useDebounced(text, 200);
  const { links, html, other, more } = useMemo(() => checkLinks(input), [input]);
  const marked = links.filter((l) => l.signs.length).length;

  return (
    <div className="flex flex-col gap-6">
      <TextSource label="Links, a message or HTML" value={text} onChange={setText} sample={SAMPLE} accept=".txt,.html,.htm,text/plain,text/html" placeholder="Paste a link, several links or the whole message. Nothing is opened." />

      {links.length ? (
        <>
          <ResultSlab
            label="Found"
            size="md"
            value={`${pluralize(links.length + more, "link")}, signs in ${formatInt(marked)}`}
            valueTestId="link-count"
            note={[
              "Read the domain first. It alone decides where a link goes.",
              html && other ? `${pluralize(other, "link")} to a mail address or something else that is not a web page ${other === 1 ? "was" : "were"} left out.` : "",
              more ? `Only the first ${formatInt(links.length)} are checked.` : "",
            ]
              .filter(Boolean)
              .join(" ")}
          />
          <Panel title="Each link" actions={<CopyButton text={links.map((l) => l.defanged).join("\n")} label="Copy all defanged" size="sm" variant="ghost" />}>
            <LinkFindings links={links} label="Checked links" />
            <p className="text-sm text-muted-foreground">
              A defanged link such as hxxps://example[.]com cannot be clicked by accident, so it suits a report. A dashed line marks signs that are ordinary on their own.
            </p>
          </Panel>
        </>
      ) : input.trim() ? (
        <Alert tone="info">
          No web link was found in this text.{other ? ` It has ${pluralize(other, "link")} to a mail address or something else that is not a web page.` : ""}
        </Alert>
      ) : null}

      <Alert tone="info" title="What this page does not do">
        It never opens a link, so it does not know what is on the page behind it or where a short link leads. It compares the domain with a short list of endings and well-known names of our own, so a rare ending can be cut in the wrong place, and a name that is not on the list is not noticed.
      </Alert>
    </div>
  );
}

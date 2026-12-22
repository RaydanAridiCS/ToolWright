"use client";

import { useMemo, useState } from "react";
import { findWritingSigns, type WritingSign } from "@toolwright/core/ai-writing-signs";
import { Alert, Panel, ResultSlab, Stat, StatGrid, useDebounced } from "@toolwright/ui";
import { formatInt } from "../../shared/format";
import { hiddenMark } from "../../shared/hidden-mark";
import { MarkedText, type TextMark } from "../../shared/marked-text";
import { TextSource, TextWorkState } from "../../shared/text-source";
import { useTextWork } from "../../shared/text-work-client";
import { details } from "./work";

const SAMPLE = `Dear [Recipient Name],

In today's fast-paced world, it is important to note that bread still matters. Our bakery is a testament to patience :contentReference[oaicite:0]{index=0}. We bake with **flour, water, and salt**\u200B.

Additionally, we deliver on Saturdays. Additionally, we take orders by phone. Additionally, we bake for weddings.

See https://example.com/bread?utm_source=chatgpt.com for the prices.`;

const toMark = (s: WritingSign): TextMark => ({
  ...(s.hidden ? hiddenMark(s.hidden) : { index: s.index, length: s.length }),
  title: s.title,
  tone: s.group === "style" ? "weak" : "strong",
  detail: (
    <>
      {s.group === "style" ? "A weak sign. " : ""}
      {s.why}
      {s.tip ? <span className="block text-foreground">{s.tip}</span> : null}
    </>
  ),
});

function Source({ href, children }: { href: string; children: string }) {
  return (
    <a className="font-medium text-primary underline" href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/** Stands in while a long text is read. */
const NOTHING = findWritingSigns("");

export default function Tool() {
  const [text, setText] = useState("");
  const input = useDebounced(text, 200);
  const { result, error } = useTextWork("ai-writing-signs", details, input, null);
  const { signs, counts, english } = result ?? NOTHING;
  const marks = useMemo(() => signs.map(toMark), [signs]);

  return (
    <div className="flex flex-col gap-6">
      <Alert tone="info" title="These signs are not proof">
        People write this way too. Do not accuse anyone because of what is marked here. The page works best on your own draft.
      </Alert>

      <TextSource label="English text to check" value={text} onChange={setText} sample={SAMPLE} accept=".txt,.md,text/plain,text/markdown" />

      <TextWorkState working={!result && !error} error={error} />
      {result && input.trim() ? (
        <>
          {english ? null : (
            <Alert tone="warning" title="This does not look like an English text.">
              Sentences, phrases and patterns are only checked in English, so this result says little.
            </Alert>
          )}

          {signs.length ? (
            <>
              <Panel title="What was marked">
                <StatGrid className="lg:grid-cols-3">
                  <Stat label="Leftovers" value={formatInt(counts.leftover)} />
                  <Stat label="Hidden characters" value={formatInt(counts.hidden)} />
                  <Stat label="Style, weak signs" value={formatInt(counts.style)} />
                </StatGrid>
                <p className="text-sm text-muted-foreground">
                  Leftovers are marks and sentences that belong in a chat or a template, not in a finished text. Style patterns are marked with a dashed line, because they mean much less. The numbers are counts, not a score.
                </p>
              </Panel>
              <MarkedText text={input} marks={marks} label="Where they are" noun="sign" />
            </>
          ) : (
            <ResultSlab label="Result" size="md" value="None of these signs were found" valueTestId="no-signs" note="That does not show who or what wrote the text." />
          )}
        </>
      ) : null}

      <Panel title="Why there is no score">
        <div className="flex max-w-[68ch] flex-col gap-2 text-sm leading-relaxed">
          <p>
            No tool can prove from the words alone that AI wrote a text. OpenAI took its own classifier offline in July 2023 “due to its low rate of accuracy” (
            <Source href="https://openai.com/index/new-ai-classifier-for-indicating-ai-written-text">OpenAI</Source>). A Stanford study found that detectors marked 61 percent of a set of English essays by non-native speakers as written by AI (
            <Source href="https://hai.stanford.edu/news/ai-detectors-biased-against-non-native-english-writers">Stanford HAI</Source>).
          </p>
          <p>
            The leftovers are based on the guide <Source href="https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing">Signs of AI writing</Source> by Wikipedia editors, who also write that not all text with such signs comes from AI. The list of phrases and the limits for the patterns are our own choice. All three pages were read on 17 December 2026.
          </p>
        </div>
      </Panel>
    </div>
  );
}

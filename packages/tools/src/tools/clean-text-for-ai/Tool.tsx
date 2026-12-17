"use client";

import { TransformTool, type OptionValues } from "@toolwright/ui";
import { CLEAN_TEXT_DEFAULTS, cleanTextForAi, type CleanTextOptions } from "@toolwright/core/clean-text";
import { ContinueWithText } from "../../shared/continue-with-text";
import { TokenSavings } from "../../shared/token-savings";
import { pluralize } from "../../shared/format";
import { useTextHandoff } from "../../shared/use-text-handoff";

const SAMPLE = [
  "Northwind Quarterly Review",
  "Sales rose in all three regions this quarter, led by a strong season for",
  "outdoor equipment and a steady recovery in the online store after the re-",
  "design that launched in the spring.",
  "Costs",
  "Shipping costs fell for the second quarter in a row, while staff costs",
  "rose in line with the new hires announced in January.",
  "Page 1 of 2",
  "Northwind Quarterly Review",
  "Next quarter the team will focus on the new loyalty programme, which",
  "rewards repeat customers with free shipping and early access to sales.",
  "Page 2 of 2",
  "Northwind Quarterly Review",
].join("\n");

const OPTION_KEYS = ["joinLines", "joinHyphenated", "removeRepeated", "removePageNumbers", "removeInvisible", "collapseSpace", "plainPunctuation"] as const;
const toOptions = (o: OptionValues): CleanTextOptions => Object.fromEntries(OPTION_KEYS.map((key) => [key, Boolean(o[key])]));

function Removed({ input, options }: { input: string; options: CleanTextOptions }) {
  const { stats, repeatedLines } = cleanTextForAi(input, options);
  const parts = [
    stats.joined && `${pluralize(stats.joined, "line")} joined`,
    stats.hyphenated && `${pluralize(stats.hyphenated, "hyphenated word")} mended`,
    stats.repeated && `${pluralize(stats.repeated, "repeated line")} removed`,
    stats.pageNumbers && `${pluralize(stats.pageNumbers, "page number")} removed`,
    stats.invisible && `${pluralize(stats.invisible, "invisible character")} cleared`,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p>{parts.length ? `${parts.join(", ")}.` : "Nothing needed joining or removing, apart from spacing."}</p>
      {repeatedLines.length ? (
        <div>
          <p className="text-muted-foreground">Removed as headers or footers:</p>
          <ul className="mt-1 list-disc pl-5">
            {repeatedLines.slice(0, 8).map((line) => <li key={line} className="break-words">{line}</li>)}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export default function Tool() {
  const carried = useTextHandoff("clean-text-for-ai");
  return (
    <TransformTool
      initialInput={carried?.text}
      acceptFile=".txt,.md,.text"
      inputLabel="Copied text"
      outputLabel="Cleaned text"
      outputFilename="cleaned.txt"
      sample={SAMPLE}
      rows={14}
      inputMono={false}
      outputMono={false}
      options={[
        { type: "toggle", key: "joinLines", label: "Join lines broken at the page width", default: CLEAN_TEXT_DEFAULTS.joinLines },
        { type: "toggle", key: "joinHyphenated", label: "Mend hyphenated words", default: CLEAN_TEXT_DEFAULTS.joinHyphenated },
        { type: "toggle", key: "removeRepeated", label: "Remove repeated headers and footers", default: CLEAN_TEXT_DEFAULTS.removeRepeated },
        { type: "toggle", key: "removePageNumbers", label: "Remove page numbers", default: CLEAN_TEXT_DEFAULTS.removePageNumbers },
        { type: "toggle", key: "removeInvisible", label: "Remove invisible characters", default: CLEAN_TEXT_DEFAULTS.removeInvisible },
        { type: "toggle", key: "collapseSpace", label: "Collapse extra spaces and blank lines", default: CLEAN_TEXT_DEFAULTS.collapseSpace },
        { type: "toggle", key: "plainPunctuation", label: "Plain quotes and dashes", hint: "Curly quotes, long dashes and … become ASCII.", default: CLEAN_TEXT_DEFAULTS.plainPunctuation },
      ]}
      transform={(input, o) => cleanTextForAi(input, toOptions(o)).text}
      renderExtra={({ input, output, options }) =>
        input.trim() ? (
          <div className="flex flex-col gap-3">
            <Removed input={input} options={toOptions(options)} />
            <TokenSavings before={input} after={output} beforeLabel="Original" afterLabel="Cleaned" />
            <ContinueWithText from="clean-text-for-ai" text={output} />
          </div>
        ) : null
      }
    />
  );
}

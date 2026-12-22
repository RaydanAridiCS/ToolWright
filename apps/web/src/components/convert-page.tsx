import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { Plate, ReportLink, StatusLine } from "@toolwright/ui";
import { ConversionList, type ConversionLink } from "./conversion-list";
import { FaqList } from "./faq-list";
import { JsonLd } from "./json-ld";
import { NetworkLedger } from "./network-ledger";

interface Props {
  name: string;
  answer: string;
  structured: Record<string, unknown>[];
  /** The pages above this one, in order. */
  crumbs: readonly { name: string; path: string }[];
  plateLabel: string;
  /** Where the tool runs and when it works offline (see STATUS_NOTES). */
  status: { runs: string; offline: string };
  /** The working tool, with its setting already chosen. */
  tool: ReactNode;
  howToHeading: string;
  howTo: readonly string[];
  faq: readonly { question: string; answer: string }[];
  /** Sections between the steps and the questions. */
  children?: ReactNode;
  othersHeading: string;
  others: readonly ConversionLink[];
}

const crumb = "tap-area hover:bg-marker hover:text-marker-foreground";
export const convertHeading = "font-display text-3xl font-extrabold tracking-tight";

/** The layout of every /convert page: the answer, the working tool, the steps, the questions and the sibling pages. */
export function ConvertPage({ name, answer, structured, crumbs, plateLabel, status, tool, howToHeading, howTo, faq, children, othersHeading, others }: Props) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd data={structured} />

      <nav aria-label="Breadcrumb" className="label-plate flex flex-wrap items-center gap-x-2 gap-y-1">
        {crumbs.map((c) => (
          <Fragment key={c.path}>
            <Link href={c.path} className={crumb}>
              {c.name}
            </Link>
            <span aria-hidden>/</span>
          </Fragment>
        ))}
        <span aria-current="page" className="text-foreground">
          {name}
        </span>
      </nav>

      <header className="mt-6 max-w-4xl">
        <h1 data-tool-name={name} className="font-display text-[clamp(2.4rem,5.6vw,4.6rem)] font-extrabold leading-[0.95] tracking-[-0.028em]">
          {name}
        </h1>
        <p className="mt-5 max-w-[62ch] text-lg leading-relaxed">{answer}</p>
      </header>

      <Plate
        aria-label={name}
        label={plateLabel}
        className="mt-10"
        footer={
          <StatusLine>
            <NetworkLedger />
            <span>{status.runs}</span>
            <span>{status.offline}</span>
          </StatusLine>
        }
      >
        {tool}
        <noscript>
          <p className="p-4 text-sm">This tool needs JavaScript to run in your browser. Nothing is sent to a server.</p>
        </noscript>
      </Plate>
      <p className="mt-3 text-sm text-muted-foreground">
        Something wrong with this tool? <ReportLink>Report it</ReportLink>
      </p>

      <div className="mt-20">
        <div className="flex max-w-3xl flex-col gap-16">
          <section aria-labelledby="how-to">
            <h2 id="how-to" className={convertHeading}>
              {howToHeading}
            </h2>
            <ol className="mt-6 border-t border-foreground">
              {howTo.map((step, i) => (
                <li key={step} className="flex items-baseline gap-5 border-b border-border py-4">
                  <span aria-hidden className="font-display text-5xl font-extrabold leading-none tabular-nums text-primary">
                    {i + 1}
                  </span>
                  <span className="text-lg">{step}</span>
                </li>
              ))}
            </ol>
          </section>

          {children}

          <section aria-labelledby="faq">
            <h2 id="faq" className={convertHeading}>
              Frequently asked questions
            </h2>
            <div className="mt-6">
              <FaqList items={faq} />
            </div>
          </section>

          <section aria-labelledby="other-conversions">
            <h2 id="other-conversions" className={convertHeading}>
              {othersHeading}
            </h2>
            <ConversionList items={others} />
          </section>
        </div>
      </div>
    </div>
  );
}

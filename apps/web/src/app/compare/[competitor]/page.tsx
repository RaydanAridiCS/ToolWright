import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTool, type ToolMeta } from "@toolwright/tools";
import {
  COMPARISON_DATA,
  TOOLWRIGHT_COLUMN_ID,
  competitorById,
  uniqueSources,
} from "../../../content/comparisons";
import { ComparisonTable, ComparisonTally } from "../../../components/comparison-table";
import { FaqList } from "../../../components/faq-list";
import { JsonLd } from "../../../components/json-ld";
import { Ledger } from "../../../components/ledger";
import { pageMetadata } from "../../../lib/seo";
import { breadcrumbLd, faqLd, webPageLd } from "../../../lib/structured-data";

interface Props {
  params: Promise<{ competitor: string }>;
}

export function generateStaticParams() {
  return COMPARISON_DATA.competitors.map((c) => ({ competitor: c.id }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { competitor } = await params;
  const comp = competitorById(competitor);
  if (!comp) return {};
  return pageMetadata({
    title: comp.seoTitle,
    description: comp.seoDescription,
    path: `/compare/${comp.id}`,
    image: {
      path: `/compare/${comp.id}/opengraph-image`,
      alt: `${comp.h1} — Toolwright comparison`,
    },
  });
}

export default async function CompetitorComparePage({ params }: Props) {
  const { competitor } = await params;
  const comp = competitorById(competitor);
  if (!comp) notFound();

  const sources = uniqueSources(COMPARISON_DATA, { competitorIds: [comp.id] });
  const sourceIndex = new Map(sources.map((s, i) => [s.url, i + 1]));
  const matchingTools = comp.matchingTools
    .map((slug) => getTool(slug))
    .filter((t): t is ToolMeta => Boolean(t));
  const others = COMPARISON_DATA.competitors.filter((c) => c.id !== comp.id);
  const latestChecked = sources.map((s) => s.checked).sort().at(-1) ?? "";

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <JsonLd
        data={[
          webPageLd({
            name: comp.h1,
            description: comp.seoDescription,
            path: `/compare/${comp.id}`,
          }),
          breadcrumbLd([
            { name: "Home", path: "/" },
            { name: "Compare", path: "/compare" },
            { name: comp.name, path: `/compare/${comp.id}` },
          ]),
          faqLd(comp.faq),
        ]}
      />

      <nav aria-label="Breadcrumb" className="label-plate flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link href="/" className="tap-area hover:bg-marker hover:text-marker-foreground">
          Home
        </Link>
        <span aria-hidden>/</span>
        <Link href="/compare" className="hover:bg-marker hover:text-marker-foreground">
          Compare
        </Link>
        <span aria-hidden>/</span>
        <span aria-current="page" className="text-foreground">
          {comp.name}
        </span>
      </nav>

      <header className="mt-6 border-b-2 border-foreground pb-8">
        <p className="label-plate mb-3">
          Toolwright vs {comp.name} · checked {latestChecked}
        </p>
        <h1 className="font-display text-[clamp(2rem,5vw,3.6rem)] font-extrabold leading-[0.98] tracking-[-0.03em]">
          {comp.h1}
        </h1>
        <p className="mt-6 max-w-[66ch] text-lg leading-relaxed">{comp.answer}</p>
      </header>

      <section aria-labelledby="side-by-side" className="mt-12">
        <h2 id="side-by-side" className="font-display text-3xl font-extrabold tracking-tight">
          Toolwright vs {comp.name} at a glance
        </h2>
        <p className="mt-2 max-w-[66ch] text-base text-muted-foreground">
          Every row below is read directly from {comp.name}&rsquo;s published pages and Toolwright&rsquo;s own source.
          Uploading a file to a server is a design choice, not proof of misuse.
        </p>

        <ComparisonTally competitorId={comp.id} competitorName={comp.name} />

        <ComparisonTable
          ariaLabel={`Comparison between Toolwright and ${comp.name}`}
          columns={[
            { id: TOOLWRIGHT_COLUMN_ID, name: "Toolwright" },
            { id: comp.id, name: comp.name },
          ]}
          rows={COMPARISON_DATA.rows}
          sourceIndex={sourceIndex}
        />
      </section>

      <section aria-labelledby="where-better" className="mt-16 max-w-3xl">
        <h2 id="where-better" className="font-display text-3xl font-extrabold tracking-tight">
          Where {comp.name} is the better choice
        </h2>
        <p className="mt-2 text-base text-muted-foreground">
          Browser-only tools are not the right fit for every workflow. Consider {comp.name} when you need:
        </p>
        <ol className="mt-6 border-t border-foreground">
          {comp.betterChoice.map((item, i) => {
            const refNum = sourceIndex.get(item.sourceUrl);
            return (
              <li key={item.text} className="flex items-baseline gap-5 border-b border-border py-4">
                <span aria-hidden className="font-mono text-sm tabular-nums text-muted-foreground">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <p className="min-w-0 flex-1 text-base leading-relaxed text-foreground">
                  {item.text}{" "}
                  {refNum ? (
                    <a
                      href={`#source-${refNum}`}
                      className="font-mono text-xs text-primary underline underline-offset-2 hover:bg-marker hover:text-marker-foreground"
                      aria-label={`Source ${refNum} for ${comp.name} strength ${i + 1}`}
                    >
                      [{refNum}]
                    </a>
                  ) : null}
                </p>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="same-jobs" className="mt-16">
        <h2 id="same-jobs" className="font-display text-3xl font-extrabold tracking-tight">
          The same jobs on Toolwright
        </h2>
        <p className="mt-2 max-w-[66ch] text-base text-muted-foreground">
          Every tool below runs locally in your browser tab with no sign-up and no upload.
        </p>
        <Ledger tools={matchingTools} sequential compact showCategory={false} className="mt-5" />
      </section>

      <section aria-labelledby="how-we-checked" className="mt-16 max-w-3xl">
        <h2 id="how-we-checked" className="font-display text-3xl font-extrabold tracking-tight">
          How we checked
        </h2>
        <p className="mt-2 text-base leading-relaxed text-muted-foreground">
          Every fact on this page was read from the linked pages on the dates shown below. You can verify where any web
          tool processes your file in 60 seconds using our guide on{" "}
          <Link
            href="/guides/does-this-tool-upload-my-files"
            className="font-semibold text-foreground underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground"
          >
            how to tell whether an online tool uploads your files
          </Link>
          .
        </p>
        <ol className="mt-6 border-t border-foreground">
          {sources.map((src, i) => {
            const num = i + 1;
            const external = src.url.startsWith("https://");
            return (
              <li
                key={src.url}
                id={`source-${num}`}
                className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-border py-3 text-sm"
              >
                <span className="font-mono text-xs tabular-nums text-muted-foreground">[{num}]</span>
                {external ? (
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-foreground underline underline-offset-2 hover:bg-marker hover:text-marker-foreground"
                  >
                    {src.label} <span aria-hidden>↗</span>
                  </a>
                ) : (
                  <Link
                    href={src.url}
                    className="font-medium text-foreground underline underline-offset-2 hover:bg-marker hover:text-marker-foreground"
                  >
                    {src.label}
                  </Link>
                )}
                <span className="font-mono text-xs text-muted-foreground">
                  checked {src.checked} · {src.basis === "measured" ? "measured" : "published page"}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="competitor-faq" className="mt-16 max-w-3xl">
        <h2 id="competitor-faq" className="font-display text-3xl font-extrabold tracking-tight">
          Frequently asked questions
        </h2>
        <div className="mt-6">
          <FaqList items={comp.faq} />
        </div>
      </section>

      <nav aria-label="Other comparisons" className="mt-16">
        <h2 className="label-plate mb-3 text-foreground">Other comparisons</h2>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 border-t border-foreground pt-4">
          <li>
            <Link
              href="/compare"
              className="font-display text-xl font-bold hover:bg-marker hover:text-marker-foreground"
            >
              All services side by side
            </Link>
          </li>
          {others.map((other) => (
            <li key={other.id}>
              <Link
                href={`/compare/${other.id}`}
                className="font-display text-xl font-bold hover:bg-marker hover:text-marker-foreground"
              >
                Toolwright vs {other.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { COMPARE_FAQ, COMPARISON_DATA, TOOLWRIGHT_COLUMN_ID, uniqueSources } from "../../content/comparisons";
import { ComparisonTable } from "../../components/comparison-table";
import { FaqList } from "../../components/faq-list";
import { JsonLd } from "../../components/json-ld";
import { pageMetadata } from "../../lib/seo";
import { breadcrumbLd, faqLd, webPageLd } from "../../lib/structured-data";

const TITLE = "Compare Online PDF and Image Tools";
const DESCRIPTION =
  "A sourced, dated table comparing Toolwright's browser-only PDF and image tools with iLovePDF, Smallpdf, Adobe Acrobat online, PDF24 and TinyPNG.";

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/compare",
});

export default function ComparePage() {
  const { competitors, rows } = COMPARISON_DATA;
  const sources = uniqueSources(COMPARISON_DATA);
  const sourceIndex = new Map(sources.map((s, i) => [s.url, i + 1]));
  const columns = [
    { id: TOOLWRIGHT_COLUMN_ID, name: "Toolwright" },
    ...competitors.map((c) => ({ id: c.id, name: c.name, href: `/compare/${c.id}` })),
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <JsonLd
        data={[
          webPageLd({ name: "How Toolwright compares with other online tools", description: DESCRIPTION, path: "/compare" }),
          breadcrumbLd([
            { name: "Home", path: "/" },
            { name: "Compare", path: "/compare" },
          ]),
          faqLd(COMPARE_FAQ),
        ]}
      />

      <nav aria-label="Breadcrumb" className="label-plate flex items-center gap-2">
        <Link href="/" className="tap-area hover:bg-marker hover:text-marker-foreground">
          Home
        </Link>
        <span aria-hidden>/</span>
        <span aria-current="page" className="text-foreground">
          Compare
        </span>
      </nav>

      <header className="mt-6 border-b-2 border-foreground pb-8">
        <p className="label-plate mb-3">Sourced comparison</p>
        <h1 className="font-display text-[clamp(2rem,5vw,3.8rem)] font-extrabold leading-[0.98] tracking-[-0.03em]">
          How Toolwright compares with other online tools
        </h1>
        <p className="mt-6 max-w-[66ch] text-lg leading-relaxed">
          Toolwright runs every PDF, image and developer tool inside your browser tab, with no accounts, no watermarks and
          no file upload. Server-based services such as iLovePDF, Smallpdf, Adobe Acrobat online, PDF24 and TinyPNG
          process web uploads on their own infrastructure and often add desktop apps, plugins or cloud integrations. Every
          cell below rests on a linked source and a checked date.
        </p>
      </header>

      <section aria-labelledby="comparison-table" className="mt-12">
        <h2 id="comparison-table" className="font-display text-3xl font-extrabold tracking-tight">
          Side-by-side facts
        </h2>
        <p className="mt-2 max-w-[66ch] text-base text-muted-foreground">
          Facts only, taken directly from each service&rsquo;s own published pages. Where a page does not state a detail,
          the cell says so plainly. Uploading a file to a server is a design choice, not proof of misuse.
        </p>

        <ComparisonTable
          ariaLabel="Side-by-side comparison of Toolwright with iLovePDF, Smallpdf, Adobe Acrobat online, PDF24 and TinyPNG"
          columns={columns}
          rows={rows}
          sourceIndex={sourceIndex}
        />
      </section>

      <section aria-labelledby="one-to-one" className="mt-16 max-w-4xl">
        <h2 id="one-to-one" className="font-display text-3xl font-extrabold tracking-tight">
          One-to-one comparisons
        </h2>
        <p className="mt-2 text-base text-muted-foreground">
          Open a dedicated comparison page for a closer look at each service, where it is the better choice and the
          matching local tools on Toolwright.
        </p>
        <ol className="mt-6 border-t border-foreground">
          {competitors.map((comp, i) => (
            <li key={comp.id} className="flex items-baseline gap-5 border-b border-border py-4">
              <span aria-hidden className="font-mono text-sm tabular-nums text-muted-foreground">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h3 className="font-display text-xl font-bold">
                    <Link
                      href={`/compare/${comp.id}`}
                      className="underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground"
                    >
                      Toolwright vs {comp.name}
                    </Link>
                  </h3>
                  <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
                    {comp.kind === "pdf" ? "PDF tools" : "Image tools"}
                  </span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{comp.seoDescription}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="where-others-stand-out" className="mt-16 max-w-3xl">
        <h2 id="where-others-stand-out" className="font-display text-3xl font-extrabold tracking-tight">
          Where other services stand out
        </h2>
        <p className="mt-2 text-base text-muted-foreground">
          Browser-only tools are not the right fit for every job. Each service in this table offers features Toolwright
          does not.
        </p>
        <ol className="mt-6 border-t border-foreground">
          {competitors.map((comp, i) => {
            const refNum = sourceIndex.get(comp.strengths.sourceUrl);
            return (
              <li key={comp.id} className="flex items-baseline gap-5 border-b border-border py-4">
                <span aria-hidden className="font-mono text-sm tabular-nums text-muted-foreground">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-xl font-bold">
                    <Link
                      href={`/compare/${comp.id}`}
                      className="hover:bg-marker hover:text-marker-foreground"
                    >
                      {comp.name}
                    </Link>
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {comp.strengths.text}{" "}
                    {refNum ? (
                      <a href={`#source-${refNum}`} className="font-mono text-xs text-primary underline underline-offset-2">
                        [{refNum}]
                      </a>
                    ) : null}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section aria-labelledby="how-we-checked" className="mt-16 max-w-3xl">
        <h2 id="how-we-checked" className="font-display text-3xl font-extrabold tracking-tight">
          How we checked
        </h2>
        <p className="mt-2 text-base leading-relaxed text-muted-foreground">
          Every statement in the table was read from the linked source page on the date shown. You can also test any
          online tool yourself in 60 seconds using our guide on{" "}
          <Link href="/guides/does-this-tool-upload-my-files" className="font-semibold text-foreground underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground">
            how to tell whether an online tool uploads your files
          </Link>
          .
        </p>
        <ol className="mt-6 border-t border-foreground">
          {sources.map((src, i) => {
            const num = i + 1;
            const external = src.url.startsWith("https://");
            return (
              <li key={src.url} id={`source-${num}`} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-border py-3 text-sm">
                <span className="font-mono text-xs tabular-nums text-muted-foreground">[{num}]</span>
                {external ? (
                  <a href={src.url} target="_blank" rel="noopener noreferrer" className="font-medium text-foreground underline underline-offset-2 hover:bg-marker hover:text-marker-foreground">
                    {src.label} <span aria-hidden>↗</span>
                  </a>
                ) : (
                  <Link href={src.url} className="font-medium text-foreground underline underline-offset-2 hover:bg-marker hover:text-marker-foreground">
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

      <section aria-labelledby="compare-faq" className="mt-16 max-w-3xl">
        <h2 id="compare-faq" className="font-display text-3xl font-extrabold tracking-tight">
          Frequently asked questions
        </h2>
        <div className="mt-6">
          <FaqList items={COMPARE_FAQ} />
        </div>
      </section>
    </div>
  );
}

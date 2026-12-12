import type { Metadata } from "next";
import Link from "next/link";
import { COMPARE_FAQ, COMPARISON_DATA, TOOLWRIGHT_COLUMN_ID, claimFor, uniqueSources } from "../../content/comparisons";
import { FaqList } from "../../components/faq-list";
import { JsonLd } from "../../components/json-ld";
import { pageMetadata } from "../../lib/seo";
import { breadcrumbLd, faqLd, webPageLd } from "../../lib/structured-data";

const TITLE = "Compare Online PDF and Image Tools";
const DESCRIPTION =
  "A sourced, dated table comparing Toolwright's browser-only PDF and image tools with server-based services on privacy, limits and offline use.";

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
    { id: TOOLWRIGHT_COLUMN_ID, name: "Toolwright", site: null as string | null },
    ...competitors.map((c) => ({ id: c.id, name: c.name, site: c.site })),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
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
        <Link href="/" className="hover:bg-marker hover:text-marker-foreground">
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
          no file upload. Server-based services such as iLovePDF and TinyPNG process files on their own infrastructure and
          often add desktop apps, plugins or cloud integrations. Every cell below rests on a linked source and a checked
          date.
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

        <div className="mt-6 overflow-x-auto border border-foreground bg-card">
          <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-foreground bg-muted">
                <th scope="col" className="w-48 border-r border-border px-4 py-3 font-mono text-xs uppercase tracking-wider text-foreground">
                  Check
                </th>
                {columns.map((col) => (
                  <th key={col.id} scope="col" className="border-r border-border px-4 py-3 font-display text-base font-bold last:border-r-0">
                    {col.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.id} className="border-b border-border last:border-b-0">
                  <th scope="row" className="border-r border-border px-4 py-3.5 align-top font-semibold text-foreground">
                    <span className="mr-2 font-mono text-xs text-muted-foreground">{String(index + 1).padStart(2, "0")}</span>
                    {row.label}
                  </th>
                  {columns.map((col) => {
                    const claim = claimFor(COMPARISON_DATA, col.id, row.id);
                    const refNum = claim ? sourceIndex.get(claim.sourceUrl) : undefined;
                    return (
                      <td key={col.id} className="border-r border-border px-4 py-3.5 align-top leading-relaxed last:border-r-0">
                        {claim ? (
                          <>
                            <span>{claim.text}</span>
                            {refNum ? (
                              <>
                                {" "}
                                <a
                                  href={`#source-${refNum}`}
                                  className="font-mono text-xs text-primary underline underline-offset-2 hover:bg-marker hover:text-marker-foreground"
                                  aria-label={`Source ${refNum} for ${col.name}, ${row.label}`}
                                >
                                  [{refNum}]
                                </a>
                              </>
                            ) : null}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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
                  <h3 className="font-display text-xl font-bold">{comp.name}</h3>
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

import Link from "next/link";
import type { CategoryId } from "@toolwright/tools";
import {
  COMPACT_ROW_IDS,
  COMPARISON_DATA,
  TOOLWRIGHT_COLUMN_ID,
  competitorsByKind,
  uniqueSources,
  type CompetitorKind,
} from "../content/comparisons";
import { ComparisonTable } from "./comparison-table";

const CATEGORY_TO_KIND: Partial<Record<CategoryId, CompetitorKind>> = {
  pdf: "pdf",
  image: "image",
};

const MAX_COMPETITORS = 2;

export function ComparisonBlock({ category }: { category: CategoryId }) {
  const kind = CATEGORY_TO_KIND[category];
  if (!kind) return null;

  const matched = competitorsByKind(kind).slice(0, MAX_COMPETITORS);
  if (matched.length === 0) return null;

  const rowSet = new Set<string>(COMPACT_ROW_IDS);
  const rows = COMPARISON_DATA.rows.filter((r) => rowSet.has(r.id));
  const competitorIds = matched.map((c) => c.id);
  const sources = uniqueSources(COMPARISON_DATA, { competitorIds, rowIds: COMPACT_ROW_IDS });
  const sourceIndex = new Map(sources.map((s, i) => [s.url, i + 1]));
  const latestChecked = sources.map((s) => s.checked).sort().at(-1) ?? "";

  const columns = [
    { id: TOOLWRIGHT_COLUMN_ID, name: "Toolwright" },
    ...matched.map((c) => ({ id: c.id, name: c.name, href: `/compare/${c.id}` })),
  ];

  return (
    <section aria-labelledby="how-this-compares">
      <h2 id="how-this-compares" className="font-display text-3xl font-extrabold tracking-tight">
        How this compares
      </h2>
      <p className="mt-2 max-w-[62ch] text-base text-muted-foreground">
        Key differences between running this job locally in your browser and uploading to a server-based service.
      </p>

      <ComparisonTable
        ariaLabel={`Compact comparison of Toolwright with ${matched.map((c) => c.name).join(" and ")}`}
        columns={columns}
        rows={rows}
        sourceIndex={sourceIndex}
        directSourceLinks
        compact
      />

      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        From each service&rsquo;s own website, checked {latestChecked}:{" "}
        {sources.map((src, i) => {
          const num = i + 1;
          const external = src.url.startsWith("https://");
          return (
            <span key={src.url}>
              {i > 0 ? " · " : null}
              <span className="font-mono">[{num}]</span>{" "}
              {external ? (
                <a
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground underline underline-offset-2 hover:bg-marker hover:text-marker-foreground"
                >
                  {src.label}
                </a>
              ) : (
                <Link
                  href={src.url}
                  className="text-foreground underline underline-offset-2 hover:bg-marker hover:text-marker-foreground"
                >
                  {src.label}
                </Link>
              )}
            </span>
          );
        })}
        .
      </p>

      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-5 text-sm">
        {matched.map((comp) => (
          <Link
            key={comp.id}
            href={`/compare/${comp.id}`}
            className="tap-area font-semibold text-foreground underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground"
          >
            Full Toolwright vs {comp.name} comparison
          </Link>
        ))}
        <Link
          href="/compare"
          className="tap-area text-muted-foreground underline underline-offset-4 hover:bg-marker hover:text-marker-foreground"
        >
          Compare all services
        </Link>
      </p>
    </section>
  );
}

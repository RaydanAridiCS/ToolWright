import Link from "next/link";
import { ArrowUpRight, Check, HelpCircle, Minus } from "lucide-react";
import {
  COMPARISON_DATA,
  TOOLWRIGHT_COLUMN_ID,
  claimFor,
  type ComparisonData,
  type ComparisonRow,
  type ComparisonVerdict,
} from "../content/comparisons";

export interface ComparisonColumn {
  id: string;
  name: string;
  href?: string;
}

interface VerdictStyle {
  stamp: string;
  cellAccent: string;
  label: string;
}

const VERDICT_STYLES: Record<ComparisonVerdict, VerdictStyle> = {
  advantage: {
    stamp: "border-success text-success bg-card",
    cellAccent: "border-l-4 border-l-success",
    label: "Local / no cap / open",
  },
  mixed: {
    stamp: "border-warning text-warning bg-card",
    cellAccent: "border-l-4 border-l-warning",
    label: "Hybrid / conditional / ads",
  },
  limited: {
    stamp: "border-danger text-danger bg-card",
    cellAccent: "border-l-4 border-l-danger",
    label: "Server upload / cap applies",
  },
  neutral: {
    stamp: "border-border text-muted-foreground bg-card",
    cellAccent: "border-l-4 border-l-border",
    label: "Not stated on site",
  },
};

function VerdictIcon({ verdict }: { verdict: ComparisonVerdict }) {
  const cls = "h-3 w-3 shrink-0";
  if (verdict === "advantage") return <Check className={cls} aria-hidden />;
  if (verdict === "mixed") return <Minus className={cls} aria-hidden />;
  if (verdict === "limited") return <ArrowUpRight className={cls} aria-hidden />;
  return <HelpCircle className={cls} aria-hidden />;
}

export function ComparisonLegend({ className = "" }: { className?: string }) {
  const order: ComparisonVerdict[] = ["advantage", "mixed", "limited", "neutral"];
  return (
    <ul aria-label="Color key" className={`flex flex-wrap gap-2 ${className}`.trim()}>
      {order.map((v) => {
        const style = VERDICT_STYLES[v];
        return (
          <li
            key={v}
            className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide ${style.stamp}`}
          >
            <VerdictIcon verdict={v} />
            <span>{style.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function ComparisonTally({
  competitorId,
  competitorName,
  data = COMPARISON_DATA,
}: {
  competitorId: string;
  competitorName: string;
  data?: ComparisonData;
}) {
  const count = (colId: string) => {
    const counts: Record<ComparisonVerdict, number> = { advantage: 0, mixed: 0, limited: 0, neutral: 0 };
    for (const row of data.rows) {
      const claim = claimFor(data, colId, row.id);
      if (claim) counts[claim.verdict]++;
    }
    return counts;
  };

  const tw = count(TOOLWRIGHT_COLUMN_ID);
  const comp = count(competitorId);
  const total = data.rows.length;

  const entries: { title: string; marker?: string; counts: Record<ComparisonVerdict, number> }[] = [
    { title: "Toolwright", marker: "Local", counts: tw },
    { title: competitorName, counts: comp },
  ];

  return (
    <div className="mt-8 grid border border-foreground bg-card sm:grid-cols-2">
      {entries.map((entry, idx) => (
        <div
          key={entry.title}
          className={`p-4 ${idx === 0 ? "border-b border-foreground sm:border-b-0 sm:border-r" : ""}`}
        >
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-lg font-bold text-foreground">{entry.title}</p>
            {entry.marker ? (
              <span className="bg-marker px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-marker-foreground">
                {entry.marker}
              </span>
            ) : (
              <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                {total} checks
              </span>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(["advantage", "mixed", "limited", "neutral"] as const).map((v) => {
              const n = entry.counts[v];
              if (n === 0) return null;
              const style = VERDICT_STYLES[v];
              return (
                <span
                  key={v}
                  className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${style.stamp}`}
                >
                  <VerdictIcon verdict={v} />
                  <span>
                    {n}/{total} {style.label.toLowerCase()}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export interface ComparisonTableProps {
  columns: ComparisonColumn[];
  rows: readonly ComparisonRow[];
  sourceIndex: Map<string, number>;
  ariaLabel: string;
  data?: ComparisonData;
  /** When true, source citations link directly to the URL instead of #source-N anchors on the page. */
  directSourceLinks?: boolean;
  /** Compact density for tool pages. */
  compact?: boolean;
  showLegend?: boolean;
  minWidthClass?: string;
}

export function ComparisonTable({
  columns,
  rows,
  sourceIndex,
  ariaLabel,
  data = COMPARISON_DATA,
  directSourceLinks = false,
  compact = false,
  showLegend = true,
  minWidthClass,
}: ComparisonTableProps) {
  const defaultMinWidth = columns.length > 3 ? "min-w-[58rem]" : columns.length === 3 ? "min-w-[40rem]" : "min-w-[32rem]";
  const cellPad = compact ? "px-3.5 py-3" : "px-4 py-3.5";

  return (
    <div>
      {showLegend ? <ComparisonLegend className="mt-5" /> : null}
      <div
        tabIndex={0}
        role="region"
        aria-label={ariaLabel}
        className="mt-4 overflow-x-auto border border-foreground bg-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      >
        <table className={`w-full ${minWidthClass ?? defaultMinWidth} border-collapse text-left text-sm`}>
          <thead>
            <tr className="border-b-2 border-foreground bg-muted">
              <th
                scope="col"
                className={`w-44 border-r border-border ${cellPad} font-mono text-xs uppercase tracking-wider text-foreground`}
              >
                Check
              </th>
              {columns.map((col) => {
                const isToolwright = col.id === TOOLWRIGHT_COLUMN_ID;
                return (
                  <th
                    key={col.id}
                    scope="col"
                    className={`border-r border-border ${cellPad} font-display text-base font-bold text-foreground last:border-r-0 ${
                      isToolwright ? "border-t-4 border-t-success" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      {col.href ? (
                        <Link
                          href={col.href}
                          className="tap-area underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground"
                        >
                          {col.name}
                        </Link>
                      ) : (
                        <span>{col.name}</span>
                      )}
                      {isToolwright ? (
                        <span className="bg-marker px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-marker-foreground">
                          Local
                        </span>
                      ) : null}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.id} className="border-b border-border last:border-b-0">
                <th
                  scope="row"
                  className={`border-r border-border ${cellPad} align-top font-semibold text-foreground`}
                >
                  <span className="mr-2 font-mono text-xs tabular-nums text-muted-foreground">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  {row.label}
                </th>
                {columns.map((col) => {
                  const claim = claimFor(data, col.id, row.id);
                  const refNum = claim ? sourceIndex.get(claim.sourceUrl) : undefined;
                  const style = claim ? VERDICT_STYLES[claim.verdict] : VERDICT_STYLES.neutral;
                  const external = claim ? claim.sourceUrl.startsWith("https://") : false;

                  return (
                    <td
                      key={col.id}
                      className={`border-r border-border ${style.cellAccent} ${cellPad} align-top leading-relaxed text-foreground last:border-r-0`}
                    >
                      {claim ? (
                        <div className="flex flex-col gap-1.5">
                          <div>
                            <span
                              className={`inline-flex items-center gap-1 border px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wide ${style.stamp}`}
                            >
                              <VerdictIcon verdict={claim.verdict} />
                              <span>{claim.tag}</span>
                            </span>
                          </div>
                          <p className="text-sm leading-relaxed">
                            <span>{claim.text}</span>
                            {refNum ? (
                              <>
                                {" "}
                                {directSourceLinks ? (
                                  external ? (
                                    <a
                                      href={claim.sourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-mono text-xs text-primary underline underline-offset-2 hover:bg-marker hover:text-marker-foreground"
                                      aria-label={`Source ${refNum} for ${col.name}, ${row.label}`}
                                    >
                                      [{refNum}]
                                    </a>
                                  ) : (
                                    <Link
                                      href={claim.sourceUrl}
                                      className="font-mono text-xs text-primary underline underline-offset-2 hover:bg-marker hover:text-marker-foreground"
                                      aria-label={`Source ${refNum} for ${col.name}, ${row.label}`}
                                    >
                                      [{refNum}]
                                    </Link>
                                  )
                                ) : (
                                  <a
                                    href={`#source-${refNum}`}
                                    className="font-mono text-xs text-primary underline underline-offset-2 hover:bg-marker hover:text-marker-foreground"
                                    aria-label={`Source ${refNum} for ${col.name}, ${row.label}`}
                                  >
                                    [{refNum}]
                                  </a>
                                )}
                              </>
                            ) : null}
                          </p>
                        </div>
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
    </div>
  );
}

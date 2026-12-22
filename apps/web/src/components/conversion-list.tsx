import Link from "next/link";

export interface ConversionLink {
  href: string;
  name: string;
  tagline: string;
}

/** Numbered ledger rows that link to conversion pages, each with one line about it. */
export function ConversionList({ items }: { items: readonly ConversionLink[] }) {
  return (
    <ol className="mt-6 border-t border-foreground">
      {items.map((item, i) => (
        <li key={item.href} className="flex items-baseline gap-5 border-b border-border py-3.5">
          <span aria-hidden className="font-mono text-sm tabular-nums text-muted-foreground">
            {String(i + 1).padStart(2, "0")}
          </span>
          <div className="min-w-0 flex-1">
            <Link href={item.href} className="tap-area inline-block text-lg font-semibold underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground">
              {item.name}
            </Link>
            <p className="mt-1 text-sm text-muted-foreground">{item.tagline}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** The link to a /convert page, from its data. */
export const conversionLink = (pair: { slug: string; name: string; tagline: string }): ConversionLink => ({ href: `/convert/${pair.slug}`, name: pair.name, tagline: pair.tagline });

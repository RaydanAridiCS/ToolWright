import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CATEGORIES, CATEGORY_BY_ID, CATEGORY_CONTENT, IMAGE_PAIRS, getTool, isCategoryId, toolsByCategory, type ToolMeta } from "@toolwright/tools";
import { GUIDES } from "../../../content/guides";
import { competitorsByKind } from "../../../content/comparisons";
import { FaqList } from "../../../components/faq-list";
import { JsonLd } from "../../../components/json-ld";
import { Ledger } from "../../../components/ledger";
import { pageMetadata } from "../../../lib/seo";
import { breadcrumbLd, categoryLd, faqLd } from "../../../lib/structured-data";

interface Props {
  params: Promise<{ category: string }>;
}

export function generateStaticParams() {
  return CATEGORIES.map((c) => ({ category: c.id }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category } = await params;
  if (!isCategoryId(category)) return {};
  const content = CATEGORY_CONTENT[category];
  return pageMetadata({ title: content.seoTitle, description: content.seoDescription, path: `/category/${category}` });
}

export default async function CategoryPage({ params }: Props) {
  const { category } = await params;
  if (!isCategoryId(category)) notFound();
  const c = CATEGORY_BY_ID[category];
  const content = CATEGORY_CONTENT[category];
  const list = toolsByCategory(category);
  const drawerNo = String(CATEGORIES.findIndex((x) => x.id === c.id) + 1).padStart(2, "0");

  const startHere = content.mostUsed
    .map((slug) => getTool(slug))
    .filter((t): t is ToolMeta => Boolean(t) && t?.category === category);

  const categorySlugs = new Set(list.map((t) => t.slug));
  const guides = GUIDES.filter((g) => g.tools.some((slug) => categorySlugs.has(slug)));
  const comparisons = category === "pdf" || category === "image" ? competitorsByKind(category) : [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <JsonLd
        data={[
          categoryLd(c, list),
          breadcrumbLd([
            { name: "Home", path: "/" },
            { name: "Tools", path: "/tools" },
            { name: c.name, path: `/category/${c.id}` },
          ]),
          faqLd(content.faq),
        ]}
      />
      <nav aria-label="Breadcrumb" className="label-plate flex items-center gap-2">
        <Link href="/tools" className="hover:bg-marker hover:text-marker-foreground">
          Tools
        </Link>
        <span aria-hidden>/</span>
        <span aria-current="page" className="text-foreground">
          {c.name}
        </span>
      </nav>

      <header className="mt-6 flex flex-wrap items-end justify-between gap-6 border-b-2 border-foreground pb-8">
        <div>
          <p className="label-plate mb-3">Drawer {drawerNo}</p>
          <h1 className="font-display text-[clamp(2.2rem,5.2vw,4.4rem)] font-extrabold leading-[0.95] tracking-[-0.03em]">{content.h1}</h1>
          <div className="mt-6 flex max-w-[62ch] flex-col gap-4 text-lg leading-relaxed">
            {content.intro.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
        </div>
        <p className="font-display text-[clamp(4rem,10vw,8rem)] font-extrabold leading-none tabular-nums text-primary" aria-label={`${list.length} tools`}>
          {String(list.length).padStart(2, "0")}
        </p>
      </header>

      <section aria-labelledby="start-here" className="mt-12">
        <h2 id="start-here" className="font-display text-3xl font-extrabold tracking-tight">
          Start here
        </h2>
        <p className="mt-2 max-w-[62ch] text-base text-muted-foreground">
          Our editorial picks for common jobs in {c.name}.
        </p>
        <Ledger tools={startHere} sequential compact showCategory={false} className="mt-5" />
      </section>

      <section aria-labelledby="all-category-tools" className="mt-16">
        <h2 id="all-category-tools" className="font-display text-3xl font-extrabold tracking-tight">
          The {list.length} tools in {c.name}
        </h2>
        <Ledger tools={list} sequential={false} glyphs className="mt-5" />
      </section>

      {category === "image" ? (
        <section aria-labelledby="common-conversions" className="mt-16 max-w-3xl">
          <h2 id="common-conversions" className="font-display text-3xl font-extrabold tracking-tight">
            Common format conversions
          </h2>
          <ol className="mt-6 border-t border-foreground">
            {IMAGE_PAIRS.map((p, i) => (
              <li key={p.slug} className="flex items-baseline gap-5 border-b border-border py-3.5">
                <span aria-hidden className="font-mono text-sm tabular-nums text-muted-foreground">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <Link href={`/convert/${p.slug}`} className="text-lg font-semibold underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground">
                    {p.name}
                  </Link>
                  <p className="mt-1 text-sm text-muted-foreground">{p.tagline}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <section aria-labelledby="category-guides" className="mt-16 max-w-3xl">
        <h2 id="category-guides" className="font-display text-3xl font-extrabold tracking-tight">
          Guides for this category
        </h2>
        {guides.length > 0 ? (
          <ol className="mt-6 border-t border-foreground">
            {guides.map((g, i) => (
              <li key={g.slug} className="flex items-baseline gap-5 border-b border-border py-3.5">
                <span aria-hidden className="font-mono text-sm tabular-nums text-muted-foreground">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <Link href={`/guides/${g.slug}`} className="text-lg font-semibold underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground">
                    {g.h1}
                  </Link>
                  <p className="mt-1 text-sm text-muted-foreground">{g.seoDescription}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-4 border-t border-foreground pt-4 text-base text-muted-foreground">
            No guide is dedicated to {c.name} yet. You can read{" "}
            <Link href="/guides/does-this-tool-upload-my-files" className="font-semibold text-foreground underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground">
              how to tell whether an online tool uploads your files
            </Link>{" "}
            or browse{" "}
            <Link href="/guides" className="font-semibold text-foreground underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground">
              all guides
            </Link>
            .
          </p>
        )}
      </section>

      <section aria-labelledby="category-faq" className="mt-16 max-w-3xl">
        <h2 id="category-faq" className="font-display text-3xl font-extrabold tracking-tight">
          Frequently asked questions
        </h2>
        <div className="mt-6">
          <FaqList items={content.faq} />
        </div>
      </section>

      {comparisons.length > 0 ? (
        <section aria-labelledby="category-comparisons" className="mt-16 max-w-3xl">
          <h2 id="category-comparisons" className="font-display text-3xl font-extrabold tracking-tight">
            {category === "pdf" ? "Compare PDF tools" : "Compare image tools"}
          </h2>
          <p className="mt-2 text-base text-muted-foreground">
            Sourced, dated comparisons between Toolwright&rsquo;s browser-only tools and server-based services.
          </p>
          <ol className="mt-6 border-t border-foreground">
            {comparisons.map((comp, i) => (
              <li key={comp.id} className="flex items-baseline gap-5 border-b border-border py-3.5">
                <span aria-hidden className="font-mono text-sm tabular-nums text-muted-foreground">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/compare/${comp.id}`}
                    className="text-lg font-semibold underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground"
                  >
                    Toolwright vs {comp.name}
                  </Link>
                  <p className="mt-1 text-sm text-muted-foreground">{comp.seoDescription}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm">
            <Link
              href="/compare"
              className="font-semibold text-foreground underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground"
            >
              See all services side by side
            </Link>
          </p>
        </section>
      ) : null}

      <nav aria-label="Other drawers" className="mt-16">
        <h2 className="label-plate mb-3 text-foreground">Other drawers</h2>
        <ul className="flex flex-wrap gap-x-6 gap-y-2 border-t border-foreground pt-4">
          {CATEGORIES.filter((x) => x.id !== c.id).map((x) => (
            <li key={x.id}>
              <Link href={`/category/${x.id}`} className="font-display text-xl font-bold hover:bg-marker hover:text-marker-foreground">
                {x.name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import type { MdBlock, MdInline } from "@toolwright/core/markdown-document";
import { JsonLd } from "../../components/json-ld";
import { getChangelogLastModified, getChangelogReleases } from "../../lib/changelog";
import { pageMetadata } from "../../lib/seo";
import { breadcrumbLd, webPageLd } from "../../lib/structured-data";

export const dynamic = "force-static";

const DESCRIPTION =
  "New tools, fixes and improvements shipped to Toolwright, read directly from CHANGELOG.md. Follow updates without an account via the Atom feed.";

export const metadata: Metadata = pageMetadata({
  title: "Changelog: New Tools and Releases",
  description: DESCRIPTION,
  path: "/changelog",
});

const linkClass = "font-semibold underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground";

function RenderInlines({ runs }: { runs: readonly MdInline[] }) {
  return (
    <>
      {runs.map((run, i) => {
        let node: React.ReactNode = run.text;
        if (run.code) {
          node = <code className="border border-border bg-muted px-1 py-0.5 font-mono text-[0.88em]">{node}</code>;
        }
        if (run.bold) node = <strong className="font-semibold text-foreground">{node}</strong>;
        if (run.italic) node = <em>{node}</em>;
        if (run.strike) node = <s>{node}</s>;
        if (run.href) {
          if (run.href.startsWith("/")) {
            node = (
              <Link href={run.href} className={linkClass}>
                {node}
              </Link>
            );
          } else {
            node = (
              <a href={run.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                {node}
              </a>
            );
          }
        }
        return (
          <Fragment key={i}>
            {node}
            {run.br ? <br /> : null}
          </Fragment>
        );
      })}
    </>
  );
}

function RenderBlocks({ blocks }: { blocks: readonly MdBlock[] }) {
  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block, i) => {
        switch (block.kind) {
          case "paragraph":
            return (
              <p key={i} className="max-w-[70ch] text-base leading-relaxed text-muted-foreground">
                <RenderInlines runs={block.inlines} />
              </p>
            );
          case "list": {
            const ListTag = block.ordered ? "ol" : "ul";
            return (
              <ListTag
                key={i}
                className={block.ordered ? "max-w-[70ch] list-decimal space-y-2 pl-6 text-base leading-relaxed text-muted-foreground" : "max-w-[70ch] list-disc space-y-2 pl-6 text-base leading-relaxed text-muted-foreground"}
              >
                {block.items.map((item, idx) => (
                  <li key={idx}>
                    <RenderBlocks blocks={item.blocks} />
                  </li>
                ))}
              </ListTag>
            );
          }
          case "code":
            return (
              <pre key={i} tabIndex={0} className="max-w-[70ch] overflow-x-auto border border-border bg-muted p-3 font-mono text-xs">
                <code>{block.text}</code>
              </pre>
            );
          case "quote":
            return (
              <blockquote key={i} className="max-w-[70ch] border-l-4 border-primary pl-4">
                <RenderBlocks blocks={block.blocks} />
              </blockquote>
            );
          case "heading":
            return (
              <p key={i} className="font-display text-lg font-bold text-foreground">
                <RenderInlines runs={block.inlines} />
              </p>
            );
          case "rule":
            return <hr key={i} className="border-border" />;
          default:
            return null;
        }
      })}
    </div>
  );
}

const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default function ChangelogPage() {
  const releases = getChangelogReleases();
  const lastUpdated = getChangelogLastModified();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
      <JsonLd
        data={[
          webPageLd({ name: "Changelog", description: DESCRIPTION, path: "/changelog" }),
          breadcrumbLd([
            { name: "Home", path: "/" },
            { name: "Changelog", path: "/changelog" },
          ]),
        ]}
      />

      <nav aria-label="Breadcrumb" className="label-plate flex items-center gap-2">
        <Link href="/" className="tap-area hover:bg-marker hover:text-marker-foreground">
          Home
        </Link>
        <span aria-hidden>/</span>
        <span aria-current="page" className="text-foreground">
          Changelog
        </span>
      </nav>

      <header className="mt-6 max-w-4xl border-b-2 border-foreground pb-8">
        <p className="label-plate mb-3">Workshop log</p>
        <h1 className="font-display text-[clamp(2.2rem,5.2vw,4.4rem)] font-extrabold leading-[0.95] tracking-[-0.03em]">
          Changelog
        </h1>
        <p className="mt-5 max-w-[64ch] text-lg leading-relaxed">
          Every new tool, fix and change recorded in the repository. Follow releases and guides in your reader via the{" "}
          <a href="/feed.xml" className={linkClass}>
            Atom feed
          </a>{" "}
          without an account or email list.
        </p>
        <p className="label-plate mt-5 normal-case tracking-normal">
          Last updated <time dateTime={lastUpdated}>{formatDate(lastUpdated)}</time>
        </p>
      </header>

      <div className="mt-12 flex flex-col gap-16">
        {releases.map((release) => (
          <section key={release.id} id={release.id} aria-labelledby={`release-${release.id}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-4 border-b-2 border-foreground pb-3">
              <h2 id={`release-${release.id}`} className="font-display text-3xl font-extrabold tracking-tight">
                {release.heading}
              </h2>
              <p className="label-plate text-foreground">
                {release.date ? <time dateTime={release.date}>{formatDate(release.date)}</time> : release.version === "Unreleased" ? `Updated ${formatDate(lastUpdated)}` : "Initial release"}
              </p>
            </div>

            {release.blocks.length > 0 ? (
              <div className="mt-6">
                <RenderBlocks blocks={release.blocks} />
              </div>
            ) : null}

            {release.sections.length > 0 ? (
              <ol className="mt-2">
                {release.sections.map((section, idx) => (
                  <li key={section.id} id={section.id} className="grid gap-4 border-b border-border py-6 md:grid-cols-[4rem_1fr]">
                    <span aria-hidden className="font-mono text-sm tabular-nums text-muted-foreground">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-display text-2xl font-bold tracking-tight text-foreground">{section.heading}</h3>
                      <div className="mt-3">
                        <RenderBlocks blocks={section.blocks} />
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>
        ))}
      </div>
    </div>
  );
}

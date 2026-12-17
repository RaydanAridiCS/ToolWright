import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@toolwright/ui";
import { SearchButton } from "../components/command-palette";
import { pageMetadata } from "../lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Page not found",
  description: "The link may be old, or the tool may have moved. Browse all Toolwright tools or request one.",
  path: "/not-found",
  image: { path: "/opengraph-image", alt: "Toolwright: Page not found" },
  noindex: true,
});

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-28 text-center">
      <p className="font-mono text-sm font-semibold text-primary">404</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">That page isn&rsquo;t in the workshop</h1>
      <p className="mt-3 text-muted-foreground">The link may be old, or the tool may have moved. Try searching, or browse everything we&rsquo;ve built.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link href="/tools" className={buttonClasses("primary", "lg")}>
          Browse all tools
        </Link>
        <SearchButton className={buttonClasses("outline", "lg")}>Search tools</SearchButton>
        <Link href="/requests" className={buttonClasses("outline", "lg")}>
          Request a tool
        </Link>
      </div>
      <p className="mt-6 text-sm text-muted-foreground">
        Followed a link on this site?{" "}
        <Link href="/contact" className="font-semibold text-foreground underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground">
          Tell us it is broken
        </Link>
      </p>
    </div>
  );
}

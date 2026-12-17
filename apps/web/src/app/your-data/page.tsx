import type { Metadata } from "next";
import Link from "next/link";
import { tools } from "@toolwright/tools";
import { YourData } from "../../components/your-data";
import { pageMetadata } from "../../lib/seo";

/** Shows what is stored in the visitor's own browser, so it has no place in a search result or in the sitemap. */
export const metadata: Metadata = pageMetadata({
  title: "Your Data in This Browser",
  description: "See everything Toolwright stored in this browser, delete any of it, or save it to a file and open it on another device. Nothing is sent.",
  path: "/your-data",
  image: { path: "/opengraph-image", alt: "Toolwright: Your Data in This Browser" },
  noindex: true,
});

export default function YourDataPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      <header className="mb-12 border-b-2 border-foreground pb-10">
        <h1 className="max-w-4xl font-display text-[clamp(2.6rem,6.4vw,5.2rem)] font-extrabold leading-[0.95] tracking-[-0.03em]">Your data in this browser</h1>
        <p className="mt-6 max-w-2xl text-xl leading-relaxed">
          This is all that Toolwright stores on your device. Look at it, delete it, or take it to another device. This page sends nothing.{" "}
          <Link href="/privacy" className="font-semibold underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground">
            How privacy works
          </Link>
        </p>
      </header>
      <YourData toolNames={Object.fromEntries(tools.map((t) => [t.slug, t.name]))} />
      <noscript>
        <p>This page needs JavaScript to read what your browser stores.</p>
      </noscript>
    </div>
  );
}

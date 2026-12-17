import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Plate, ReportLink, StatusLine } from "@toolwright/ui";
import { IMAGE_PAIRS, getImagePair } from "@toolwright/tools";
import { ImagePairLoader } from "../../../components/image-pair-loader";
import { JsonLd } from "../../../components/json-ld";
import { NetworkLedger } from "../../../components/network-ledger";
import { pageMetadata } from "../../../lib/seo";
import { breadcrumbLd, faqLd, howToLd, imagePairLd } from "../../../lib/structured-data";

interface Props {
  params: Promise<{ pair: string }>;
}

export function generateStaticParams() {
  return IMAGE_PAIRS.map((p) => ({ pair: p.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pair: slug } = await params;
  const pair = getImagePair(slug);
  if (!pair) return {};
  return pageMetadata({
    title: pair.seoTitle,
    description: pair.seoDescription,
    path: `/convert/${pair.slug}`,
    image: { path: `/convert/${pair.slug}/opengraph-image`, alt: `${pair.name} on Toolwright: ${pair.tagline}` },
  });
}

const crumb = "hover:bg-marker hover:text-marker-foreground";

export default async function ImagePairPage({ params }: Props) {
  const { pair: slug } = await params;
  const pair = getImagePair(slug);
  if (!pair) notFound();

  const otherPairs = pair.relatedPairs
    .map((s) => getImagePair(s))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const structured: Record<string, unknown>[] = [
    imagePairLd(pair),
    breadcrumbLd([
      { name: "Home", path: "/" },
      { name: "Image", path: "/category/image" },
      { name: "Image Converter", path: "/tools/image-converter" },
      { name: pair.name, path: `/convert/${pair.slug}` },
    ]),
    faqLd(pair.faq),
    howToLd(`How to convert ${pair.from.label} to ${pair.to.label}`, pair.howTo),
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <JsonLd data={structured} />

      <nav aria-label="Breadcrumb" className="label-plate flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link href="/tools" className={crumb}>
          Tools
        </Link>
        <span aria-hidden>/</span>
        <Link href="/category/image" className={crumb}>
          Image
        </Link>
        <span aria-hidden>/</span>
        <Link href="/tools/image-converter" className={crumb}>
          Image Converter
        </Link>
        <span aria-hidden>/</span>
        <span aria-current="page" className="text-foreground">
          {pair.name}
        </span>
      </nav>

      <header className="mt-6 max-w-4xl">
        <h1 data-tool-name={pair.name} className="font-display text-[clamp(2.4rem,5.6vw,4.6rem)] font-extrabold leading-[0.95] tracking-[-0.028em]">
          {pair.name}
        </h1>
        <p className="mt-5 max-w-[62ch] text-lg leading-relaxed">{pair.answer}</p>
      </header>

      <Plate
        aria-label={pair.name}
        label={`${pair.from.label} to ${pair.to.label} · Image Converter`}
        className="mt-10"
        footer={
          <StatusLine>
            <NetworkLedger />
            <span>Runs on this device</span>
            <span>Works offline once opened</span>
          </StatusLine>
        }
      >
        <ImagePairLoader
          initialFormat={pair.to.mime}
          accept={pair.from.accept}
          dropLabel={`Drop ${pair.from.label} images here, or click to browse`}
          dropHint={`Accepts ${pair.from.label} files (output preset to ${pair.to.label}). Images are processed on your device and never uploaded.`}
        />
        <noscript>
          <p className="p-4 text-sm">This tool needs JavaScript to run in your browser. Nothing is sent to a server.</p>
        </noscript>
      </Plate>
      <p className="mt-3 text-sm text-muted-foreground">
        Something wrong with this tool? <ReportLink>Report it</ReportLink>
      </p>

      <div className="mt-20">
        <div className="flex max-w-3xl flex-col gap-16">
          <section aria-labelledby="how-to">
            <h2 id="how-to" className="font-display text-3xl font-extrabold tracking-tight">
              How to convert {pair.from.label} to {pair.to.label}
            </h2>
            <ol className="mt-6 border-t border-foreground">
              {pair.howTo.map((step, i) => (
                <li key={step} className="flex items-baseline gap-5 border-b border-border py-4">
                  <span aria-hidden className="font-display text-5xl font-extrabold leading-none tabular-nums text-primary">
                    {i + 1}
                  </span>
                  <span className="text-lg">{step}</span>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="faq">
            <h2 id="faq" className="font-display text-3xl font-extrabold tracking-tight">
              Frequently asked questions
            </h2>
            <div className="mt-6 border-t border-foreground">
              {pair.faq.map((f) => (
                <details key={f.question} className="group border-b border-border py-4">
                  <summary className="flex cursor-pointer list-none items-baseline justify-between gap-6 text-lg font-semibold hover:bg-marker hover:text-marker-foreground [&::-webkit-details-marker]:hidden">
                    {f.question}
                    <span aria-hidden className="font-mono text-xl font-medium">
                      <span className="group-open:hidden">+</span>
                      <span className="hidden group-open:inline">–</span>
                    </span>
                  </summary>
                  <p className="mt-3 max-w-[62ch] text-muted-foreground">{f.answer}</p>
                </details>
              ))}
            </div>
          </section>

          <section aria-labelledby="other-conversions">
            <h2 id="other-conversions" className="font-display text-3xl font-extrabold tracking-tight">
              Other image conversions
            </h2>
            <ol className="mt-6 border-t border-foreground">
              {otherPairs.map((p, i) => (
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
              <li className="flex items-baseline gap-5 border-b border-border py-3.5">
                <span aria-hidden className="font-mono text-sm tabular-nums text-muted-foreground">
                  {String(otherPairs.length + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0 flex-1">
                  <Link href="/tools/image-converter" className="text-lg font-semibold underline decoration-2 underline-offset-4 hover:bg-marker hover:text-marker-foreground">
                    All formats in Image Converter
                  </Link>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Convert between JPEG, PNG, WebP, GIF, BMP and AVIF from one page.
                  </p>
                </div>
              </li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}

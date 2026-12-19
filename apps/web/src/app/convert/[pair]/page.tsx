import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getImagePair, getPdfSizePair, IMAGE_PAIRS, offlineSupport, PDF_SIZE_PAIRS, STATUS_NOTES, type ImagePair, type PdfSizePair } from "@toolwright/tools";
import { conversionLink } from "../../../components/conversion-list";
import { ConvertPage, convertHeading } from "../../../components/convert-page";
import { GuideBlocks } from "../../../components/guide-body";
import { ImagePairLoader } from "../../../components/image-pair-loader";
import { ToolLoader } from "../../../components/tool-loader";
import { settingsBlocks, sizesTable } from "../../../lib/pdf-size-tables";
import { pageMetadata } from "../../../lib/seo";
import { breadcrumbLd, convertPageLd, faqLd, howToLd } from "../../../lib/structured-data";

interface Props {
  params: Promise<{ pair: string }>;
}

export function generateStaticParams() {
  return [...IMAGE_PAIRS, ...PDF_SIZE_PAIRS].map((p) => ({ pair: p.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { pair: slug } = await params;
  const pair = getImagePair(slug) ?? getPdfSizePair(slug);
  if (!pair) return {};
  return pageMetadata({
    title: pair.seoTitle,
    description: pair.seoDescription,
    path: `/convert/${pair.slug}`,
    image: { path: `/convert/${pair.slug}/opengraph-image`, alt: `${pair.name} on Toolwright: ${pair.tagline}` },
  });
}

export default async function ConversionPage({ params }: Props) {
  const { pair: slug } = await params;
  const image = getImagePair(slug);
  if (image) return <ImagePairPage pair={image} />;
  const size = getPdfSizePair(slug);
  if (size) return <PdfSizePage pair={size} />;
  notFound();
}

function ImagePairPage({ pair }: { pair: ImagePair }) {
  const others = pair.relatedPairs.map((s) => getImagePair(s)).filter((p) => p !== undefined);
  const above = [
    { name: "Image", path: "/category/image" },
    { name: "Image Converter", path: "/tools/image-converter" },
  ];
  const howToHeading = `How to convert ${pair.from.label} to ${pair.to.label}`;
  return (
    <ConvertPage
      name={pair.name}
      answer={pair.answer}
      structured={[
        convertPageLd(pair, "image"),
        breadcrumbLd([{ name: "Home", path: "/" }, ...above, { name: pair.name, path: `/convert/${pair.slug}` }]),
        faqLd(pair.faq),
        howToLd(howToHeading, pair.howTo),
      ]}
      crumbs={[{ name: "Tools", path: "/tools" }, ...above]}
      plateLabel={`${pair.from.label} to ${pair.to.label} · Image Converter`}
      status={STATUS_NOTES[offlineSupport("image-converter")]}
      tool={
        <ImagePairLoader
          initialFormat={pair.to.mime}
          accept={pair.from.accept}
          dropLabel={`Drop ${pair.from.label} images here, or click to browse`}
          dropHint={`Accepts ${pair.from.label} files (output preset to ${pair.to.label}). Images are processed on your device and never uploaded.`}
        />
      }
      howToHeading={howToHeading}
      howTo={pair.howTo}
      faq={pair.faq}
      othersHeading="Other image conversions"
      others={[...others.map(conversionLink), { href: "/tools/image-converter", name: "All formats in Image Converter", tagline: "Convert between JPEG, PNG, WebP, GIF, BMP and AVIF from one page." }]}
    />
  );
}

function PdfSizePage({ pair }: { pair: PdfSizePair }) {
  const others = pair.relatedPairs.map((s) => getPdfSizePair(s)).filter((p) => p !== undefined);
  const above = [
    { name: "PDF", path: "/category/pdf" },
    { name: "Resize PDF Pages", path: "/tools/resize-pdf" },
  ];
  const subject = pair.name.replace(/ PDF Converter$| Converter$/, "");
  const howToHeading = pair.from ? `How to change a PDF from ${subject}` : "How to change a PDF to A4";
  return (
    <ConvertPage
      name={pair.name}
      answer={pair.answer}
      structured={[
        convertPageLd(pair, "pdf"),
        breadcrumbLd([{ name: "Home", path: "/" }, ...above, { name: pair.name, path: `/convert/${pair.slug}` }]),
        faqLd(pair.faq),
        howToLd(howToHeading, pair.howTo),
      ]}
      crumbs={[{ name: "Tools", path: "/tools" }, ...above]}
      plateLabel={`${subject} · Resize PDF Pages`}
      status={STATUS_NOTES[offlineSupport("resize-pdf")]}
      tool={<ToolLoader slug="resize-pdf" toolProps={{ initialPaper: pair.to }} />}
      howToHeading={howToHeading}
      howTo={pair.howTo}
      faq={pair.faq}
      othersHeading="Other paper sizes"
      others={[...others.map(conversionLink), { href: "/tools/resize-pdf", name: "All sizes in Resize PDF Pages", tagline: "A4, A3, A5, US Letter, US Legal, Tabloid or a size of your own, with a margin if you want one." }]}
    >
      <section aria-labelledby="details">
        <h2 id="details" className={convertHeading}>
          {pair.details.heading}
        </h2>
        <GuideBlocks blocks={[sizesTable(pair), ...pair.details.paragraphs.map((text) => ({ type: "p" as const, text }))]} />
      </section>

      <section aria-labelledby="settings">
        <h2 id="settings" className={convertHeading}>
          Fit, Fill or Keep size?
        </h2>
        <GuideBlocks blocks={[...settingsBlocks(pair), ...(pair.instead ? [{ type: "tool" as const, ...pair.instead }] : [])]} />
      </section>
    </ConvertPage>
  );
}

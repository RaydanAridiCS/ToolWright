import { IMAGE_PAIRS, getImagePair } from "@toolwright/tools";
import { renderOgCard } from "../../../lib/og-card";
import { OG_SIZE } from "../../../lib/seo";

export const alt = "Toolwright image conversion";
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamicParams = false;

export function generateStaticParams() {
  return IMAGE_PAIRS.map((p) => ({ pair: p.slug }));
}

export default async function OpenGraphImage({ params }: { params: Promise<{ pair: string }> }) {
  const { pair: slug } = await params;
  const pair = getImagePair(slug);
  return renderOgCard({
    name: pair?.name ?? "Image Converter",
    tagline: pair?.tagline ?? "Convert images in your browser with no upload.",
    caption: pair ? `IMAGE CONVERSION · ${pair.from.label} TO ${pair.to.label}` : "IMAGE CONVERSION",
  });
}

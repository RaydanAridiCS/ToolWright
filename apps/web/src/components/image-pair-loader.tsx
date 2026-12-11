"use client";

import { lazy, Suspense, useEffect, useState } from "react";
import type { ImageConverterProps } from "@toolwright/tools/image-converter";

const ImageConverter = lazy(() => import("@toolwright/tools/image-converter"));

function ConverterSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading converter">
      <div className="skeleton h-24 w-full" />
      <div className="skeleton h-32 w-full" />
    </div>
  );
}

export function ImagePairLoader(props: ImageConverterProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return <ConverterSkeleton />;
  return (
    <Suspense fallback={<ConverterSkeleton />}>
      <ImageConverter {...props} />
    </Suspense>
  );
}

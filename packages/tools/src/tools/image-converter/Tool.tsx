"use client";

import { ImageWorkbench, type ImageWorkbenchProps } from "../../shared/image-workbench";

export type ImageConverterProps = Omit<ImageWorkbenchProps, "mode">;

export default function Tool(props: ImageConverterProps = {}) {
  return <ImageWorkbench mode="convert" {...props} />;
}

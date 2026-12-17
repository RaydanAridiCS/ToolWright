/// <reference lib="webworker" />
/** Straightens photographed pages off the main thread. A page of 16 million pixels takes a few seconds on a phone. */
import { applyLook, packBits, straighten, suggestCorners, type Look, type Quad, type Raster } from "@toolwright/core/page-scan";
import type { Size } from "@toolwright/core/image-crop";

export type ScanRequest = { id: number } & (
  | { type: "suggest"; picture: Raster }
  /** With `pack`, a black and white page comes back as one bit for each pixel. */
  | { type: "straighten"; picture: Raster; quad: Quad; size: Size; look: Look; even: boolean; pack: boolean }
);

export type ScanReply = { id: number } & ({ type: "corners"; quad: Quad | null } | { type: "page"; picture: Raster } | { type: "bits"; data: Uint8Array } | { type: "error"; message: string });

const scope = self as unknown as { postMessage(message: ScanReply, transfer?: Transferable[]): void; onmessage: ((event: MessageEvent<ScanRequest>) => void) | null };

scope.onmessage = ({ data: request }) => {
  const { id } = request;
  try {
    if (request.type === "suggest") return scope.postMessage({ id, type: "corners", quad: suggestCorners(request.picture) });
    const page = straighten(request.picture, request.quad, request.size);
    applyLook(page, request.look, request.even);
    if (!request.pack) return scope.postMessage({ id, type: "page", picture: page }, [page.data.buffer]);
    const data = packBits(page);
    scope.postMessage({ id, type: "bits", data }, [data.buffer]);
  } catch (err) {
    scope.postMessage({ id, type: "error", message: err instanceof Error ? err.message : "The page could not be straightened." });
  }
};

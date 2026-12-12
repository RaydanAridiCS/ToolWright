/**
 * Dedicated HEIC decoder worker served at /heic/worker.js.
 * Loads the unmodified /heic/libheif.js and /heic/libheif.wasm on demand so WebAssembly
 * stays off every page and libheif-js is never bundled into application code.
 */

const MAX_DIMENSION = 16384;
const MAX_PIXELS = 50_000_000;

let libheifPromise = null;

async function loadLibheif() {
  if (!libheifPromise) {
    libheifPromise = (async () => {
      const response = await fetch("/heic/libheif.wasm");
      if (!response.ok) {
        throw new Error(`Could not load the local HEIC decoder (${response.status}).`);
      }
      const wasmBinary = new Uint8Array(await response.arrayBuffer());
      // Classic worker importScripts loads the unmodified Emscripten wrapper exposing self.libheif.
      self.importScripts("/heic/libheif.js");
      if (typeof self.libheif !== "function") {
        throw new Error("The local HEIC decoder failed to initialize.");
      }
      return await new Promise((resolve, reject) => {
        let settled = false;
        const done = (mod) => {
          if (settled) return;
          settled = true;
          resolve(mod);
        };
        const fail = (err) => {
          if (settled) return;
          settled = true;
          reject(err instanceof Error ? err : new Error(String(err || "HEIC decoder aborted.")));
        };
        try {
          // Emscripten mutates the passed config object in-place and attaches HeifDecoder
          // right before returning, so resolve via queueMicrotask after init completes.
          const moduleConfig = {
            wasmBinary,
            locateFile: () => "/heic/libheif.wasm",
            onRuntimeInitialized() {
              queueMicrotask(() => done(moduleConfig));
            },
            onAbort(reason) {
              fail(reason);
            },
          };
          const instance = self.libheif(moduleConfig);
          if (instance && instance.calledRun) {
            done(instance);
          }
        } catch (err) {
          fail(err);
        }
      });
    })().catch((err) => {
      libheifPromise = null;
      throw err;
    });
  }
  return libheifPromise;
}

self.onmessage = async (event) => {
  const { id, buffer } = event.data || {};
  try {
    self.postMessage({ id, type: "progress", stage: "loading" });
    const mod = await loadLibheif();
    self.postMessage({ id, type: "progress", stage: "decoding" });

    const bytes = new Uint8Array(buffer);
    const decoder = new mod.HeifDecoder();
    let images = [];
    try {
      images = decoder.decode(bytes) || [];
      if (!images.length) {
        throw new Error("This file could not be decoded as a HEIC or HEIF image.");
      }
      const primary = images.find((img) => typeof img.is_primary === "function" && img.is_primary()) || images[0];
      const width = primary.get_width();
      const height = primary.get_height();

      if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
        throw new Error("This HEIC image has invalid dimensions.");
      }
      if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
        throw new Error(
          `This image is ${Math.round(width)} × ${Math.round(height)} px, which exceeds the ${MAX_DIMENSION.toLocaleString("en-US")} px per-side browser limit.`,
        );
      }
      if (width * height > MAX_PIXELS) {
        throw new Error(
          `This image is ${((width * height) / 1_000_000).toFixed(1)} megapixels, which exceeds the ${Math.round(MAX_PIXELS / 1_000_000)} megapixel browser limit.`,
        );
      }

      const rgba = new Uint8ClampedArray(width * height * 4);
      const imageData = { data: rgba, width, height };

      await new Promise((resolve, reject) => {
        primary.display(imageData, (displayData) => {
          if (!displayData) {
            reject(new Error("Could not decode pixels from this HEIC file. It may use an unsupported codec or be damaged."));
            return;
          }
          resolve();
        });
      });

      self.postMessage(
        { id, type: "result", width, height, rgba: rgba.buffer },
        [rgba.buffer],
      );
    } finally {
      for (const img of images) {
        try {
          if (typeof img.free === "function") img.free();
        } catch {
          // ignore cleanup failure
        }
      }
      if (decoder.decoder && typeof mod.heif_context_free === "function") {
        try {
          mod.heif_context_free(decoder.decoder);
          decoder.decoder = null;
        } catch {
          // ignore cleanup failure
        }
      }
    }
  } catch (err) {
    self.postMessage({
      id,
      type: "error",
      error: err instanceof Error ? err.message : "Could not decode this HEIC image.",
    });
  }
};

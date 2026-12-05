/// <reference lib="webworker" />
import { countO200kTokens } from "./token-count";

self.onmessage = ({ data }: MessageEvent<{ id: number; texts: string[] }>) => {
  try {
    self.postMessage({ id: data.id, ok: true, counts: data.texts.map(countO200kTokens) });
  } catch (err) {
    self.postMessage({ id: data.id, ok: false, error: err instanceof Error ? err.message : "The tokens could not be counted." });
  }
};

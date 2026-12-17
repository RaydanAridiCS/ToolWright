import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeCbor } from "../src/cbor";
import { VERDICT_TEXT, readExifText, readImageLabels, sourceTypeMeaning } from "../src/image-labels";
import { stripImageMetadata } from "../src/image-meta";
import {
  IPTC_SOURCE, Tagged, app11Segments, box, cbor, exifBlock, generatedStore, jpegExif, jpegWith, jpegXmp, manifest, plainStore, pngChunk, pngText, pngWith, pngXmp, riffChunk, store, superbox, webpWith, webpXmp, xmpPacket,
} from "./fixtures/c2pa";

const credentials = {
  jpeg: (s: number[], partSize?: number) => jpegWith(...app11Segments(s, 1, partSize)),
  png: (s: number[]) => pngWith(pngChunk("caBX", s)),
  webp: (s: number[]) => webpWith(riffChunk("C2PA", s)),
};
const iptc = (term: string) => xmpPacket(`<Iptc4xmpExt:DigitalSourceType>${IPTC_SOURCE}${term}</Iptc4xmpExt:DigitalSourceType>`);
const PARAMETERS = "a lighthouse in fog\nNegative prompt: people\nSteps: 20, Sampler: Euler a, CFG scale: 7, Seed: 12345, Size: 512x512, Model: example-v1";

/** Every label type, and what it must lead to. */
const LABELLED: [string, Uint8Array, "ai" | "labels"][] = [
  ["Content Credentials in a JPEG", credentials.jpeg(generatedStore()), "ai"],
  ["Content Credentials cut into several JPEG segments", credentials.jpeg(generatedStore(), 300), "ai"],
  ["Content Credentials in a PNG", credentials.png(generatedStore()), "ai"],
  ["Content Credentials in a WebP", credentials.webp(generatedStore()), "ai"],
  ["Content Credentials of a camera", credentials.jpeg(store(manifest({ "c2pa.actions": { actions: [{ action: "c2pa.created", digitalSourceType: `${IPTC_SOURCE}digitalCapture` }] } }, { name: "Example Camera" }))), "labels"],
  ["IPTC source type in a JPEG", jpegWith(jpegXmp(iptc("trainedAlgorithmicMedia"))), "ai"],
  ["IPTC source type in a PNG", pngWith(pngXmp(iptc("compositeWithTrainedAlgorithmicMedia"))), "ai"],
  ["IPTC source type in a WebP", webpWith(webpXmp(iptc("digitalCapture"))), "labels"],
  ["Stable Diffusion web UI text in a PNG", pngWith(pngText("parameters", PARAMETERS)), "ai"],
  ["Stable Diffusion web UI text in a JPEG", jpegWith(jpegExif(exifBlock({ comment: PARAMETERS }))), "ai"],
  ["ComfyUI text in a PNG", pngWith(pngText("prompt", '{"3":{"class_type":"KSampler","inputs":{"seed":1}}}'), pngText("workflow", '{"nodes":[],"links":[]}')), "ai"],
  ["InvokeAI text in a PNG", pngWith(pngText("invokeai_metadata", '{"positive_prompt":"a lighthouse"}')), "ai"],
  ["a generator in the software field", pngWith(pngText("Software", "NovelAI")), "ai"],
  ["an ordinary program in the software field", jpegWith(jpegExif(exifBlock({ software: "Example Photo Editor 4" }))), "labels"],
];

describe("readImageLabels", () => {
  it.each(LABELLED)("reads %s", (_, file, verdict) => {
    const result = readImageLabels(file);
    expect(result.verdict).toBe(verdict);
    expect(result.labels.length).toBeGreaterThan(0);
    expect(result.raw.length).toBeGreaterThan(0);
    expect(result.incomplete).toBe(false);
  });

  it.each(LABELLED)("finds no label in a stripped copy of %s", (_, file) => {
    expect(readImageLabels(stripImageMetadata(file).data)).toMatchObject({ verdict: "none", labels: [], raw: [] });
  });

  it("says nothing about a picture without labels", () => {
    for (const file of [jpegWith(), pngWith(), webpWith()]) expect(readImageLabels(file)).toMatchObject({ verdict: "none", labels: [] });
    expect(VERDICT_TEXT.none).toBe("No label found");
  });

  it("refuses other files in words", () => {
    expect(() => readImageLabels(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0]))).toThrow(/JPEG, PNG and WebP/);
    expect(() => readImageLabels(new Uint8Array())).toThrow(/JPEG, PNG and WebP/);
  });
});

describe("Content Credentials", () => {
  it("name the tool, the step, the date and the source in plain words", () => {
    const [label] = readImageLabels(credentials.png(generatedStore())).labels;
    expect(label).toEqual({
      kind: "credentials", title: "Content Credentials (C2PA)", says: "The file says it was made with AI.", ai: "made", tool: "Example Studio 2.0",
      steps: [{ what: "Created", source: "Created using Generative AI", tool: "Example Image Model 3", when: "2026-12-01T10:00:00Z", ai: "made" }],
    });
  });

  it("show the history over several manifests, oldest first", () => {
    const camera = manifest({ "c2pa.actions": { actions: [{ action: "c2pa.created", digitalSourceType: `${IPTC_SOURCE}digitalCapture` }] } }, { name: "Example Camera" }, "urn:c2pa:1");
    const edited = manifest(
      { "c2pa.actions.v2": { softwareAgents: [{ name: "Example Fill" }], actions: [{ action: "c2pa.opened" }, { action: "c2pa.edited", softwareAgentIndex: 0, digitalSourceType: `${IPTC_SOURCE}compositeWithTrainedAlgorithmicMedia`, description: "Sky replaced" }, { action: "com.example.frame" }] } },
      { name: "Example Editor" },
      "urn:c2pa:2",
    );
    const [label] = readImageLabels(credentials.jpeg(store(camera, edited))).labels;
    expect(label).toMatchObject({ ai: "edited", tool: "Example Editor", says: "The file says it was edited with AI, or that a part of it was made with AI." });
    expect(label!.steps!.map((s) => [s.what, s.tool, s.source, s.ai])).toEqual([
      ["Created", "Example Camera", "Digital capture sampled from real life", null],
      ["Opened", "Example Editor", undefined, null],
      ["Edited", "Example Fill", "Edited using Generative AI", "edited"],
      ["com.example.frame", "Example Editor", undefined, null],
    ]);
  });

  it("tell a picture that AI made from one that holds a part AI made", () => {
    const generated = manifest({ "c2pa.actions.v2": { actions: [{ action: "c2pa.created", digitalSourceType: `${IPTC_SOURCE}trainedAlgorithmicMedia` }] } }, { name: "Example Image Model" }, "urn:c2pa:1");
    const after = (relationship: string, key = "activeManifest") =>
      readImageLabels(credentials.png(store(generated, manifest({ "c2pa.actions.v2": { actions: [{ action: "c2pa.cropped" }] }, "c2pa.ingredient.v3": { relationship, [key]: { url: "self#jumbf=/c2pa/urn:c2pa:1", hash: new Uint8Array(32) } } }, { name: "Example Editor" }, "urn:c2pa:2")))).labels[0]!;
    expect(after("parentOf")).toMatchObject({ ai: "made", tool: "Example Editor" });
    expect(after("parentOf", "c2pa_manifest").ai).toBe("made");
    expect(after("componentOf").ai).toBe("edited");
  });

  it("say only that a tool is named when nothing else mentions AI", () => {
    const read = (assertions: Record<string, unknown>, tool?: unknown) => readImageLabels(credentials.png(store(manifest(assertions, tool)))).labels[0]!;
    expect(read({ "c2pa.actions": { actions: [{ action: "c2pa.edited", softwareAgent: "Adobe Firefly" }] } }).says).toBe("The file names Adobe Firefly, which makes pictures with AI. It does not say what AI did here.");
    expect(read({ "c2pa.ai-disclosure": { modelType: "c2pa.types.model" } }).says).toBe("The file holds an AI disclosure, which names an AI model that was used.");
  });

  it("count a generated ingredient and an AI disclosure, but not a wish about training", () => {
    const verdict = (assertions: Record<string, unknown>) => readImageLabels(credentials.png(store(manifest(assertions)))).verdict;
    expect(verdict({ "c2pa.ingredient.v3": { relationship: "componentOf", digitalSourceType: `${IPTC_SOURCE}trainedAlgorithmicMedia` } })).toBe("ai");
    expect(verdict({ "c2pa.ai-disclosure": { modelType: "c2pa.types.model", modelName: "Example Model" } })).toBe("ai");
    expect(verdict({ "c2pa.training-mining": { entries: { "c2pa.ai_generative_training": { use: "notAllowed" } } } })).toBe("labels");
    expect(verdict({ "c2pa.actions.v2": { actions: [{ action: "c2pa.created", digitalSourceType: `${IPTC_SOURCE}algorithmicMedia` }] } })).toBe("labels");
  });

  it("say so when a part cannot be read", () => {
    const compressed = superbox("c2pa", "c2pa", superbox("c2cm", "urn:c2pa:3", box("brob", [1, 2, 3])));
    expect(readImageLabels(credentials.png(compressed))).toMatchObject({ incomplete: true, verdict: "labels" });
    const broken = superbox("c2pa", "c2pa", superbox("c2ma", "urn:c2pa:4", superbox("c2cl", "c2pa.claim.v2", box("cbor", [0xbf, 0x61]))));
    expect(readImageLabels(credentials.png(broken))).toMatchObject({ incomplete: true, verdict: "labels" });
    expect(readImageLabels(credentials.jpeg(plainStore())).incomplete).toBe(true);
  });

  it("keep hostile text as text", () => {
    const nasty = manifest({ "c2pa.actions": { actions: [{ action: "c2pa.edited", softwareAgent: "<img src=x onerror=alert(1)>", parameters: { __proto__x: 1, description: "a".repeat(5_000) } }] } }, "Old/1.0");
    const [label] = readImageLabels(credentials.webp(store(nasty))).labels;
    expect(label).toMatchObject({ tool: "Old/1.0" });
    expect(label!.steps![0]!.tool).toBe("<img src=x onerror=alert(1)>");
    expect(label!.steps![0]!.note!.length).toBe(500);
  });
});

describe("the other labels", () => {
  it("reads the IPTC fields about the AI system and the prompt, as elements or attributes", () => {
    const fields = pngWith(pngXmp(xmpPacket("<Iptc4xmpExt:AIPromptInformation>a &lt;big&gt; lighthouse</Iptc4xmpExt:AIPromptInformation>", ' Iptc4xmpExt:AISystemUsed="Example Model" Iptc4xmpExt:AISystemVersionUsed="3"')));
    const result = readImageLabels(fields);
    expect(result.verdict).toBe("ai");
    expect(result.labels[0]!.says).toBe("It names the AI system Example Model 3. It holds the prompt that was given to an AI system.");
    expect(result.raw).toContainEqual({ where: "XMP", name: "AIPromptInformation", value: "a <big> lighthouse" });
    const attribute = jpegWith(jpegXmp(xmpPacket("", ` Iptc4xmpExt:DigitalSourceType='${IPTC_SOURCE}trainedAlgorithmicMedia'`)));
    expect(readImageLabels(attribute).verdict).toBe("ai");
    const resource = jpegWith(jpegXmp(xmpPacket(`<Iptc4xmpExt:DigitalSourceType rdf:resource="${IPTC_SOURCE}compositeSynthetic"/>`)));
    expect(readImageLabels(resource).verdict).toBe("ai");
  });

  it("says when a term leaves open whether AI was used", () => {
    const result = readImageLabels(webpWith(webpXmp(iptc("composite"))));
    expect(result).toMatchObject({ verdict: "labels" });
    expect(result.labels[0]!.says).toBe('The file gives its source as "Composite of elements". This term leaves open whether AI was used.');
  });

  it("reads the XMP edit history", () => {
    const step = (action: string, agent: string) => `<rdf:li rdf:parseType="Resource"><stEvt:action>${action}</stEvt:action><stEvt:softwareAgent>${agent}</stEvt:softwareAgent><stEvt:when>2026-12-01T10:00:00Z</stEvt:when></rdf:li>`;
    const packet = (agent: string) => xmpPacket(`<xmpMM:History><rdf:Seq>${step("created", "Example Editor")}${step("saved", agent)}</rdf:Seq></xmpMM:History>`);
    const plain = readImageLabels(jpegWith(jpegXmp(packet("Example Editor"))));
    expect(plain.verdict).toBe("labels");
    expect(plain.labels[0]).toMatchObject({ says: "The file lists 2 steps. None mentions AI.", steps: [{ what: "Created" }, { what: "Saved", tool: "Example Editor" }] });
    expect(readImageLabels(jpegWith(jpegXmp(packet("Adobe Firefly")))).verdict).toBe("ai");
  });

  it("reads compressed PNG text, and stops at a text that unpacks to a huge size", () => {
    const zipped = (text: string) => pngChunk("zTXt", [...Array.from("parameters", (c) => c.charCodeAt(0)), 0, 0, ...deflateSync(Buffer.from(text, "latin1"))]);
    expect(readImageLabels(pngWith(zipped(PARAMETERS))).verdict).toBe("ai");
    expect(readImageLabels(pngWith(zipped("x".repeat(20_000_000))))).toMatchObject({ verdict: "none", incomplete: true });
  });

  it("does not take other PNG text for a generator's", () => {
    for (const [key, value] of [["parameters", "width=3"], ["prompt", "Write your name"], ["workflow", "approved"], ["Comment", "Steps: 20, Sampler: none"], ["Title", "Midjourney at dawn"]]) {
      expect(readImageLabels(pngWith(pngText(key!, value!))).verdict, key).toBe("none");
    }
    expect(readImageLabels(pngWith(pngText("Software", "Editor de imagen"))).verdict).toBe("labels");
  });

  it("points out credentials that are stored elsewhere", () => {
    const result = readImageLabels(jpegWith(jpegXmp(xmpPacket("", ' xmlns:dcterms="http://purl.org/dc/terms/" dcterms:provenance="https://example.com/manifest.c2pa"'))));
    expect(result).toMatchObject({ verdict: "labels" });
    expect(result.labels[0]!.kind).toBe("pointer");
  });

  it("reads EXIF text in both byte orders", () => {
    expect(readExifText(Uint8Array.from(exifBlock({ software: "ab", comment: "Grüße" })))).toEqual({ software: "ab", comment: "Grüße" });
    const little = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x31, 0x01, 2, 0, 4, 0, 0, 0, 0x61, 0x62, 0x63, 0, 0, 0, 0, 0];
    expect(readExifText(Uint8Array.from(little))).toEqual({ software: "abc" });
  });
});

describe("source types", () => {
  it("keep IPTC's wording and mark the ones that name generative AI", () => {
    expect(sourceTypeMeaning(`${IPTC_SOURCE}trainedAlgorithmicMedia`)).toEqual({ name: "Created using Generative AI", ai: "made" });
    expect(sourceTypeMeaning("digsrctype:humanEdits")).toEqual({ name: "Human-edited media", ai: null });
    expect(sourceTypeMeaning("http://c2pa.org/digitalsourcetype/empty")).toEqual({ name: "Started as an empty file", ai: null });
    expect(sourceTypeMeaning("somethingNew")).toEqual({ name: "somethingNew", ai: null });
  });
});

describe("decodeCbor", () => {
  it("reads every kind of value", () => {
    const value = { a: [1, -5, 300, 70_000, true, false, null], b: { c: "é" } };
    expect(JSON.parse(JSON.stringify(decodeCbor(Uint8Array.from(cbor(value)))))).toEqual(value);
    expect(decodeCbor(Uint8Array.from(cbor(new Tagged(0, "2026-12-01"))))).toBe("2026-12-01");
    expect(decodeCbor(Uint8Array.from([0x9f, 1, 0x7f, 0x61, 0x61, 0x61, 0x62, 0xff, 0xff]))).toEqual([1, "ab"]);
    expect(decodeCbor(Uint8Array.from([0xf9, 0x3e, 0x00]))).toBe(1.5);
    expect(decodeCbor(Uint8Array.from([0xfb, 0x3f, 0xf8, 0, 0, 0, 0, 0, 0]))).toBe(1.5);
    expect(decodeCbor(Uint8Array.from([0x1b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]))).toBe(18446744073709551615n);
  });
  it("refuses broken, endless and very deep data", () => {
    for (const bytes of [[], [0x61], [0x9a, 0xff, 0xff, 0xff, 0xff], [0xff], [0x82, 1], [0xbf, 0x61, 0x61], [0x1c], new Array<number>(5_000).fill(0x81)]) expect(() => decodeCbor(Uint8Array.from(bytes)), String(bytes.slice(0, 4))).toThrow(/CBOR/);
  });
});

it("survives damaged files", () => {
  const files = [credentials.jpeg(generatedStore()), credentials.png(generatedStore()), credentials.webp(generatedStore()), jpegWith(jpegExif(exifBlock({ software: "Example", comment: PARAMETERS })))];
  let seed = 7;
  for (const file of files) {
    for (let i = 0; i < 400; i++) {
      const copy = file.slice(0, i % 3 === 0 ? (seed % file.length) + 12 : undefined);
      for (let k = 0; k < 4; k++) {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        if (seed % copy.length > 12) copy[seed % copy.length] = seed >>> 24;
      }
      expect(() => readImageLabels(copy)).not.toThrow();
    }
  }
});

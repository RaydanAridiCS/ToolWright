import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectPastedText, textForTool } from "@toolwright/core/input-detect";
import { getTool } from "../src";
import { toolLoaders } from "../src/loaders.generated";
import { registerToolNavigator } from "../src/shared/file-handoff";
import { TEXT_TARGETS, handOffText, holdText, takeText } from "../src/shared/text-handoff";

/** One text of every kind the home page box knows. SVG is missing: it travels as a file (image-handoff). */
const SAMPLES = [
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig",
  "curl -H 'X-Key: CANARY' 'https://api.example.com/items?page=2'",
  '{"canary":"CANARY"}',
  "name,age\nAda,36",
  "<!doctype html><html><body><p>CANARY</p></body></html>",
  '<?xml version="1.0"?><a>CANARY</a>',
  ".canary { color: red; }",
  "export const canary = 1;",
  "SELECT canary FROM users",
  '[pkg]\nname = "canary"',
  "canary: 1\nother: 2",
  "# CANARY\n\n- item",
  "https://example.com/canary?utm_source=mail",
  "#ff00aa",
  "*/5 * * * *",
  "SGVsbG8gd29ybGQgZnJvbSBUb29sd3JpZ2h0",
  "CANARY plain text with a few words.",
];

async function mount(slug: string) {
  const mod = await (toolLoaders[slug] as NonNullable<(typeof toolLoaders)[string]>)();
  return render(createElement(mod.default));
}

const fieldValues = (root: HTMLElement) => [...root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].map((el) => el.value);

beforeEach(() => window.history.replaceState(null, "", "/"));
afterEach(() => {
  registerToolNavigator(null);
  for (const slug of Object.keys(toolLoaders)) takeText(slug);
});

describe("text handoff", () => {
  it("is taken once, only by the tool it is meant for", () => {
    holdText("json-formatter", "{}", "json");
    expect(takeText("word-counter")).toBeNull();
    expect(takeText("json-formatter")).toEqual({ to: "json-formatter", text: "{}", kind: "json" });
    expect(takeText("json-formatter")).toBeNull();
  });

  it("opens the target when there is a navigator, and keeps nothing when there is none", () => {
    expect(handOffText("json-formatter", "{}")).toBe(false);
    expect(takeText("json-formatter")).toBeNull();
    const go = vi.fn();
    registerToolNavigator(go);
    expect(handOffText("json-formatter", "")).toBe(false);
    expect(handOffText("json-formatter", "{}")).toBe(true);
    expect(go).toHaveBeenCalledExactlyOnceWith("/tools/json-formatter");
    expect(takeText("json-formatter")?.text).toBe("{}");
  });

  it("offers two to four real tools after each text tool, never the tool itself", () => {
    for (const [from, targets] of Object.entries(TEXT_TARGETS)) {
      expect(getTool(from), from).toBeDefined();
      expect(targets.length, from).toBeGreaterThanOrEqual(2);
      expect(targets.length, from).toBeLessThanOrEqual(4);
      for (const t of targets) {
        expect(getTool(t.slug), t.slug).toBeDefined();
        expect(t.slug).not.toBe(from);
      }
    }
  });
});

describe("every tool that says it takes text really opens with it, and keeps it out of the address and storage", () => {
  const cases = SAMPLES.flatMap((sample) => {
    const found = detectPastedText(sample)!;
    return found.suggestions.filter((s) => s.handoff).map((s) => ({ slug: s.slug, kind: found.kind as string, text: textForTool(found.kind, s.slug, sample) }));
  });
  const fromTools = Object.values(TEXT_TARGETS).flat().map((t) => ({ slug: t.slug, kind: t.slug.startsWith("json-") ? "json" : "text", text: t.slug.startsWith("json-") ? '{"a":[1]}' : "https://example.com/x" }));
  const seen = new Set<string>();
  const all = [...cases, ...fromTools].filter((c) => !seen.has(`${c.slug}|${c.kind}`) && seen.add(`${c.slug}|${c.kind}`));

  it("covers every kind of text", () => {
    expect(new Set(cases.map((c) => c.kind)).size).toBe(SAMPLES.length);
  });

  it.each(all)("$slug takes $kind", async ({ slug, kind, text }) => {
    expect(text).not.toBe("");
    const storage = vi.spyOn(Storage.prototype, "setItem");
    holdText(slug, text, kind);
    const { container, unmount } = await mount(slug);
    await waitFor(() => expect(fieldValues(container)).toContain(text));
    expect(takeText(slug)).toBeNull();
    // Shareable tools write their state to the address 400 ms after a change.
    await act(() => new Promise((r) => setTimeout(r, 550)));
    expect(window.location.href).toBe("http://localhost:3000/");
    expect(storage).not.toHaveBeenCalled();
    storage.mockRestore();
    unmount();
  });
});

describe("converters open in the direction of the text", () => {
  it.each([
    ["json-csv-converter", "csv", "name,age\nAda,36", '"Ada"'],
    ["json-csv-converter", "json", '[{"name":"Ada"}]', "name\r\nAda"],
    ["json-yaml-converter", "yaml", "a: 1", '"a": 1'],
    ["base64-encoder", "base64", "SGVsbG8gd29ybGQgZnJvbSBUb29sd3JpZ2h0", "Hello world from Toolwright"],
    ["toml-validator", "json", '{"a":1}', "a = 1"],
  ])("%s with %s", async (slug, kind, text, result) => {
    holdText(slug, text, kind);
    const { container } = await mount(slug);
    const normal = (v: string) => v.replace(/\r\n/g, "\n");
    await waitFor(() => expect(fieldValues(container).some((v) => normal(v).includes(normal(result)))).toBe(true));
  });
});

it("a tool opened without a handoff still mirrors what is typed, so share links keep working", async () => {
  await mount("word-counter");
  fireEvent.change(await screen.findByRole("textbox"), { target: { value: "hello there" } });
  await waitFor(() => expect(window.location.hash).toMatch(/^#s=/));
});

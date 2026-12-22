import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createEvent, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LONG_TEXT, wholeText } from "@toolwright/ui";
import { registerToolNavigator } from "../src/shared/file-handoff";
import { inBackground, useTextWork } from "../src/shared/text-work-client";
import type { TextWorkReply, TextWorkRequest } from "../src/shared/text-work.worker";
import { takeText } from "../src/shared/text-handoff";
import HidePrivateData from "../src/tools/hide-private-data/Tool";
import JsonFormatter from "../src/tools/json-formatter/Tool";
import * as json from "../src/tools/json-formatter/work";
import { transform as formatLongSql } from "../src/tools/sql-formatter/work";
import WordCounter from "../src/tools/word-counter/Tool";

const SRC = join(import.meta.dirname, "..", "src");
const words = "river garden \n".repeat(LONG_TEXT / 10);
const paste = (name: string, text: string) => {
  const box = screen.getByLabelText(name);
  fireEvent(box, createEvent.paste(box, { clipboardData: { getData: (type: string) => (type === "text/plain" ? text : ""), files: [] } }));
};

/** A worker that answers as the test says. */
function fakeWorker(answer: (request: TextWorkRequest, reply: (data: TextWorkReply) => void, fail: () => void) => void) {
  const terminate = vi.fn();
  vi.stubGlobal(
    "Worker",
    class {
      onmessage: ((event: { data: TextWorkReply }) => void) | null = null;
      onerror: (() => void) | null = null;
      terminate = terminate;
      postMessage(request: TextWorkRequest) {
        queueMicrotask(() => answer(request, (data) => this.onmessage?.({ data }), () => this.onerror?.()));
      }
    },
  );
  return terminate;
}

afterEach(() => {
  vi.unstubAllGlobals();
  registerToolNavigator(null);
});

describe("the worker for long texts", () => {
  const run = (options = {}, signal = new AbortController().signal) => inBackground("json-formatter", json)(new Blob(['{"a":1}']), { mode: "minify", ...options }, signal);

  it("has an entry for every tool that asks for one", () => {
    const worker = readFileSync(join(SRC, "shared/text-work.worker.ts"), "utf8");
    const known = [...worker.matchAll(/"([a-z0-9-]+)": \(\) => import\("\.\.\/tools\/([a-z0-9-]+)\/work"\)/g)].map(([, name, folder]) => (expect(name).toBe(folder), name));
    const asked = readdirSync(join(SRC, "tools")).filter((slug) => /inBackground\(|useTextWork\(/.test(readFileSync(join(SRC, "tools", slug, "Tool.tsx"), "utf8")));
    expect(known.sort()).toEqual(asked.sort());
  });

  it("gives the result and ends", async () => {
    const ended = fakeWorker((_, reply) => {
      reply("loaded");
      reply({ ok: true, done: { output: "from the worker", details: 1 } });
    });
    expect(await run()).toEqual({ output: "from the worker", details: 1 });
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it("lets the page do the work when it cannot be loaded, for example without a connection", async () => {
    fakeWorker((_, __, fail) => fail());
    expect(await run()).toMatchObject({ output: '{"a":1}' });
    fakeWorker((_, reply) => reply({ ok: false, message: "" }));
    expect(await run()).toMatchObject({ output: '{"a":1}' });
    vi.stubGlobal("Worker", undefined);
    expect(await run()).toMatchObject({ output: '{"a":1}' });
  });

  it("does not start again on the page when it ran out of memory", async () => {
    fakeWorker((_, reply, fail) => {
      reply("loaded");
      fail();
    });
    await expect(run()).rejects.toThrow(/more memory/);
  });

  it("passes on what is wrong with the text", async () => {
    fakeWorker((_, reply) => {
      reply("loaded");
      reply({ ok: false, message: "Line 3 is wrong" });
    });
    await expect(run()).rejects.toThrow("Line 3 is wrong");
  });

  it("ends when it is stopped", async () => {
    const ended = fakeWorker(() => undefined);
    const stop = new AbortController();
    const result = run({}, stop.signal);
    stop.abort();
    await expect(result).rejects.toThrow("Cancelled");
    expect(ended).toHaveBeenCalledTimes(1);
  });
});

describe("useTextWork", () => {
  it("works on a short text at once and on a long one later, and never shows an old result", async () => {
    const details = (text: string, options: { add: number }) => text.length + options.add;
    const [one, two] = [{ add: 1 }, { add: 2 }];
    vi.stubGlobal("Worker", undefined);
    const { result, rerender } = renderHook(({ text, options }) => useTextWork("word-counter", details, text, options), { initialProps: { text: "abc", options: one } });
    expect(result.current.result).toBe(4);
    rerender({ text: words, options: one });
    expect(result.current.result).toBeNull();
    await waitFor(() => expect(result.current.result).toBe(words.length + 1));
    rerender({ text: words, options: two });
    expect(result.current.result).toBeNull();
    await waitFor(() => expect(result.current.result).toBe(words.length + 2));
  });
});

describe("tools with a long text", () => {
  it("SQL Formatter says what is too long to format, and still minifies it", () => {
    const sql = "select a, b from t where a = 1;\n".repeat(120_000);
    expect(() => formatLongSql(sql, { action: "format", language: "sql", indent: "2", keywordCase: "upper" })).toThrow(/too long to format in one go \(over 3 MB\)/);
    expect(formatLongSql(sql, { action: "minify" }).length).toBeGreaterThan(3_000_000);
  });


  it("JSON Formatter reports what Repair changed and hands all of the result on", async () => {
    vi.stubGlobal("Worker", undefined);
    registerToolNavigator(() => undefined);
    render(<JsonFormatter />);
    await userEvent.selectOptions(screen.getByLabelText("Action"), "repair");
    const rows = Array.from({ length: 40_000 }, (_, i) => `{"id":${i},"name":"River garden"}`);
    paste("JSON", `[${rows.join(",")},]`);
    expect(await screen.findByText(/Valid JSON/, {}, { timeout: 5000 })).toHaveTextContent(/1,\d{3},\d{3} bytes in/);
    expect(screen.getByRole("region", { name: "What was changed" })).toHaveTextContent(/line 1/);
    await userEvent.click(screen.getByRole("button", { name: "Convert to CSV" }));
    let carried: ReturnType<typeof takeText> = null;
    await waitFor(() => expect((carried ??= takeText("json-csv-converter"))).not.toBeNull());
    expect(JSON.parse(carried!.text)).toHaveLength(40_000);
  });

  it("Word Counter counts all of it, and a limit is compared only with a finished count", async () => {
    vi.stubGlobal("Worker", undefined);
    render(<WordCounter />);
    paste("Your text", words);
    expect(screen.getAllByText("…").length).toBeGreaterThan(5);
    expect(await screen.findByText("200,000")).toBeInTheDocument();
    expect(screen.getByLabelText<HTMLTextAreaElement>("Your text").value).toHaveLength(100_000);
  });

  it("Hide Private Data offers nothing to copy until a new name is hidden in all of it", async () => {
    let replies = 0;
    fakeWorker((request, reply) => {
      reply("loaded");
      if (replies++ > 0) return;
      void import("../src/tools/hide-private-data/work").then(async ({ details }) => reply({ ok: true, done: { output: "", details: details(await wholeText(request.input), request.options as never) } }));
    });
    render(<HidePrivateData />);
    paste("Text with private data", `${words}write to dana@example.com, says Dana`);
    expect(await screen.findByTestId("hidden-count", {}, { timeout: 5000 })).toHaveTextContent("1 place hidden");
    await userEvent.type(screen.getByLabelText("Word or name"), "Dana");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.queryByRole("button", { name: "Copy text to send" })).toBeNull();
    expect(screen.getByText("Working on the whole text…")).toBeInTheDocument();
  });
});


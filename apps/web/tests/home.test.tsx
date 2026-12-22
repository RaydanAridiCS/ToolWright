import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { getTool } from "@toolwright/tools";
import { takeText } from "@toolwright/tools/text-handoff";
import { detectDroppedFiles, detectPastedText } from "@toolwright/core/input-detect";
import { createZip } from "../../../packages/tools/src/shared/zip";
import { HeroBench } from "../src/components/home/hero-bench";
import { ProofLog } from "../src/components/home/proof-log";
import { Ticket } from "../src/components/home/ticket";
import { NetworkLedger } from "../src/components/network-ledger";
import { Ruler } from "../src/components/ruler";
import { __ingestForTests, __resetForTests, classify, useOutsideRequests } from "../src/lib/use-outside-requests";
import { renderHook } from "@testing-library/react";

const entry = (name: string, initiatorType = "script", transferSize = 2048) => ({ name, initiatorType, transferSize, encodedBodySize: transferSize, entryType: "resource", duration: 1, startTime: 0 }) as unknown as PerformanceEntry;

/** jsdom has no Blob.arrayBuffer, so the file reads its own bytes. */
function withBytes(name: string, bytes: Uint8Array): File {
  const blob = (from: number, to: number) => ({ size: to - from, arrayBuffer: async () => bytes.slice(from, to).buffer, text: async () => new TextDecoder().decode(bytes.slice(from, to)) });
  return Object.assign(new File([bytes as Uint8Array<ArrayBuffer>], name), { slice: (from = 0, to = bytes.length) => blob(from, Math.min(to, bytes.length)) as unknown as Blob });
}

beforeEach(() => {
  push.mockClear();
  __resetForTests();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("classify (outside-request detection)", () => {
  const origin = "https://toolwright.com";
  it("separates this site from everyone else", () => {
    expect(classify("https://toolwright.com/_next/static/a.js", origin)).toBe("same");
    expect(classify("/relative/path.css", origin)).toBe("same");
    expect(classify("https://fonts.googleapis.com/css", origin)).toBe("outside");
    expect(classify("https://toolwright.com.evil.example/x", origin)).toBe("outside");
    expect(classify("http://toolwright.com/insecure", origin)).toBe("outside"); // different scheme = different origin
    expect(classify("https://cdn.toolwright.com/x.js", origin)).toBe("outside"); // subdomains are other origins
  });
  it("ignores data:, blob: and junk", () => {
    expect(classify("data:image/png;base64,AAAA", origin)).toBeNull();
    expect(classify("blob:https://toolwright.com/1234", origin)).toBeNull();
    expect(classify("chrome-extension://abc/x.js", origin)).toBeNull();
    expect(classify("http://[bad", origin)).toBeNull();
  });
});

describe("useOutsideRequests", () => {
  it("never claims a number it has not measured on the server", () => {
    function Probe() {
      const s = useOutsideRequests();
      return <span>{s.ready ? `ready:${s.outside}` : "waiting"}</span>;
    }
    expect(renderToString(<Probe />)).toContain("waiting");
    expect(renderToString(<NetworkLedger />)).toContain("…");
    expect(renderToString(<NetworkLedger />)).not.toMatch(/data-testid="outside-requests"[^>]*>0</);
  });

  it("counts same-origin and outside requests separately and keeps a log", () => {
    const { result } = renderHook(() => useOutsideRequests());
    expect(result.current).toMatchObject({ ready: true, outside: 0, same: 0 });
    act(() => {
      __ingestForTests([entry(`${window.location.origin}/_next/static/a.js`), entry(`${window.location.origin}/api/requests`, "fetch"), entry("data:image/png;base64,AAAA"), entry("blob:abc")]);
    });
    expect(result.current).toMatchObject({ outside: 0, same: 2 });
    expect(result.current.log.map((l) => l.type)).toEqual(["script", "fetch"]);
    act(() => __ingestForTests([entry("https://tracker.example/pixel.gif", "img", 43)]));
    expect(result.current.outside).toBe(1);
    expect(result.current.log.at(-1)).toMatchObject({ outside: true, type: "img", size: 43 });
  });

  it("caps the log at 200 entries", () => {
    const { result } = renderHook(() => useOutsideRequests());
    act(() => __ingestForTests(Array.from({ length: 300 }, (_, i) => entry(`${window.location.origin}/f${i}.js`))));
    expect(result.current.same).toBe(300);
    expect(result.current.log).toHaveLength(200);
    expect(result.current.log.at(-1)?.url).toContain("/f299.js");
  });

  it("reads buffered entries from a real PerformanceObserver", () => {
    const observed: unknown[] = [];
    vi.stubGlobal(
      "PerformanceObserver",
      class {
        constructor(private cb: (list: { getEntries: () => PerformanceEntry[] }) => void) {}
        observe(options: unknown) {
          observed.push(options);
          this.cb({ getEntries: () => [entry(`${window.location.origin}/early.js`), entry("https://other.example/x.js")] });
        }
      },
    );
    const { result } = renderHook(() => useOutsideRequests());
    expect(observed).toEqual([{ type: "resource", buffered: true }]);
    expect(result.current).toMatchObject({ ready: true, same: 1, outside: 1 });
  });

  it("stays usable when the browser has no PerformanceObserver", () => {
    vi.stubGlobal("PerformanceObserver", undefined);
    const { result } = renderHook(() => useOutsideRequests());
    expect(result.current).toMatchObject({ ready: true, outside: 0 });
  });
});

describe("NetworkLedger", () => {
  it("shows 0 once measured, and turns into a warning if anything goes outside", () => {
    render(<NetworkLedger showSameOrigin />);
    expect(screen.getByTestId("outside-requests")).toHaveTextContent("0");
    expect(screen.getByTestId("outside-requests")).not.toHaveClass("text-danger");
    act(() => __ingestForTests([entry(`${window.location.origin}/a.js`)]));
    expect(screen.getByText(/1 files from this site/)).toBeInTheDocument();
    act(() => __ingestForTests([entry("https://example.com/leak", "fetch")]));
    expect(screen.getByTestId("outside-requests")).toHaveTextContent("1");
    expect(screen.getByTestId("outside-requests")).toHaveClass("text-danger");
  });

  it("links to the verification steps unless told not to", () => {
    const { rerender } = render(<NetworkLedger />);
    expect(screen.getByRole("link", { name: "How to check" })).toHaveAttribute("href", "/privacy#verify");
    rerender(<NetworkLedger link={false} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("HeroBench (universal drop anything intake)", () => {
  it("renders the drop zone, paste input, quick-start links and live 0-request counter", () => {
    render(<HeroBench />);
    expect(screen.getByRole("button", { name: /Drop any file/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/Or paste text, JSON, code or a link/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Merge PDF" })).toHaveAttribute("href", "/tools/merge-pdf");
    expect(screen.getByTestId("outside-requests")).toHaveTextContent("0");
  });

  it("detects dropped PDFs and suggests Merge PDF first for batches, then clears cleanly", async () => {
    render(<HeroBench />);
    const input = screen.getByLabelText("Drop or choose any file") as HTMLInputElement;
    const pdf1 = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], "first.pdf", { type: "application/pdf" });
    const pdf2 = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])], "second.pdf", { type: "application/pdf" });
    await userEvent.upload(input, [pdf1, pdf2]);

    expect(await screen.findByText(/PDF · 2 FILES/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Merge PDF/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear detected input" }));
    expect(screen.getByRole("button", { name: /Drop any file/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/Or paste text, JSON, code or a link/i)).toHaveFocus();
  });

  it("keeps the box, its text and its focus while someone types, and waits for a pause before it suggests", async () => {
    render(<HeroBench />);
    const box = screen.getByLabelText(/Or paste text, JSON, code or a link/i);
    await userEvent.type(box, "#1b1a15");
    expect(box).toBeInTheDocument();
    expect(box).toHaveValue("#1b1a15");
    expect(box).toHaveFocus();
    expect(screen.queryByRole("list", { name: "Suggested tools" })).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Color Converter/ })).toBeInTheDocument();
    expect(screen.getByTestId("intake-announcement")).toHaveTextContent("Suggested tools: 3, starting with Color Converter.");
    await userEvent.clear(box);
    expect(screen.queryByRole("list", { name: "Suggested tools" })).not.toBeInTheDocument();
    expect(box).toHaveFocus();
  });

  it("detects pasted JSON and links to JSON Formatter", async () => {
    render(<HeroBench />);
    const box = screen.getByLabelText(/Or paste text, JSON, code or a link/i);
    await userEvent.click(box);
    await userEvent.paste('{"tool":"Toolwright","private":true}');

    expect(await screen.findByText("JSON")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /JSON Formatter/ })).toHaveAttribute("href", "/tools/json-formatter");
  });

  it("holds the text for the suggested tool on a plain click, and not for a click that opens a new tab", async () => {
    render(<HeroBench />);
    const box = screen.getByLabelText(/Or paste text, JSON, code or a link/i);
    await userEvent.click(box);
    await userEvent.paste("name,age\nAda,36");
    const link = await screen.findByRole("link", { name: /JSON ↔ CSV/ });
    link.addEventListener("click", (e) => e.preventDefault()); // jsdom cannot navigate
    fireEvent.click(link, { ctrlKey: true });
    expect(takeText("json-csv-converter")).toBeNull();
    fireEvent.click(link);
    expect(takeText("json-csv-converter")).toEqual({ to: "json-csv-converter", text: "name,age\nAda,36", kind: "csv" });
  });

  it("detects text that was typed before the page's scripts started", async () => {
    // The server-rendered box can be typed into before React attaches; no change event comes for that text afterwards.
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(<HeroBench />);
    container.querySelector("textarea")!.value = '{"typed":"early"}';
    const view = render(<HeroBench />, { container, hydrate: true });
    expect(await within(container).findByText("JSON")).toBeInTheDocument();
    expect(within(container).getByRole("link", { name: /JSON Formatter/ })).toHaveAttribute("href", "/tools/json-formatter");
    view.unmount();
    container.remove();
  });

  it("looks inside a ZIP file, so a workbook without its ending still goes to Excel to CSV", async () => {
    render(<HeroBench />);
    const book = createZip(["[Content_Types].xml", "xl/workbook.xml"].map((name) => ({ name, data: new Uint8Array([120]) })));
    await userEvent.upload(screen.getByLabelText("Drop or choose any file"), withBytes("report", book));
    expect(await screen.findByText("EXCEL WORKBOOK")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Excel to CSV");
  });

  it("says so when no tool reads what was pasted, and shows no empty list", async () => {
    render(<HeroBench />);
    await userEvent.click(screen.getByLabelText(/Or paste text, JSON, code or a link/i));
    await userEvent.paste("3f2504e0-4f89-41d3-9a0c-0305e82c3301");
    expect(await screen.findByText("UUID")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Suggested tools" })).not.toBeInTheDocument();
    expect(screen.getByTestId("intake-announcement")).toHaveTextContent("No tool here reads more out of one.");
    expect(screen.getByRole("link", { name: /Browse all tools/ })).toBeInTheDocument();
  });

  it("every tool slug suggested by the detector exists in the live registry", () => {
    const fileCases = [
      [{ name: "a.pdf", type: "application/pdf", size: 100 }],
      [
        { name: "a.pdf", type: "application/pdf", size: 100 },
        { name: "b.pdf", type: "application/pdf", size: 100 },
      ],
      [{ name: "photo.png", type: "image/png", size: 100 }],
      [
        { name: "a.png", type: "image/png", size: 100 },
        { name: "b.jpg", type: "image/jpeg", size: 100 },
      ],
      [{ name: "anim.gif", type: "image/gif", size: 100 }],
      [{ name: "IMG_1.heic", type: "image/heic", size: 100 }],
      [{ name: "logo.svg", type: "image/svg+xml", size: 100 }],
      [{ name: "report.docx", type: "", size: 100 }],
      [{ name: "old.doc", type: "application/msword", size: 100 }],
      [{ name: "pack.zip", type: "application/zip", size: 100 }],
      [
        { name: "a.pdf", type: "application/pdf", size: 100 },
        { name: "b.png", type: "image/png", size: 100 },
      ],
      [{ name: "data.bin", type: "application/octet-stream", size: 100 }],
      ...["book.xlsx", "talk.pptx", "letter.odt", "novel.epub", "song.mp3", "clip.mp4"].map((name) => [{ name, type: "", size: 100 }]),
    ];
    for (const c of fileCases) {
      const res = detectDroppedFiles(c);
      expect(res).not.toBeNull();
      for (const s of res!.suggestions) {
        expect(getTool(s.slug), `unknown slug ${s.slug}`).toBeDefined();
      }
    }

    const textCases = [
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sig",
      "curl https://example.com",
      '{"a":1}',
      "a,b\n1,2",
      "<svg><rect /></svg>",
      "<!doctype html><html><body>hi</body></html>",
      '<?xml version="1.0"?><a/>',
      ".x { color: red; }",
      "export const x = 1;",
      "SELECT * FROM users",
      '[pkg]\nname = "a"',
      "a: 1\nb: 2",
      "# Title\n\n- item",
      "https://example.com",
      "#ff00aa",
      "*/5 * * * *",
      "SGVsbG8gd29ybGQgZnJvbSBUb29sd3JpZ2h0",
      "Hello plain text",
      "1760875200",
      "9e107d9d372bb6826bd81d3542a419d6",
      "10.0.0.0/8",
      "HTTP/2 200\nserver: x",
      "From: a@example.com\nTo: b@example.com\nDate: Tue, 1 Dec 2026 10:00:07 +0000",
      "graph TD\nA-->B",
      "query { me { id } }",
      "FROM node:22\nRUN npm ci",
      "data:image/png;base64,iVBORw0KGgo=",
      "data:text/plain,Hi%20there",
      "data:text/plain;base64,SGk=",
      "hid\u200Bden",
    ];
    for (const t of textCases) {
      const res = detectPastedText(t);
      expect(res).not.toBeNull();
      for (const s of res!.suggestions) {
        expect(getTool(s.slug), `unknown slug ${s.slug}`).toBeDefined();
      }
    }
  });
});

describe("ProofLog", () => {
  it("lists real requests and marks outside ones", () => {
    render(<ProofLog />);
    expect(screen.getByText(/Waiting for the browser/)).toBeInTheDocument();
    act(() => __ingestForTests([entry(`${window.location.origin}/_next/static/chunks/app.js`, "script", 14336), entry("https://leak.example/p.gif", "img", 0)]));
    expect(screen.getByText("/_next/static/chunks/app.js")).toBeInTheDocument();
    expect(screen.getByText("14 KB")).toBeInTheDocument();
    expect(screen.getByText("this site")).toBeInTheDocument();
    expect(screen.getByText("outside")).toBeInTheDocument();
  });

  it("shows that the browser blocked the leak attempt and names the policy directive", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        document.dispatchEvent(Object.assign(new Event("securitypolicyviolation"), { violatedDirective: "connect-src" }));
        throw new TypeError("Failed to fetch");
      }),
    );
    render(<ProofLog />);
    await userEvent.click(screen.getByRole("button", { name: "Try to make it leak" }));
    expect(await screen.findByText(/Blocked\./)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("connect-src");
    expect(screen.getByRole("status")).toHaveTextContent("Nothing left your device.");
    const [url, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://example.com/collect");
    expect(init.method).toBe("POST");
  });

  it("raises an alarm instead of a green tick if the request ever succeeds", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ok")));
    render(<ProofLog />);
    await userEvent.click(screen.getByRole("button", { name: "Try to make it leak" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That request was sent");
    expect(screen.queryByText(/Blocked\./)).not.toBeInTheDocument();
  });
});

/** Answers /api/requests with the given status and body, and records what was sent. */
function stubRequestsApi(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("Ticket", () => {
  it("is numbered with the next free catalogue number", () => {
    render(<Ticket nextNumber={72} />);
    expect(screen.getByRole("heading", { name: "Tool 072 is yours to name." })).toBeInTheDocument();
  });

  it("sends a real idea to the request board and confirms it, without leaving the page", async () => {
    const fetchMock = stubRequestsApi(201, { request: { id: "1", title: "Compare JSON & YAML", description: "", status: "open", createdAt: "2026-10-31T00:00:00.000Z", votes: 1, hasVoted: true } });
    render(<Ticket nextNumber={72} />);
    await userEvent.type(screen.getByLabelText("What should we build?"), "Compare JSON & YAML");
    await userEvent.click(screen.getByRole("button", { name: "Add to the board" }));
    expect(await screen.findByText(/Added .Compare JSON & YAML. to the board/)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "See the board" })).toHaveAttribute("href", "/requests");
    expect(screen.getByLabelText("What should we build?")).toHaveValue("");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/requests");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ title: "Compare JSON & YAML", description: "", website: "" });
    expect(push).not.toHaveBeenCalled();
  });

  it("explains a duplicate and links to the board with the idea carried over", async () => {
    stubRequestsApi(409, { error: { code: "duplicate", message: "Someone already suggested this. Find it in the list and give it a vote!" } });
    render(<Ticket nextNumber={72} />);
    await userEvent.type(screen.getByLabelText("What should we build?"), "JSON diff and merge");
    await userEvent.click(screen.getByRole("button", { name: "Add to the board" }));
    expect(await screen.findByText(/already suggested this/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the board" })).toHaveAttribute("href", "/requests?title=JSON%20diff%20and%20merge");
    expect(screen.getByLabelText("What should we build?")).toHaveValue("JSON diff and merge");
  });

  it("keeps what was typed and points to the board when the server is down", async () => {
    stubRequestsApi(503, { error: { code: "unavailable", message: "The request board is taking a break. Please try again in a few minutes." } });
    render(<Ticket nextNumber={72} />);
    await userEvent.type(screen.getByLabelText("What should we build?"), "Audio trimmer");
    await userEvent.click(screen.getByRole("button", { name: "Add to the board" }));
    expect(await screen.findByText(/taking a break/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the board" })).toHaveAttribute("href", "/requests?title=Audio%20trimmer");
  });

  it("opens the board instead of sending when the field is empty or too short to be an idea", async () => {
    const fetchMock = stubRequestsApi(201, {});
    render(<Ticket nextNumber={72} />);
    await userEvent.click(screen.getByRole("button", { name: "Add to the board" }));
    expect(push).toHaveBeenLastCalledWith("/requests");
    await userEvent.type(screen.getByLabelText("What should we build?"), "abc");
    await userEvent.click(screen.getByRole("button", { name: "Add to the board" }));
    expect(push).toHaveBeenLastCalledWith("/requests?title=abc");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("Ruler", () => {
  it("is decorative: hidden from assistive tech, with an optional scale label", () => {
    const { container } = render(<Ruler label="71 tools" />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(within(container.firstElementChild as HTMLElement).getByText("71 tools")).toBeInTheDocument();
  });
});

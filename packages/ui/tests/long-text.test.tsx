import { createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LONG_TEXT, LongTextView, TransformTool, copyText, holdText, startOfText, textBytes, wholeText, type BackgroundTransform, type LongText } from "../src";

const long = "ab\n".repeat(LONG_TEXT / 3 + 1);
const box = (name: string) => screen.getByLabelText<HTMLTextAreaElement>(name);
const paste = (name: string, text: string) => {
  const event = createEvent.paste(box(name), { clipboardData: { getData: () => text, files: [] } });
  fireEvent(box(name), event);
  return event;
};

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockResolvedValue(undefined), readText: vi.fn().mockResolvedValue(long) }, configurable: true });
});

describe("a text that is too long for a box", () => {
  it("is held as a file with its start and its length", async () => {
    expect(holdText("short")).toBe("short");
    const held = holdText(long) as LongText;
    expect(held).toMatchObject({ length: long.length, start: long.slice(0, 100_000) });
    expect(await wholeText(held)).toBe(long);
    expect(textBytes(held)).toBe(long.length);
    expect(textBytes("é")).toBe(2);
  });

  it("is not cut inside a character", () => {
    const text = `${"a".repeat(99_999)}${"😀".repeat(5)}`;
    expect(startOfText(text)).toBe("a".repeat(99_999));
    expect(startOfText(`b${text}`)).toBe(`b${"a".repeat(99_999)}`);
  });

  it("shows its start and says how much there is", () => {
    const { rerender } = render(<LongTextView aria-label="Result" value="short" />);
    expect(box("Result")).toHaveValue("short");
    expect(screen.queryByText(/are shown/)).toBeNull();
    rerender(<LongTextView aria-label="Result" value={long} />);
    expect(box("Result").value).toHaveLength(100_000);
    expect(box("Result")).toHaveAccessibleDescription(`The first 100,000 of ${long.length.toLocaleString("en-US")} characters are shown. Copy and Download use all of it.`);
  });

  it("is copied whole, also where only plain text can be copied", async () => {
    expect(await copyText(new Blob([long]))).toBe(true);
    expect(vi.mocked(navigator.clipboard.writeText).mock.calls[0]?.[0]).toHaveLength(long.length);
  });
});

describe("TransformTool with a long text", () => {
  const transform = (text: string) => text.toUpperCase();
  const background = () => vi.fn<BackgroundTransform>(async (input) => ({ output: holdText(transform(await wholeText(input))), details: "from the background" }));

  it("works on all of it in the background and keeps the page small", async () => {
    const run = background();
    render(<TransformTool transform={transform} background={run} renderExtra={({ long: held }) => <p>{String(held?.details)}</p>} />);
    expect(paste("Input", long).defaultPrevented).toBe(true);
    await waitFor(() => expect(box("Output").value).toHaveLength(100_000));
    expect(run).toHaveBeenCalledTimes(1);
    expect(box("Input").value).toHaveLength(100_000);
    expect(box("Input")).toHaveAttribute("readonly");
    expect(box("Output").value.slice(0, 3)).toBe("AB\n");
    expect(screen.getByText("from the background")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => expect(vi.mocked(navigator.clipboard.writeText).mock.calls[0]?.[0]).toBe(long.toUpperCase()));
  });

  it("never puts it into the address", async () => {
    render(<TransformTool transform={transform} background={background()} options={[{ type: "toggle", key: "on", label: "On", default: false }]} />);
    paste("Input", long);
    await userEvent.click(screen.getByRole("switch", { name: "On" }));
    await new Promise((r) => setTimeout(r, 600));
    expect(screen.queryByRole("button", { name: "Copy share link" })).toBeNull();
    expect(window.location.hash.length).toBeLessThan(200);
  });

  it("stops the work when the text is cleared, and gives the box back", async () => {
    const signals: AbortSignal[] = [];
    render(
      <TransformTool
        transform={transform}
        background={(_, __, signal) => {
          signals.push(signal);
          return new Promise(() => undefined);
        }}
      />,
    );
    paste("Input", long);
    await waitFor(() => expect(signals).toHaveLength(1));
    expect(box("Output")).toHaveAttribute("placeholder", "Working on the whole text…");
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(signals[0]!.aborted).toBe(true);
    await userEvent.type(box("Input"), "hi");
    await waitFor(() => expect(box("Output")).toHaveValue("HI"));
  });

  it("shows the problem instead of an old result", async () => {
    render(<TransformTool transform={transform} background={() => Promise.reject(new Error("Line 7 is wrong"))} />);
    paste("Input", long);
    expect(await screen.findByRole("alert")).toHaveTextContent("Line 7 is wrong");
    expect(box("Output")).toHaveValue("");
  });

  it("leaves a short paste and a tool without background work to the browser", () => {
    const { unmount } = render(<TransformTool transform={transform} background={background()} />);
    expect(paste("Input", "short").defaultPrevented).toBe(false);
    unmount();
    render(<TransformTool transform={transform} />);
    expect(paste("Input", long).defaultPrevented).toBe(false);
  });

  it("opens files of up to 50 MB with it and 20 MB without", async () => {
    const file = (mb: number) => Object.defineProperty(new File(["x"], "big.txt"), "size", { value: mb * 1024 * 1024 + 1 });
    const { unmount } = render(<TransformTool transform={transform} background={background()} acceptFile=".txt" />);
    await userEvent.upload(screen.getByLabelText("Open a file"), file(20));
    await waitFor(() => expect(box("Output")).toHaveValue("X"));
    await userEvent.upload(screen.getByLabelText("Open a file"), file(50));
    expect(await screen.findByText(/larger than 50 MB/)).toBeInTheDocument();
    unmount();
    render(<TransformTool transform={transform} acceptFile=".txt" />);
    await userEvent.upload(screen.getByLabelText("Open a file"), file(20));
    expect(await screen.findByText(/larger than 20 MB/)).toBeInTheDocument();
  });
});

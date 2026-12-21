import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import WordCounter from "../src/tools/word-counter/Tool";

const box = () => screen.getByLabelText<HTMLTextAreaElement>("Your text");
/** The counts as the page shows them, one "label: value" for each. */
const shown = () => Array.from(document.querySelectorAll("dl dt"), (dt) => `${dt.textContent}: ${dt.nextElementSibling?.textContent}`);

describe("Word Counter", () => {
  beforeEach(() => window.history.replaceState(null, "", "/"));

  it("copies the same numbers that the page shows", async () => {
    const user = userEvent.setup();
    render(<WordCounter />);
    const copy = screen.getByRole("button", { name: "Copy counts" });
    expect(copy).toBeDisabled();
    fireEvent.change(box(), { target: { value: `${"word ".repeat(1200)}\n\nThe end 👋.` } });
    await user.click(copy);
    const lines = (await navigator.clipboard.readText()).split("\n");
    expect(lines).toEqual(shown());
    expect(lines).toHaveLength(9);
    expect(lines[0]).toBe("Words: 1,203");
  });

  it("fills the box from the clipboard, a sample and a file, and clears it", async () => {
    const user = userEvent.setup();
    const { container } = render(<WordCounter />);
    await navigator.clipboard.writeText("three pasted words");
    await user.click(screen.getByRole("button", { name: "Paste" }));
    await waitFor(() => expect(shown()[0]).toBe("Words: 3"));

    await user.click(screen.getByRole("button", { name: "Sample" }));
    expect(shown()[4]).toBe("Paragraphs: 2");

    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.accept).toContain(".txt");
    expect(input.accept).toContain(".md");
    await user.upload(input, new File(["# Notes\n\nfrom a file"], "notes.md", { type: "text/markdown" }));
    await waitFor(() => expect(box()).toHaveValue("# Notes\n\nfrom a file"));

    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(box()).toHaveValue("");
    expect(shown()[0]).toBe("Words: 0");
  });

  it("says how many words or characters are left, or over", async () => {
    const user = userEvent.setup();
    render(<WordCounter />);
    fireEvent.change(box(), { target: { value: "one two three" } });
    expect(screen.queryByText(/left|over$/)).not.toBeInTheDocument();

    const limit = screen.getByLabelText("Limit (optional)");
    await user.type(limit, "4");
    expect(within(screen.getByText("1 word left").closest('[role="status"]') as HTMLElement).getByText("3 of 4 words used.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Count in"), "characters");
    expect(screen.getByText("9 characters over")).toBeInTheDocument();
    await user.clear(limit);
    await user.type(limit, "0");
    expect(screen.getByText("Type a whole number of 1 or more.")).toBeInTheDocument();
  });

  it("keeps the limit out of the address, and a long text too", async () => {
    vi.useFakeTimers();
    try {
      render(<WordCounter />);
      fireEvent.change(screen.getByLabelText("Limit (optional)"), { target: { value: "500" } });
      await vi.advanceTimersByTimeAsync(600);
      expect(window.location.hash).toBe("");
      fireEvent.change(box(), { target: { value: "short" } });
      await vi.advanceTimersByTimeAsync(600);
      expect(window.location.hash).toMatch(/^#s=/);
      fireEvent.change(box(), { target: { value: "long ".repeat(2000) } });
      await vi.advanceTimersByTimeAsync(600);
      expect(window.location.hash).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });
});

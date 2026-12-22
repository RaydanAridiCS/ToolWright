import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Alert, LiveRegion, ResultSlab } from "../src";
import { REGION_FIRST_MS } from "../src/live-region";

/** What assistive technology can read: the text without the parts that are hidden from it. */
function spoken(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return copy.textContent ?? "";
}

describe("LiveRegion", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    history.replaceState(null, "", "/tools/one");
  });
  afterEach(() => vi.useRealTimers());

  it("shows its text at once on a page nobody has used yet", () => {
    render(<LiveRegion data-testid="r">Ready</LiveRegion>);
    expect(spoken(screen.getByTestId("r"))).toBe("Ready");
  });

  it("is on the page, empty, before its text when it appears after an action, and the text is visible all the time", () => {
    fireEvent.click(document.body);
    render(<LiveRegion data-testid="r">3 files made</LiveRegion>);
    const region = screen.getByTestId("r");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("3 files made");
    expect(spoken(region)).toBe("");
    act(() => vi.advanceTimersByTime(REGION_FIRST_MS));
    expect(screen.getByTestId("r")).toBe(region);
    expect(spoken(region)).toBe("3 files made");
  });

  it("does not take the text of the next page for news", () => {
    fireEvent.click(document.body);
    history.replaceState(null, "", "/tools/two");
    render(<LiveRegion data-testid="r">A note on this page</LiveRegion>);
    expect(spoken(screen.getByTestId("r"))).toBe("A note on this page");
  });

  it("renders its text on the server", () => {
    expect(renderToString(<LiveRegion as="p">Hello</LiveRegion>)).toContain("Hello</p>");
    expect(renderToString(<LiveRegion as="p">Hello</LiveRegion>)).not.toContain("aria-hidden");
  });

  it("carries results and notes, while an error interrupts at once", () => {
    fireEvent.click(document.body);
    render(
      <>
        <ResultSlab label="Payment" value="$10" />
        <Alert tone="warning">Large file</Alert>
        <Alert tone="error">Not a number</Alert>
      </>,
    );
    const slab = screen.getByText("Payment").closest("[aria-live]")!;
    expect([spoken(slab), spoken(screen.getByRole("status")), spoken(screen.getByRole("alert"))]).toEqual(["", "", "Not a number"]);
    act(() => vi.advanceTimersByTime(REGION_FIRST_MS));
    expect([spoken(slab), spoken(screen.getByRole("status"))]).toEqual(["Payment$10", "Large file"]);
  });
});

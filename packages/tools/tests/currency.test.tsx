import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { encodeShareState } from "@toolwright/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toolLoaders } from "../src/loaders.generated";

/** The main result of each calculator with its starting numbers. The number is the same in every currency. */
const RESULTS: [slug: string, testId: string, usd: string, eur: string, jpy: string, kwd: string][] = [
  ["loan-calculator", "payment", "$1,580.17", "€1,580.17", "¥1,580", "KWD 1,580.170"],
  ["tip-calculator", "per-person", "$33.98", "€33.98", "¥34", "KWD 33.984"],
  ["salary-converter", "pay-monthly", "$4,333.33", "€4,333.33", "¥4,333", "KWD 4,333.333"],
];
const ALL = ["compound-interest-calculator", "loan-calculator", "mortgage-affordability-calculator", "salary-converter", "tip-calculator"];

async function mount(slug: string) {
  const { default: Tool } = await toolLoaders[slug]!();
  return render(createElement(Tool));
}
const field = () => screen.getByLabelText<HTMLSelectElement>("Currency");
const choose = (code: string) => fireEvent.change(field(), { target: { value: code } });
const shown = (testId: string) => screen.getByTestId(testId).textContent?.replace(/\u00A0/g, " ");

describe("currency in the money calculators", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState(null, "", "/");
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(RESULTS)("%s changes the symbol and the decimals, not the amount", async (slug, testId, usd, eur, jpy, kwd) => {
    await mount(slug);
    expect(shown(testId)).toBe(usd);
    for (const [code, text] of [["EUR", eur], ["JPY", jpy], ["KWD", kwd]] as const) {
      choose(code);
      expect(shown(testId)).toBe(text);
    }
    expect(screen.getByText(/Amounts are not converted/)).toBeInTheDocument();
  });

  it.each(ALL)("%s leaves no dollar sign behind", async (slug) => {
    const { container } = await mount(slug);
    choose("EUR");
    expect(container.textContent).toContain("€");
    expect(container.textContent).not.toContain("$");
  });

  it("the choice made in one is the start of the others", async () => {
    const first = await mount("tip-calculator");
    choose("KWD");
    first.unmount();
    for (const slug of ALL) {
      window.history.replaceState(null, "", "/");
      const { unmount } = await mount(slug);
      await waitFor(() => expect(field()).toHaveValue("KWD"));
      unmount();
    }
  });

  it("a link keeps its own currency, and does not change what is remembered", async () => {
    window.localStorage.setItem("tw-currency", "JPY");
    const state = { bill: "50", tip: "10", people: "1", roundUp: false };
    window.history.replaceState(null, "", `/#s=${encodeShareState({ ...state, currency: "EUR" })}`);
    const first = await mount("tip-calculator");
    await waitFor(() => expect(shown("per-person")).toBe("€55.00"));
    expect(window.localStorage.getItem("tw-currency")).toBe("JPY");
    first.unmount();
    // A link from before there was a choice was made in dollars.
    window.history.replaceState(null, "", `/#s=${encodeShareState(state)}`);
    await mount("tip-calculator");
    await waitFor(() => expect(shown("per-person")).toBe("$55.00"));
  });

  it("is not fooled by an unknown code, and works when storage is blocked", async () => {
    window.localStorage.setItem("tw-currency", "<b>");
    const first = await mount("loan-calculator");
    expect(field()).toHaveValue("USD");
    first.unmount();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    await mount("loan-calculator");
    choose("EUR");
    expect(shown("payment")).toBe("€1,580.17");
  });
});

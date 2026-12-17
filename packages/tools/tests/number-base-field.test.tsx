import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import NumberBaseConverter from "../src/tools/number-base-converter/Tool";

beforeEach(() => window.history.replaceState(null, "", "/"));

describe("Number Base Converter: custom output base", () => {
  const field = () => screen.getByLabelText("Custom output base");

  it("lets every base from 2 to 36 be typed, digit by digit", async () => {
    render(<NumberBaseConverter />);
    for (const base of [10, 16, 19, 2, 36]) {
      await userEvent.clear(field());
      await userEvent.type(field(), String(base));
      expect(field()).toHaveValue(base);
      expect(screen.getAllByText(new RegExp(`\\b${base}\\b`)).length).toBeGreaterThan(0);
    }
  });

  it("corrects a base that is out of range when the field is left, and keeps the last one when it is left empty", async () => {
    render(<NumberBaseConverter />);
    await userEvent.clear(field());
    await userEvent.type(field(), "99");
    await userEvent.tab();
    expect(field()).toHaveValue(36);
    await userEvent.clear(field());
    await userEvent.type(field(), "1");
    await userEvent.tab();
    expect(field()).toHaveValue(2);
    await userEvent.clear(field());
    await userEvent.tab();
    expect(field()).toHaveValue(2);
  });
});

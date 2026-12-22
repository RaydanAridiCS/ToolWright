import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useStepByStep } from "../src/shared/long-list";

describe("useStepByStep", () => {
  it("starts with one step and goes on until everything is there", async () => {
    const seen: number[] = [];
    renderHook(() => seen.push(useStepByStep(25, 10)));
    expect(seen).toEqual([10]);
    await waitFor(() => expect(seen).toEqual([10, 20, 25]));
  });

  it("never counts more than there are", () => {
    const { result, rerender } = renderHook(({ total }) => useStepByStep(total, 10), { initialProps: { total: 3 } });
    expect(result.current).toBe(3);
    rerender({ total: 0 });
    expect(result.current).toBe(0);
  });
});

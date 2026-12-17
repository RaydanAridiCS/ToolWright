import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useJob } from "../src/shared/job-ui";

/** A job that ends when the test says so. */
function slow<T>() {
  let end!: (value: T) => void;
  let fail!: (reason: Error) => void;
  const promise = new Promise<T>((resolve, reject) => {
    end = resolve;
    fail = reject;
  });
  return { job: () => promise, end, fail };
}

describe("useJob", () => {
  it("gives the result of a job", async () => {
    const { result } = renderHook(() => useJob<string>());
    const first = slow<string>();
    let running!: Promise<void>;
    act(() => void (running = result.current.run(first.job)));
    expect(result.current.busy).toBe(true);
    await act(async () => (first.end("file"), running));
    expect(result.current).toMatchObject({ busy: false, result: "file", error: null });
    act(() => result.current.reset());
    expect(result.current.result).toBeNull();
  });

  it("drops a result that was made with settings that have changed since", async () => {
    const { result } = renderHook(() => useJob<string>());
    const old = slow<string>();
    let running!: Promise<void>;
    act(() => void (running = result.current.run(old.job)));
    act(() => result.current.reset()); // a cover was added, or the order changed
    await act(async () => (old.end("without the new cover"), running));
    expect(result.current).toMatchObject({ busy: false, result: null });
    await act(() => result.current.run(async () => "with the new cover"));
    expect(result.current.result).toBe("with the new cover");
  });

  it("still shows an error", async () => {
    const { result } = renderHook(() => useJob<string>());
    const job = slow<string>();
    let running!: Promise<void>;
    act(() => void (running = result.current.run(job.job)));
    act(() => result.current.reset());
    await act(async () => (job.fail(new Error("No room left.")), running));
    expect(result.current).toMatchObject({ busy: false, result: null, error: "No room left." });
  });
});

import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handOffFiles, registerToolNavigator } from "../src/shared/file-handoff";
import { useIncomingFileHandoff } from "../src/shared/pdf-handoff";

const MB = 1024 * 1024;

afterEach(() => registerToolNavigator(null));

describe("files that are handed to a tool", () => {
  const open = (files: File[], maxMB: number) => {
    window.history.replaceState(null, "", "/tools/video-to-gif");
    registerToolNavigator(() => undefined);
    handOffFiles("video-to-gif", files.map((f) => ({ name: f.name, mime: f.type, bytes: f })));
    const receive = vi.fn<(files: File[]) => void>();
    const onReject = vi.fn<(message: string) => void>();
    renderHook(() => useIncomingFileHandoff(receive, { maxMB, onReject }));
    return { receive, onReject };
  };

  it("arrive without being read", () => {
    const clip = new File(["a made-up clip"], "clip.mp4", { type: "video/mp4" });
    const reads = Object.assign(clip, { arrayBuffer: vi.fn(), text: vi.fn() });
    const { receive, onReject } = open([clip], 1);
    expect(receive.mock.calls[0]?.[0][0]).toMatchObject({ name: "clip.mp4", type: "video/mp4", size: clip.size });
    expect(reads.arrayBuffer).not.toHaveBeenCalled();
    expect(reads.text).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();
  });

  it("are held to the limit of the drop box, with the reason", () => {
    const small = new File([new Uint8Array(MB)], "a.mp4", { type: "video/mp4" });
    const big = new File([new Uint8Array(MB * 1.5)], "b.mp4", { type: "video/mp4" });
    const { receive, onReject } = open([small, big], 1);
    expect(receive.mock.calls[0]?.[0].map((f) => f.name)).toEqual(["a.mp4"]);
    expect(onReject).toHaveBeenCalledWith("b.mp4 is larger than 1 MB (1.5 MB).");
  });
});

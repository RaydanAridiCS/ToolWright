# 023 New tool: video to GIF

Status: waiting on owner: hand check in Firefox and Safari

## Why

The site has a GIF maker and a GIF editor but cannot start from a video, which is how most GIFs are made (screen
recordings, clips). `docs/roadmap.md` lists audio and video as wanted, and the parked ideas name video to GIF as the
first step because the browser can decode video without a bundled FFmpeg.

## What to build

1. **Tool** `video-to-gif` in the `image` category. Input: one video file the browser can play (MP4, WebM, MOV where
   supported).
2. **Controls:** start and end on a scrubber with a preview, output width, frame rate, loop, and a live estimate of
   the result size.
3. **Decoding.** Read frames with WebCodecs where available, and fall back to seeking a `<video>` element and drawing
   to a canvas. Test which browsers support which path and state it on the page. No FFmpeg and no WebAssembly.
4. **Encoding.** Reuse the GIF encoder and worker already used by `gif-maker` and `gif-editor` (find it in
   `packages/tools/src/shared/`). Frame selection, timing and size estimation are pure functions in `packages/core`
   with unit tests.
5. **Limits.** Cap the number of frames and the pixel count so a long clip cannot exhaust memory; tell the user what
   was capped and why. Offer "open in GIF Editor" as the next step.
6. `meta.ts`, keyword map entry, and links to and from `gif-maker`, `gif-editor` and `apng-maker`.

## Rules

- If the browser cannot decode the file, say which formats work in this browser instead of failing silently.
- The video never leaves the browser; object URLs are revoked after use.
- Honest copy: GIF has 256 colours and no sound; long or large clips make big files.

## Done when

- A 10-second screen recording becomes a GIF in Chrome, Firefox and Safari, checked by hand, with the fallback path
  covered in e2e.
- Lint, typecheck, unit tests and e2e (files, privacy, axe) pass; docs generators are run.

## Notes from the run (2026-12-13)

Changes from the plan, agreed with the owner for this run:

- **Step 3, decoding.** Only the `<video>` path was built: the file is played by the browser's own player, moved to each
  moment with `currentTime`, and the frame is copied onto a canvas (`packages/tools/src/shared/video-frames.ts`). A
  WebCodecs path was **not** built. `VideoDecoder` takes demuxed chunks, so MP4 and WebM would need a demuxer library,
  which counts as a new dependency. The page copy and the FAQ say so ("It does not use WebCodecs, FFmpeg or any other
  decoder"), and there is no "which browsers support which path" table because there is one path.
- **Step 2, estimate.** The live size estimate is the first frame written as a one-frame GIF with the same settings (the
  existing encoder, in its worker) times the number of frames. The page calls it a guide. The exact size shows after
  the GIF is made.
- **Step 5, limits.** `VIDEO_GIF_LIMITS` in `packages/core/src/video-to-gif.ts`: 300 frames, 1,280 px wide, 30 million
  pixels over all frames (the encoder's own limits are 500 frames and 60 million; a unit test keeps ours under them), a
  500 MB file, and 15 seconds without a new frame before the read stops (`WORKER_TIMEOUTS.videoSeekMs`). A clip that
  is too long first has its frame rate lowered (not below 5 per second), and only then is the end cut. The page lists
  every change in a "Capped to keep this tab working" note.
- **Reused:** the encoder, `gif.worker.ts` and `gif-client.ts` (`GifSession.make`), `ContinueWithImage` for "Edit GIF".
  No new dependency, no FFmpeg, no WebAssembly, no header change (`media-src` already allows `blob:`).
- **Fixed on the way:** GIF Editor failed with "Cannot read properties of null (reading 'load')" when a GIF was handed
  to it from another tool, because its hand-off effect ran before the effect that creates its worker session. The
  session effect now comes first. Without this, "open in GIF Editor" did not work.

Tests: `packages/core/tests/video-to-gif.test.ts`; `e2e/video-to-gif.spec.ts` (clip recorded in the browser with
MediaRecorder; plan and cap notes, preview seeking, the GIF's frames decoded and checked, nothing sent, object URLs
revoked, axe in light and dark at 360 px, hand-off to the GIF Editor, an unreadable file).

Not done: the owner's hand check in Firefox and Safari (Playwright here runs Chromium only). Nothing on this page says
those browsers work.

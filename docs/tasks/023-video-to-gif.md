# 023 New tool: video to GIF

Status: todo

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

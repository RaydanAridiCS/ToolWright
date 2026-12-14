# 022 New tool: image background remover (research first)

Status: waiting on owner: choose a model (or none)

Research (part A) done on 2026-12-14: see `docs/research/background-remover.md`. Part B waits for the decision.

Owner: agent researches, owner decides, then agent builds

## Why

"remove background from image" is one of the largest image searches and `docs/roadmap.md` lists it. Doing it in the
browser means running a segmentation model on the device, which raises three questions that must be answered before
any tool code: licence, download size and quality.

## What to build

**Part A: research.** Write `docs/research/background-remover.md` with:

1. Candidate models, and for each: the licence of the weights as stated by its authors (several well-known models
   forbid commercial use; record the exact licence and link), file size, input size, and the runtime it needs.
2. The runtime: its size, whether it needs WebAssembly (then it must live under a scoped path like `/ocr/`, see
   `apps/web/next.config.ts`), and whether WebGPU helps and where it is available.
3. A measured test on 10 images made or licensed for the purpose (person, hair, product, pet, logo, low contrast):
   time on a mid-range laptop and a phone, memory, and the output quality side by side.
4. The total first-use download, and how it is cached by `apps/web/public/sw.js`.
5. A recommendation: build, build with stated limits, or do not build.

Stop here and wait for the owner's decision.

**Part B: build (only after a yes).** Tool `background-remover` in the `image` category: drop an image, see a
before and after slider, choose transparent PNG or a solid colour, download. Show the model download as a progress
bar with its size, load it only when the user starts, and run it in a worker. Add a manual brush to restore or erase
areas only if the research shows the model needs it.

## Rules

- The model and runtime are self-hosted; nothing is fetched from another host. `e2e/privacy.spec.ts` must pass.
- Licences must fit `CONTRIBUTING.md`. If no suitable model fits, the answer is "do not build", and the research
  document says so.
- Large model downloads are a cost for visitors on metered connections: state the size before the download starts.
- Honest copy: say where it struggles (hair, glass, low contrast).

## Done when

- Part A: the research document exists and the owner has decided.
- Part B, if approved: the tool passes lint, typecheck, unit tests and e2e (files, privacy, axe), and
  `packages/tools/tests/bundle-isolation.test.ts` shows the runtime is loaded on demand only.

# Image background remover: models, runtime and a measured test

Research for task 022, done on 2026-12-14. No tool code was written. Licences and sizes were read on that date from
the authors' repositories and model cards, the Hugging Face model API, the npm registry and the jsDelivr file listings.
"Measured" means a script run on this machine; anything not measured says so.

## 1. Candidate models

The licence column quotes what the authors state, with the place they state it. A licence on a repository does not
always say whether it covers the trained weights; where it does not, the table says so.

| Model | Weights licence as stated by the authors | Files (bytes) | Input | Subjects |
| --- | --- | --- | --- | --- |
| U²-Net small (`u2netp`) | The repository [xuebinqin/U-2-Net](https://github.com/xuebinqin/U-2-Net/blob/master/LICENSE) is Apache-2.0. The README says nothing separately about the weights. Unclear for the weights. | ONNX 4,574,861 ([rembg mirror](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx)) | 320 × 320 | Any object |
| U²-Net (`u2net`) | Same as above. | ONNX 175,997,641 | 320 × 320 | Any object |
| MODNet | README: "The code, models, and demos in this repository (excluding GIF files under the folder `doc/gif`) are released under the Apache License 2.0" ([ZHKKKe/MODNet](https://github.com/ZHKKKe/MODNet#license)). Clear. | ONNX ([Xenova/modnet](https://huggingface.co/Xenova/modnet)): 6,632,188 (8-bit), 12,984,781 (fp16), 25,888,640 (fp32) | Short side 512, multiple of 32 | People (portrait matting) |
| IS-Net (DIS) | README: "Our code and evaluation metric use Apache License 2.0" ([xuebinqin/DIS](https://github.com/xuebinqin/DIS)). The weights are not named. They are trained on DIS5K, whose [terms of use](https://github.com/xuebinqin/DIS/blob/main/DIS5K-Dataset-Terms-of-Use.pdf) allow "non-commercial use in research or educational purpose" and forbid distributing processed copies. Unclear. The ONNX conversion [onnx-community/ISNet-ONNX](https://huggingface.co/onnx-community/ISNet-ONNX) is tagged AGPL-3.0. | ONNX 176,114,856 (fp32), 88,116,798 (fp16), 44,313,923 (int8) | 1024 × 1024 | Any object |
| IMG.LY background removal (IS-Net based) | The library is AGPL-3.0 ([imgly/background-removal-js](https://github.com/imgly/background-removal-js/blob/main/LICENSE.md)). AGPL is not on the project's licence allow list (`scripts/check-licenses.mjs`). | – | – | Any object |
| BiRefNet and BiRefNet_lite | MIT ([ZhengPeng7/BiRefNet](https://github.com/ZhengPeng7/BiRefNet/blob/main/LICENSE), model card [ZhengPeng7/BiRefNet_lite](https://huggingface.co/ZhengPeng7/BiRefNet_lite)). The README's model table lists DIS5K-TR among the training sets of the general-use models; whether the DIS5K terms reach the weights is a legal question this research cannot answer. | ONNX ([onnx-community/BiRefNet_lite-ONNX](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX)): 224,005,088 (fp32), 114,538,221 (fp16). Full BiRefNet fp16: 489,666,272 | 1024 × 1024 | Any object |
| BEN2 Base | MIT ([model card](https://huggingface.co/PramaLLC/BEN2), [PramaLLC/BEN2 LICENSE](https://github.com/PramaLLC/BEN2/blob/main/LICENSE)). The card says it "was trained on the DIS5k and our 22K proprietary segmentation dataset"; the full BEN2 model is commercial and not downloadable. Same DIS5K question as above. | ONNX fp16 219,121,675 ([onnx-community/BEN2-ONNX](https://huggingface.co/onnx-community/BEN2-ONNX)) | 1024 × 1024 | Any object |
| BRIA RMBG-1.4 | "source-available model for non-commercial use" under the [BRIA model licence agreement](https://bria.ai/bria-huggingface-model-license-agreement/) ([model card](https://huggingface.co/briaai/RMBG-1.4)). Not usable. | ONNX 44,403,226 (8-bit) to 176,153,355 | 1024 × 1024 | Any object |
| BRIA RMBG-2.0 | Licence name "bria-rmbg-2.0", linked to [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/deed.en); gated ([model card](https://huggingface.co/briaai/RMBG-2.0)). Not usable. | ONNX 233,815,293 to 1,024,331,469 | 1024 × 1024 | Any object |
| MediaPipe Selfie Segmenter | Apache-2.0, "Stated as Apache License, Version 2.0 in the bundled upstream Google model-card PDF" ([litert-community card](https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Square)). Clear. | TFLite 249,537 | 256 × 256 | People only |

RMBG-1.4, RMBG-2.0 and the IMG.LY library are ruled out by their licences and were not tested. The others were
tested where they could run (section 3), except U²-Net full (same family as `u2netp`, 38 times larger) and MediaPipe
(it needs its own WebAssembly runtime, see below).

## 2. Runtime

**ONNX Runtime Web** (`onnxruntime-web` 1.31.1, MIT) runs every ONNX model above. Its WebAssembly CPU build is
`ort-wasm-simd-threaded.wasm`, 14,848,852 bytes, with about 0.6 MB of JavaScript (`ort.wasm.mjs`, 623,434 bytes). The
WebGPU builds ship larger WebAssembly files (`ort-wasm-simd-threaded.jsep.wasm` 29,520,971 and
`ort-wasm-simd-threaded.asyncify.wasm` 28,747,738 bytes); which one a WebGPU session loads was not checked.

**MediaPipe Tasks Vision** (`@mediapipe/tasks-vision` 1.4.0, Apache-2.0) is the runtime for the Selfie Segmenter. Its
WebAssembly file `vision_wasm_internal.wasm` is 14,754,812 bytes. Google's own example loads it from jsDelivr; it would
have to be copied to this site instead.

What this site needs for either:

- **WebAssembly only in a worker under a scoped path.** Pages may not compile WebAssembly. `apps/web/next.config.ts`
  adds `'wasm-unsafe-eval'` only for `/ocr/:path*` and `/heic/:path*`; a background remover would need its own path
  (for example `/bg/`) with the same header and a worker that loads the runtime and the model from there.
- **One thread.** WebAssembly threads need `SharedArrayBuffer`, which needs the page to be cross-origin isolated. The
  site sends `Cross-Origin-Opener-Policy: same-origin` but no `Cross-Origin-Embedder-Policy`, so it is not isolated,
  and ONNX Runtime falls back to one thread. All timings below are single-threaded for that reason.
- **WebGPU** could make the large models usable. caniuse ([webgpu.json](https://github.com/Fyrd/caniuse), read
  2026-12-14) lists full support from Chrome and Edge 113, Opera 99 and Safari on iOS 26.0, partial support in Firefox
  from 141 ("Only enabled by default on Windows") and in desktop Safari from 27, and a global usage share of 86.74 %
  full plus 3.25 % partial. WebGPU was not measured here; on browsers without it, the tool would fall back to the
  timings below.
- **Hosting.** Model files of 100 to 220 MB would be the largest files the site serves (the OCR folder is 48 MB in
  total). Whether the host accepts single files of that size was not checked.

## 3. Measured test

**Set-up.** A Node.js 24.22 script ran `onnxruntime-web` 1.31.1 with its WebAssembly backend and one thread, the same
runtime a browser worker would use, on this laptop: Intel Core i7-13700H (20 logical processors), 15.7 GiB of memory,
Windows 11. That processor is a high-end laptop part, not a mid-range one, so a mid-range laptop will be slower.
Times are for one inference after the session was created, without decoding the image or encoding the PNG. Memory is
the peak resident size of the Node process. Not measured: a browser, a mid-range laptop, any phone, WebGPU.

**Images.** Ten images, none of them personal photos:

| # | Kind | Source (all CC0 on Wikimedia Commons, used as 1280 px renditions) |
| --- | --- | --- |
| 01 | Person, long hair | [Woman with chestnut hair and blue eyes](https://commons.wikimedia.org/wiki/File:Woman_with_chestnut_hair_and_blue_eyes.jpg), Christine Castro |
| 02 | Hair (loose curls on a dark background) | [Seated woman with blonde hair](https://commons.wikimedia.org/wiki/File:Seated_woman_with_blonde_hair-3177506.jpg), ivanovgood |
| 03 | Product (shoes on sand) | [Beach sand shoe](https://commons.wikimedia.org/wiki/File:Beach-sand-shoe-green-yellow-product-shoes-sneakers-footwear-clog-outdoor-shoe-1121290.jpg) (pxhere) |
| 04 | Glass (a glass mug) | [Irish cream cup](https://commons.wikimedia.org/wiki/File:Irish_cream_cup.jpg), pxherephoto |
| 05 | Pet (dog, cluttered room) | [Golden Retriever in front of a bookcase in a kitchen](https://commons.wikimedia.org/wiki/File:Golden_Retriever_in_front_of_a_bookcase_in_a_kitchen.jpg), Aidan Piercy |
| 06 | Pet (long fur on a sofa) | [Orange tabby persian cat sleeping on a couch](https://commons.wikimedia.org/wiki/File:Orange_tabby_persian_cat_sleeping_on_a_couch.png), TheOmniCommie |
| 07 | Infant with toys (listed as a toy product photo; it is a person) | [Child pink toy baby product doll](https://commons.wikimedia.org/wiki/File:Child-pink-toy-baby-product-doll-539956-pxhere.jpg) (pxhere) |
| 08 | Low contrast (tabby on a grey stone floor) | [Tabby cat laying on the ground](https://commons.wikimedia.org/wiki/File:Tabby_cat_laying_on_the_ground.jpg), IreneFreak |
| 09 | Logo (flat shapes on white, with a hole) | Generated by script, with an exact mask |
| 10 | Low contrast (grey box on a light grey, noisy background) | Generated by script, with an exact mask |

Generated photographs were the first plan; the image service was out of quota, so licensed photographs were used.

**Speed and memory** (milliseconds per image, one thread):

| Model (file) | Median of 10 | Range | Session start | Peak memory |
| --- | --- | --- | --- | --- |
| U²-Netp (4.6 MB, fp32) | 1,380 | 1,243 to 1,537 | 284 | 367 MiB |
| MODNet (6.6 MB, 8-bit) | 1,460 | 1,057 to 1,591 | 516 | 411 MiB |
| IS-Net (44 MB, int8) | 76,300 | 68,003 to 79,970 | 467 | 937 MiB |
| BEN2 Base (219 MB, fp16) | 62,700 | 61,190 to 66,236 | 1,474 | 3,743 MiB |
| BiRefNet_lite (115 MB, fp16) | did not run: "std::bad_alloc" on the first image | – | – | – |

BEN2 at 3.7 GiB is close to the 4 GiB limit of 32-bit WebAssembly, and BiRefNet_lite ran out of memory, so both are
only realistic with WebGPU. IS-Net's 8-bit file was slower than BEN2; its fp16 and fp32 files were not tried.

**Accuracy on the two generated images** (intersection over union with the exact mask, mask cut at 50 %):

| Model | 09 logo | 10 low contrast |
| --- | --- | --- |
| U²-Netp | 0.828 (the hole in the ring is partly kept) | 0.994 |
| MODNet | 0.025 | 0.000 (nothing found) |
| IS-Net int8 | 0.974 | 0.794 (speckles of background kept) |
| BEN2 Base | 0.971 | 0.988 |

**Quality on the photographs**, read by eye from a side-by-side sheet of the cut-outs over a checkerboard (not a
measurement; the sheet is outside the repository and can be regenerated):

- **BEN2 Base** gave the cleanest result on every photograph: no stray background on the dog, both cats and the shoes,
  whole subjects in each. It trims the finest loose strands of hair (02).
- **U²-Netp** kept every subject whole with soft edges. It leaves a faint halo of background along hair (02) and fur
  (06), and keeps part of the hole in the logo.
- **IS-Net int8** was close to BEN2 on the shoes, the dog and the mug, but made the sofa cat half transparent (06),
  kept dark smudges beside the hair (02) and drew thin lines along the floor tiles (08).
- **MODNet** is a portrait model: it did well on the two people and failed on everything else (shoes, mug, dog, logo).
- **Glass (04):** every model kept the whole mug as solid; what shows through the glass (the black background) stays
  in the cut-out. None of them produces see-through glass.
- **07:** every model cut out the infant and removed the toys, so this image did not test a product.

Missing from the test: a product on a busy table, a person photographed against a similar colour, any phone or
browser timing, WebGPU, MediaPipe Selfie Segmenter, and a second reader's view of the quality.

## 4. First-use download and caching

| Choice | Model | Runtime | First use, about |
| --- | --- | --- | --- |
| U²-Netp | 4.6 MB | 14.8 MB WebAssembly + 0.6 MB JavaScript | 20 MB |
| MODNet 8-bit | 6.6 MB | same | 22 MB |
| BEN2 Base fp16 | 219 MB | same, or about 29.5 MB with WebGPU | 235 to 250 MB |

Transfer size with compression was not measured; ONNX weights compress poorly.

`apps/web/public/sw.js` caches same-origin files cache-first when the path starts with `/_next/static/` or `/pdfjs/`,
or ends in `.js`, `.css`, `.woff`, `.woff2`, `.png`, `.svg`, `.ico`, `.webmanifest` or `.wasm`. The runtime's `.wasm`
and `.js` files would be cached by it; an `.onnx` model file would not, and would rely on the browser's HTTP cache
(`/ocr/` sends `Cache-Control: public, max-age=86400`). Keeping the model offline would need `.onnx` (or the model
folder) added to that list and a bump of `CACHE_VERSION` whenever the model changes.

## 5. Recommendation

**Build with stated limits, on U²-Netp, if the owner accepts its licence position; otherwise do not build yet.**

- U²-Netp is the only tested model that is small enough (about 20 MB on first use), fast enough on one thread (about
  1.4 s per image here) and good on all kinds of subject. Its limits must be in the copy: a halo along hair and fur, no
  see-through glass, holes in logos partly kept.
- Its weights carry no licence statement of their own; the repository is Apache-2.0. This needs the owner's decision
  (or a question to the authors) before any build. The ONNX file used here is the rembg project's copy of the
  authors' weights; a build would convert or copy the file from the authors' release instead.
- BEN2 Base gave the best quality and is MIT, but costs a 219 MB download, about a minute per image and 3.7 GiB of
  memory without WebGPU, which most phones cannot give. It is a candidate for a later "high quality" mode that runs
  only with WebGPU, after measuring WebGPU. All the DIS5K-trained models (BEN2, BiRefNet, IS-Net) share the question
  of whether the dataset's non-commercial terms reach the weights.
- MODNet (clear Apache-2.0) and MediaPipe Selfie Segmenter (clear Apache-2.0, 0.25 MB) would only suit a "people
  only" tool.

Waiting on the owner: choose a model (or none).

# Third-party notices

OpenHeyGen uses the [Apache License 2.0](LICENSE). The libraries, artwork, models and adapted code below retain their own terms.

## Browser app

The [full browser notices](apps/web/public/third-party-notices.txt) ship with the site as `third-party-notices.txt`. They include package versions, copyright notices and licence texts.

| Used for | Projects and terms |
| --- | --- |
| Interface | React and React DOM (MIT), Lucide (ISC), Albert Sans and Outfit (OFL-1.1) |
| Illustrated presenters | DiceBear (MIT). The Avataaars entry in the browser notices includes separate terms for the artwork. |
| Media and animation | MP4Box.js (BSD-3-Clause), mp4-muxer, webm-muxer and Tween.js (MIT), [SpeexDSP and its WebAssembly wrapper](scripts/licenses/speex.txt) (BSD-3-Clause and MIT) |
| Browser models | Transformers.js (Apache-2.0), [ONNX Runtime](scripts/licenses/onnxruntime.txt) (MIT) and its [consolidated notices](scripts/licenses/onnxruntime-third-party.txt) |
| Adapted code | [OpenFal media export](scripts/licenses/openfal.txt) and [OpenHiggsfield speech processing](scripts/licenses/kokoro.txt) (Apache-2.0), [misaki](https://github.com/hexgrad/misaki) pronunciation rules and the [g2p_en](https://github.com/Kyubyong/g2p) word guesser, both rewritten in [offline voices](apps/runner/plugins/kokoro) (Apache-2.0), [rembg preprocessing](scripts/licenses/rembg.txt) and [massless downloads](scripts/licenses/massless.txt) (MIT) |

The [notice generator](scripts/notices.mjs) reads installed packages and [preserved licence files](scripts/licenses/). After changing a browser dependency, update its entry and run `npm run notices` from the repository root.

## Local launcher and workflows

- The [portable packager](runtime/portable.py) includes Node.js and `NODE-LICENSE.txt`. The [launcher manifest](runtime/package.json) lists direct dependencies. The [runtime lockfile](runtime/package-lock.json) records the resolved versions and licences.
- The [image and video workflows](runtime/workflows/README.md) adapt Fuobe graphs under [MIT](runtime/workflows/LICENSE-Fuobe.txt). Masked edits use [image-size](runtime/workflows/LICENSE-image-size.txt) (MIT).
- The [Colab notebook](runtime/Studio-Colab.ipynb) includes work from OpenHiggsfield and Fuobe. See the [upstream notice](runtime/NOTICE-colab.txt) and [Apache licence](runtime/LICENSE-colab.txt).

## Model files and sample media

The browser notices cover [Kokoro](scripts/licenses/kokoro.txt), [CMUdict](scripts/licenses/cmudict.txt), [SmolLM2](scripts/licenses/smollm2.txt), [mini-pixel-art](scripts/licenses/mini-pixel-art.txt) and [U²-Net](scripts/licenses/u2net.txt). Check the terms for each additional checkpoint, voice or plugin you install.

The [showcase images](apps/web/public/showcase/) and [starter portraits](apps/web/public/presenters/) on `main` were generated from text prompts with Z-Image Turbo through ComfyUI.

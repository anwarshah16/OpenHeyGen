# Studio workflows and upstream modules

These features share the project store and provider interfaces. Project and media data stay in this browser. Remote writing, translation and speech depend on the source selected in Settings and may incur charges.

| Entry point | What works | Limits |
| --- | --- | --- |
| Narrated slides | Import a presentation, extract sentences from notes, write slides or ask a connected writer. Review headings, on-screen text, narration and order. Studio receives one scene per slide. | Up to 80 pages and 50 MB. PDFs keep page images and extract available text. PPTX imports editable text, speaker notes and the first supported picture. Use PDF for complex layouts. |
| Video Podcast | Choose cast and voices, swap speakers, upload a script or request a topic and draft. Label turns with Host: and Guest:, or with the names of two speakers. Review each cut in Studio. | A background image applies to the episode. Length and language guide the writer. Generation happens separately in Studio. |
| Avatar and Batch | Choose a locally illustrated presenter or a saved avatar. Assign a preferred voice, filter voice metadata and preview samples. | Voice tags depend on provider metadata. Matching uses description search. |
| Creative Studio | Import a script, draft text or original lyrics with the script source, choose a voice, set speed and gain, and download speech as WAV. | See [Creative Studio](creative-studio.md) for voice comparisons, pace controls, original music with a local API and silent video with a provider key. |
| Scene planner | Add pictures, documents and direct HTTPS text links through Add more. Review the storyboard before opening Studio. | Links need browser-readable plain text without redirects. Pictures become scene backgrounds. The writer receives document text only. |
| Brand Glossary | Launch the guided tour, preview individual pronunciations and phrases, and apply rules during speech and translation. | Use all-language rules for scenes without a language. Translation stops if the source drops protected placeholders. |
| Translate | Set a source language, replace the transcript, choose captions, background music and voice speed. Review results per target language. | Studio projects and finished clips have separate editing flows. See timed subtitles below. |
| My Templates | Save from the Studio project menu or select a project in Templates. Start new projects from independent snapshots. | Snapshots omit generated takes and notes. Media assets remain shared. |
| Brand | Add alternate logos, select the primary logo and keep pictures and clips with the kit. | The Studio panel inserts pictures and logos. Clips support preview and download only. |

See [Studio tools](studio-tools.md) for setup, consent and feature limits.

## Upstream credits

The web package pins each browser module. The lockfile records the dependency tree. Run `npm run notices` after changing versions.

- [MiniSearch](https://github.com/lucaong/minisearch) 7.3.0 (MIT) ranks original sentences for [local presentation summaries](creator-workflows.md#review-a-presentation).
- [Mozilla PDF.js](https://github.com/mozilla/pdf.js) 6.5.438 renders PDF pages with a local worker.
- [fflate](https://github.com/101arrowz/fflate) 0.8.4 reads the PPTX archive. The slide module resolves internal relationships.
- [DiceBear](https://github.com/dicebear/dicebear) core and avataaars 9.4.3 render synthetic avatars using [the Avataaars design](https://www.dicebear.com/styles/avataaars/).
- [Fuse.js](https://github.com/krisk/Fuse) 7.5.0 ranks available voice descriptions.
- [Driver.js](https://github.com/nilbuild/driver.js) 1.14.0 powers the glossary tour.

## Media tools

The shared file picker validates type, dimensions, duration and size. The local renderer needs WebCodecs and supports downloadable WebM, PNG and saved library assets. Generated HTML exports include their data, so review all contact information, notes and embedded media before sending them to anyone.

- [SpeexDSP](https://github.com/xiph/speexdsp) (BSD-3-Clause) and [speex-preprocess-wasm](https://github.com/sapphi-red/speex-preprocess-wasm) 0.4.0 (MIT) reduce noise in [Speech Cleanup](creator-workflows.md#clean-up-a-take).
- The [browser converter](media-conversion.md) uses [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) and [webm-muxer](https://github.com/Vanilagy/webm-muxer) (MIT) with [MP4Box.js](https://github.com/gpac/mp4box.js) (BSD-3-Clause), WebCodecs and Web Audio.
- [Pica](https://github.com/nodeca/pica) 10.0.3 (MIT) resizes images and applies unsharp masking. Video enhancement uses scaling and contrast. Neither performs neural reconstruction. Slow motion exports are silent.
- [Papa Parse](https://github.com/mholt/PapaParse) 5.7.2 (MIT) reads spreadsheet rows into editable project drafts. Other integrations import calendar greetings, documents and presentations or offer downloads and the system share sheet. These manual operations are independent of connected automation tools.
- Viewer choices exports a standalone HTML player with a timed question. It can seek, play another library video, open an HTTPS link or finish. A video it leads to can end with buttons to more videos, and always offers to watch it again or start over. The combined video limit is 100 MB.
- Video Remix applies a gallery filter to an uploaded clip. Search matches typed styles to presets. Recasting is a separate paid edit.
- Clipping can trim and crop manually, rank subtitle cues by keyword and punctuation, and burn SRT or WebVTT captions into WebM. Automatic transcription runs after explicit approval.
- Camera moves exports a camera move over a still portrait locally. Description-driven animation requires a paired runner and a separate charge confirmation.
- Business Card exports an HTML profile with a spoken greeting, keyword FAQ and email link. The portable HTML version can be used offline.

## Timed subtitles and transcription

Translate and AI Clipping share a speech worker. Choose a video under one hour and press Automatic transcription. Confirm before the browser downloads [Whisper Tiny](https://huggingface.co/onnx-community/whisper-tiny/tree/ff4177021cc41f7db950912b73ea4fdf7d01d8e7) in quantized form. The browser caches model files where available. The audio track stays local during transcription. Cancelling terminates the worker. Review the detected words, language and timing before publishing.

[Transformers.js](https://github.com/huggingface/transformers.js) 4.3.2 uses [ONNX Runtime Web](https://github.com/microsoft/onnxruntime/tree/8d85527a010e294a26b274749f74294b2a32cec5) in a dedicated worker. The runtime and WASM files ship with the app. The model is optional. Web Audio reads the soundtrack and mixes it to 16 kHz mono. Available decoders depend on the browser and operating system.

Translate accepts videos from disk, the local library or direct browser-readable HTTPS links. SRT and WebVTT preserve cue times. Plain text and Markdown distribute paragraphs by length. You can correct individual cues, export SRT or WebVTT, or burn captions into a WebM locally. Translation requests send subtitle text to the selected provider. Dubbing accepts recordings or a separate voice for each cue. Speech generation requires cost confirmation. The dub replaces the entire audio track, including music. See [local and mixed dubbing](creator-workflows.md#dub-a-video-on-this-device) for the WAV preview and WebM export. Long lines play faster to fit. The current dubbing limit is 200 cues and ten minutes.

## Brand systems

Read inline colors and font names from an HTTPS page that allows browser access, or open a saved HTML or CSS file. The importer skips external stylesheets and scripts. Approve any logo separately. Set body, label and title fonts from the menu or import a permitted WOFF2, WOFF, TTF or OTF file up to 8 MB. Font files live in the local brand system. Shared project files need a corresponding local brand system to reproduce that typography.

Motion presets use Studio’s existing entrance and exit effects. Openings and endings cover the first or last 45% of a scene. Lower thirds span the scene. Insert a preset through Studio’s Brand panel to create independent editable layers. Subsequent preset edits do not change previously inserted layers.

## Public pages and workspace navigation

Public pages use the `#/platform/` prefix so you can share their links separately from your workspace. See the [screenshot gallery](screens/README.md) for desktop and phone layouts. The public pages share the landing header and footer. The counters read this browser’s projects, avatars and exports.

| Hash route | Working handoff |
| --- | --- |
| `#/platform/ai-studio` | Edit a sample script, switch scenes on a real Studio canvas, then save an editable project or start blank. The sample portrait stays in the preview. |
| `#/platform/video-agent` | Enter a brief, select an orientation and duration, then review the choices in Scene planner before any generation. |
| `#/platform/video-translate` | Choose a local video or a direct HTTPS file and a target language. The verified media and language pass to Translate in memory. Video sharing pages require a local file. |
| `#/platform/avatars` | Start portrait creation or select a DiceBear presenter to open an editable project. |
| `#/platform/templates` | Filter by topic or search, preview the first scene, then open an independent copy. |
| `#/platform/integrations` | Search the shared tool registry. Each card opens its corresponding dialog or workspace destination. |
| `#/platform/enterprise` | Browse team use cases and start a matching template. Open branding, batch mode or project sharing. This deployment has no hosted enterprise accounts. |
| `#/platform/pricing` | Compare the free editor with adapter estimates by model, resolution, seconds and video count. Estimates cover animation alone. External services set their own rates. |

Press **Ctrl+K** or **Cmd+K** in the workspace or Studio to find pages, projects and exported videos. Filter by type, use the arrow keys and press Enter to open a result. Search also opens from the desktop sidebar, mobile top bar and Studio project menu. Studio checks pending saves, edit conflicts and active generation before leaving. The search index uses [Fuse.js](https://github.com/krisk/Fuse) 7.5.0 and remains in memory. The public presenter library reuses [DiceBear](https://github.com/dicebear/dicebear) 9.4.3.

The public homepage uses local still examples with motion and swipe navigation. Hosted login, sales booking, third-party sign-in, a commercial checkout and licensed promotional videos are outside this local implementation.

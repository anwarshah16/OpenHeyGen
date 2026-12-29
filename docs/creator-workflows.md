# Creator workflows

Use the [web studio](https://imagine-art.github.io/OpenHeyGen/) or a local copy. Projects, portraits and media stay in the browser profile and site where you saved them. Export a project file before moving to another browser or computer.

| Start with | Next step |
| --- | --- |
| A slide deck, PDF or notes | [Review the slides](#review-a-presentation) before sending them to Studio. |
| A script or storyboard | [Start on the homepage](#start-on-the-public-page) or [import a storyboard](#bring-a-storyboard-from-a-chat). |
| A recording | [Clean up the sound](#clean-up-a-take) and [animate an illustration](#animate-an-illustrated-presenter). |
| A photo | [Create an avatar video](#create-an-avatar-video) or [save a new look](#start-with-an-editable-presenter). |
| An editable project | [Time a layer](#time-a-layer-to-a-spoken-word), [add interactions](#build-and-test-interactions) or [translate the script](#translate-an-editable-project). |
| A finished clip | [Edit its captions](#use-the-video-tools) or [record a dub](#dub-a-video-on-this-device). |

## Choose a model

Start in [AI Sources](https://imagine-art.github.io/OpenHeyGen/#/settings). Choose **Images**, **Voice**, **Animation**, **Writing** or **Translation**. Browser links open tools that work with your recordings, illustrations, notes or translations. They remain available without an account or installed weights.

For local image generation, [run the launcher from source](local-models.md#run-the-latest-launcher-from-source) or use a download with the model picker.

- The desktop launcher opens the model picker before the editor. **Use the best model for my computer** checks for [Z-Image Turbo](https://huggingface.co/Comfy-Org/Z-Image-Turbo), licensed under Apache-2.0. If it is installed and fits, Creative Studio opens directly. **Continue without a model** opens Home.
- If the model is missing, review the size, then select **Download model**. The launcher displays progress while the local service checks the files. An interrupted download needs another click. Automatic selection never enables a paid service. [Desktop](screens/setup-1440.jpg) and [phone](screens/setup-390.jpg) examples use a simulated hardware report.
- **Choose a model** lists installed models and compatible downloads. SDXL and Stable Diffusion 1.5 have usage restrictions. They require a manual selection and downloading either requires explicit licence approval.
- Open [ComfyUI](https://www.comfy.org/download) separately to use local images. The desktop launcher passes its temporary connection in memory. A hosted page has no launcher session. **Advanced** contains manual pairing, external services, resolution and storage controls.
- **Pick the best available model** in AI Sources repeats the check. For voice and animation, connected local sources can report available stages. A still photo does not produce lip sync. **Use Google Colab** can import a finished file.

## Review a presentation

1. Open **Apps → Narrated slides**. Upload a PPTX or PDF up to 80 pages and 50 MB. PPTX retains editable text, the largest supported image and available speaker notes. Slides that are hidden in PowerPoint start unselected. PDF pages are images with editable narration.
2. Alternatively, [generate a presentation](https://imagine-art.github.io/OpenHeyGen/#/slides?write=1). **From notes** needs at least two sentences. Use blank lines to separate sections, or import TXT, Markdown, SRT or VTT. The [extractor](../apps/web/src/pages/slides/outline.ts) ranks sentences with [MiniSearch](https://github.com/lucaong/minisearch) 7.3.0 (MIT). It selects text from the notes and retains the full sentences for narration. Long sections split every five sentences. The ranking function is replaceable.
3. For a short topic, select **Script writer** and set the audience and tone. Connected writers receive a slide-specific request after any remote confirmation. **Write myself** accepts a heading and supporting lines per slide, with blank lines separating slides.
4. Review each slide, edit its heading, on-screen text and narration separately, then move, duplicate, add or remove slides. **Back to source** keeps the current review available until you start another review or leave the page. Save by opening the slides in Studio before reloading. Heading, body and accent are separate layers on text slides.
5. Check the Studio canvas for line wrapping and position. The preview is approximate. The local importer does not reproduce complex PowerPoint layouts, infer brand systems from the file, or generate images automatically.

## Start on the public page

Open the [homepage](https://imagine-art.github.io/OpenHeyGen/) or use the bare project path locally. Choose **+ → Bring in a file or URL** to add pictures, TXT or Markdown documents and SRT or WebVTT files. A direct HTTPS link can load publicly readable text with browser permission from the source site. The request omits cookies and refuses redirects. Use a file for private documents. You can also drop files on the prompt.

Select **Avatar → Browse public avatars** to use an illustrated presenter or select a saved portrait. The **Avatar** menu also offers three fictional portraits, Mina, Ellis and Jo. Confirm a portrait to add it to your browser library. Under **Script mode**, **My words** divides your text locally even when you have connected a writer. **Auto** uses the configured script provider after approval or divides the text locally if none is configured. These choices affect writing. Speech and face rendering have separate settings.

Choose **Open in Studio** below the prompt to use your own words directly. A blank line starts a scene. The selected presenter, shape and local attachments carry over. The public composer and workspace composer remember unfinished text and format in the current tab. **Clear draft** resets the public text and settings. Attachments stay in memory and must be reselected after reloading the page.

**Plan my video** carries the prompt, files and presenter into Scene planner for review. A set of pictures without words opens Studio directly with one background per scene. The empty composer uses the currently visible example. Public avatar selection adds the chosen presenter to the browser library.

**Match a reference video** in the attachment menu reads six frames from the opening of a local clip up to 250 MB. The composer displays the sampled color, size ratio, target duration and motion choice. A manual shape takes priority. Scene planner receives the style and duration. **Open in Studio** applies the color to scenes without picture backgrounds and adds a zoom effect when motion is detected. The reference video itself remains on your device. This is a style estimate, not a reconstruction of the clip.

### Edit a homepage example

Select one of the eight examples using the dots, arrows or a swipe. **Use this example template in Studio** opens three scenes with editable title layers and narration. The selected frame shape and presenter carry over. If neither is set, the example supplies its own shape and leaves the presenter free to choose. The browser saves a single copy of the featured image as the shared scene background. The sample uses a still image. Add a permitted presenter and a voice or recordings before generating a video.

For a storyboard review, leave the prompt empty and choose **Plan my video** without a connected writer, or select **My words** first. The example opens with editable scene titles, scripts and pictures. Move a scene, remove a picture, or edit the words, then select **Open in the studio**. The tab remembers edits and the bundled picture references through reloads. Attachments still need to be reselected after a reload. Entering your own text or attaching files uses the normal composer instead. A configured writer in **Auto** mode receives the example brief only after approval.

## Bring a storyboard from a chat

Open **MCP** in the main navigation. Choose a client, enter a brief and frame shape, then select **Copy prompt**. Paste it into your chosen chat and return its JSON using **Import JSON** or the text area. **Load example** supplies a three-scene ocean story for an offline trial.

Select a permitted portrait or keep **Text only**. Use **Preview scenes** and the numbered buttons to inspect each scene. **Save JSON** downloads a plain storyboard without presenter IDs or credentials. **Open in Studio** creates a project with separate narration and editable title layers. The browser accepts up to 60 scenes, 100 characters per heading and 4,000 per script. Changing the JSON or presenter clears the previous preview.

For desktop clients that support local commands, choose a client such as **Codex** and expand **Set up a local MCP server**. Download [openheygen-mcp.mjs](../apps/web/public/openheygen-mcp.mjs), enter its absolute path and copy the configuration into the client. It runs with Node.js 22 and the [MCP standard input and output transport](https://modelcontextprotocol.io/specification/2025-06-18/basic/transports). The tool `make_storyboard` validates supplied scenes and returns JSON. It cannot access the browser, save files, run models or submit a paid job. Transfer the result manually. The chat service may process the prompt you paste there.

## Manage permissions and test exports

Under **Platform → Portrait permissions → Manage permissions**, inspect the projects using a look, then choose **Withdraw permission** and confirm. New generation using this portrait will require permission again. Reopen **Review permission** and explicitly confirm the applicable statement to restore it. Other looks, existing takes and exports are unaffected. This local record does not authenticate a person or detect duplicate faces.

Under **Research → Test browser exports**, the browser uses WebCodecs to encode two one-second samples with a silent audio track. MP4 uses AVC and AAC. WebM uses VP9 and Opus. Each format gets its own download or failure message. These checks exercise 640 × 360 video at 24 frames per second. Larger projects can require more memory.

## Use the video tools

**Tools** opens the searchable directory at `#/tool`. These tools reuse the editor’s recording and consent controls, the [browser converter](media-conversion.md), Web Audio and the timed subtitle reader.

| Tool | Route | What to try |
| --- | --- | --- |
| [Speech Cleanup](https://imagine-art.github.io/OpenHeyGen/#/apps/ai-speech-cleanup) | `#/apps/ai-speech-cleanup` | Drop in an audio or video take, review suggested cuts, remove retakes, reduce noise and export a new copy. |
| [Audio to video](https://imagine-art.github.io/OpenHeyGen/#/tool/audio-to-video-converter) | `#/tool/audio-to-video-converter` | Upload a voice recording or record in the browser. Add a picture, waveform and title. Confirm permission, choose a shape and export. |
| [Image to video](https://imagine-art.github.io/OpenHeyGen/#/tool/image-to-video) | `#/tool/image-to-video` | Choose a photo, library item or the ocean example. Select a camera move, scrub the preview and export. Optional audio sets the duration. |
| [Text to video](https://imagine-art.github.io/OpenHeyGen/#/tool/text-to-video) | `#/tool/text-to-video` | Try a sample or paste text. Blank lines divide the script into scenes. Choose caption styling, then edit the scenes in Studio or review the script with Agent. |
| [AI captions](https://imagine-art.github.io/OpenHeyGen/#/tool/ai-captions) | `#/tool/ai-captions` | Upload a clip, import timed subtitles, add cues at the playhead or opt into local Whisper transcription. Seek, split, merge or retime cues and select one of five styles. Download SRT or VTT, or burn captions into the video. |

Audio and image exports support landscape, portrait and square at 24 frames per second. The picture is a still with an optional camera movement. For generated motion use Creative Studio and a compatible source. **Edit in Studio** transfers the image, recording and editable title. The waveform, camera move and clip timing belong to the direct export. Audio uploads are limited to 50 MB and ten minutes. Images are limited to 20 MB.

Captioned video export preserves the source track when it is decodable. MP4 and WebM availability depends on browser codecs. Try WebM if MP4 is unavailable. Local transcription requires a separate model download. A plain text transcript is timed by text length, so check the cue boundaries against playback. Download your work or save the rendered clip to the media library before leaving.

## Clean up a take

1. Choose **Tools → Recording cleanup** or **Apps → Enhance → Recording cleanup**. Drop in a recording up to five minutes and 250 MB. In Studio, choose **Clean up recording** on a scene with recorded narration.
2. Click the waveform to seek. Red marks show cuts. Adjust **Minimum pause** and **Quiet level** to identify long gaps. Click a cut’s time to hear it in context. Clear a checkbox to keep that part of the recording. For a retake, choose **Set start here**, **Set end here** and **Add cut**.
3. Under **Find filler words**, import SRT or WebVTT with individual cues such as “um”, “uh” or “you know”. Only short English filler-only cues are suggested. Alternatively, **Transcribe locally** asks before downloading [Whisper Tiny](https://huggingface.co/onnx-community/whisper-tiny) through [Transformers.js](https://github.com/huggingface/transformers.js) 4.3.2 (Apache-2.0). Speech stays in your browser. Whisper can skip fillers, so review the suggestions.
4. Pick the noise reduction strength and optional peak normalization. Select **Clean speech** and compare the original and the cleaned audio. Download a 48 kHz mono WAV or **Save to Media**. In Studio, **Use cleaned recording** creates a separate asset with the original speaker permission. Undo restores the original.
5. For video, export WebM or MP4 if your browser supports the codecs. The same cuts apply to both tracks. Video is re-encoded at 24 fps with a maximum long edge of 1920 pixels. Cuts can be visible. There is no automatic retake recognition or reconstruction of missing video frames.

The [replaceable filter interface](../apps/web/src/pages/cleanup/speech.ts) takes mono samples, rate, suppression level and a cancellation signal. A filter must preserve the sample count. The [default adapter](../apps/web/src/pages/cleanup/speex.ts) runs [SpeexDSP](https://github.com/xiph/speexdsp) (BSD-3-Clause) through [speex-preprocess-wasm](https://github.com/sapphi-red/speex-preprocess-wasm) 0.4.0 (MIT) in 20 ms blocks with delay compensation. The binary ships with the app. Noise reduction works best on steady background noise. The [browser converter](media-conversion.md) reads and writes the media tracks. See [bundled notices](../apps/web/public/third-party-notices.txt).

## Animate an illustrated presenter

1. Open **Tools → Talking Avatar** at `#/tool/talking-avatar`. Choose one of 12 illustrations. Before uploading audio, move **Preview expressions** to inspect the mouth and eye poses.
2. Choose **Upload audio** or **Record voiceover**. Review the recording and confirm permission. Select **Gentle** or **Lively**. Try a different character, add a title or customize the background. The preview follows playback and seeking.
3. Select **Export WebM** or **Export MP4**, then **Download** or **Save to library**. A compatible WebCodecs implementation is required.
4. To keep editing, choose **Edit in Studio**. Studio saves the presenter, voice recording, framing, title and animation setting. Keep **Still photo** in Motion Engine for browser-only animation. Select **Generate** to prepare the scene and preview it. For an existing public illustration open **Avatar → Voice animation** and choose a strength or **Off**. Changing the strength reuses the same generated narration.

DiceBear draws six poses per character using [Avataaars](https://www.dicebear.com/styles/avataaars/). The browser estimates speech energy across audio channels 24 times per second, picks a mouth position and blinks on the scene clock. This responds to any sound, so use a clean voice recording. It cannot recognize phonemes or infer the face of a real person. Uploaded portraits and edited looks remain static in this mode. If you choose another motion engine, its generated video takes priority. Studio project files retain the animation setting and illustration, with fresh permission required on a new device.

## Create an avatar video

Open **Avatar → Avatar Shots** or `#/avatar`. Choose an illustration or use **Browse all** to select a portrait you have permission to animate. The illustrated presenters support **Gentle** and **Lively** mouth movements in the browser. They use the recording’s volume. A photo remains still unless a compatible animation source is configured separately.

* Under **Script**, enter the words you want spoken. A blank line starts another scene. Choose a voice and video shape. **Generate** opens an editable Studio project. You can opt into prompt enhancement if a writing source is configured.
* Under **Audio**, upload an MP3, WAV or M4A up to 100 MB, listen to it and confirm whose voice it contains. You can also reuse a recording with permission already on file. Add optional caption text, then choose **Open in Studio**. A recording creates one scene. The file and permission are saved with the upload when you open the project.
* In Studio, review the inputs and cost, then generate the take. **Recent Creations** opens an existing project so you can edit it again.

| Input | Desktop | Phone |
| --- | --- | --- |
| Script | [Presenter gallery beside the script](screens/create-script-1440.jpg) | [Presenter strip below the script](screens/create-script-390.jpg) |
| Audio | [Recording controls and gallery](screens/create-audio-1440.jpg) | [Recording controls and gallery](screens/create-audio-390.jpg) |

## Start with an editable presenter

An empty library opens Public Avatars. Choose an illustration, or use **New avatar** to add a permitted portrait. On a personal card, the look count opens all versions. The photo starts a video. In **Edit appearance**, choose a preset or adjust brightness, contrast, saturation, warmth, shadows and highlights. Under **Framing**, zoom in to enable horizontal and vertical positioning. Compare before and after, name the look and select **Save as new**.

To take a portrait, choose **New avatar → Use webcam** (`#/avatars?new=camera`), or choose **Use webcam** in **Add a look**. Open the app over HTTPS or localhost, click **Start camera**, then **Take photo**. The preview lets you retake a shot or continue with **Use photo**. Confirm permission before saving. If camera access is unavailable, use the photo upload instead.

Capture requests video only. The camera stops when a frame is taken, when you leave the view or when the tab is hidden. The browser redraws the image locally using the same size and metadata checks as video frame import. This creates a still portrait. It does not record a voice, train a digital twin or capture motion.

Every version gets a separate portrait and avatar ID. Editing inside Studio selects the new version for that scene. Existing videos keep the previous version. The local identity group links variations, including those from **Add a look**. Project backups carry the appearances used in scenes. Library grouping and consent records stay local.

## Time a layer to a spoken word

Select a picture, text box or shape. Open **Layers → Script words** and choose **Show on** and **Hide after**. Each occurrence has its own position and time. Picking the same occurrence at both ends limits visibility to that word. For longer scripts, search the picker. **Manual** switches back to scene percentages. Script handles, layer effects, playback and export use the same timing.

Compatible voice timestamps take priority. Recording-only scenes and missing or mismatched timestamps use estimates. If an edit removes a chosen word, the previous timing stays active with a warning. Select a replacement or switch to Manual. Review cues on translated scripts and layers copied to different dialogue.

## Build and test interactions

Open **Interactivity** on any scene. Add a quiz with 2–12 answers and check every correct answer. The player uses radio buttons for one correct answer and checkboxes for several. A correct submission reveals any buttons for that scene. **Add button** jumps to another scene or replays the current one. **Add web link** opens an HTTPS destination in another tab. A scene supports up to 20 buttons. Jumps always enable **Wait for click**.

Use **Test interactions** to check the flow before generating. Missing destinations, invalid links and incomplete quizzes are flagged before rendering. Scene links survive reordering, translated copies and project file transfer. After generating the scenes, download interactive HTML. It contains the video, questions, answers and destinations. A linear MP4 or WebM contains only the video. Review external links before distribution.

## Translate an editable project

1. Open **Language versions → Select an existing project**. Choose languages and, if needed, select **Include on-screen text**. Under **Advanced Settings** you can replace the source transcript with one paragraph per scene and choose music, captions and speaking speed.
2. Press **Start** to enter translations manually. With a translation source connected, use **Translate** for automatic translation or **Enter translations** to work manually. The app asks for approval before sending text to a remote provider.
3. Review each language and complete every field. If a request fails, press **Translate** again to request the missing languages. Completed translations and edits stay in this tab, including after a reload when session storage is available. Reselect a language to see its draft.
4. Choose a voice and create the copies. If saving stops partway through, retry the remaining languages. The app checks the original project revision before saving. If someone changed the original, reopen it and review the changes before discarding obsolete drafts.

Each copy retains scene links and layout. Generate new speech and animation for the translated dialogue. The project draft is local to this tab. Keep a separate copy of important work before closing it.

## Dub a video on this device

1. In **Translate**, open a finished video and import an SRT, WebVTT, text or Markdown script. Optional automatic transcription needs a model download.
2. Select **Create a manual translation** and choose a language. Each copy starts with the source text and timing. Alternatively, choose target languages at the top and run an approved translation provider.
3. Correct text and times. **Split** divides words and time at the midpoint. **Merge next** keeps the first voice. Remove recordings before splitting or merging their cues.
4. Choose a default dubbing voice or override individual cues. **Attach recording** uses authorized audio up to 25 MB per cue. Recordings stay in the browser. Assign a recording to every cue to skip voice generation entirely.
5. **Preview dub** assembles a 48 kHz mono track. Download WAV or use **Dub and export WebM**. The same preview is reused for unchanged cues in the open language. Long recordings play faster to fit, which can change pitch. Keep the tab open and download results before leaving or switching languages. New voice requests require confirmation and may incur charges.

The dub supports up to 200 non-overlapping cues over ten minutes. Subtitle downloads also work without generating speech. WebM rendering needs a compatible browser with WebCodecs. [Studio tools](studio-tools.md) covers the separate optional lip-sync pass.

## Use a Colab result

Choose **Use Google Colab** and **Make a picture or clip**, download the notebook and open Colab in another tab. Use **File → Upload notebook** and select a GPU runtime. Read the model requirements in step 1 and review the licences before downloading any weights. Step 3 saves a picture or short clip to your device. Use step 4 and disconnect the runtime when finished.

Return to the same dialog and select **Import Colab result**. Review the preview. The Studio Media dialog applies an image as a background or inserts a video as a silent layer in the current scene. Creative Studio and AI Sources offer **Open in a new video**. The Vite build includes the notebook and its licence and attribution files under `notebooks/`, so the download uses the same revision as the site.

Open [Google Colab](https://colab.research.google.com/) separately. The studio uses a manual file transfer. Review [Google’s usage guidance](https://research.google.com/colaboratory/faq.html) before selecting a hosted GPU. Keep the optional Drive cache off for a temporary session. If a free GPU is unavailable, disconnect and use the local tools.

| Step | Desktop | Phone |
| --- | --- | --- |
| Choose a task | [1440 px](screens/colab-choices-1440.jpg) | [390 px](screens/colab-choices-390.jpg) |
| Notebook | [1440 px](screens/colab-notebook-1440.jpg) | [390 px](screens/colab-notebook-390.jpg) |
| Picture | [1440 px](screens/colab-picture-1440.jpg) | [390 px](screens/colab-picture-390.jpg) |
| Video | [1440 px](screens/colab-video-1440.jpg) | [390 px](screens/colab-video-390.jpg) |

## Workflow screenshots

| Flow | Desktop 1440 × 860 | Phone 390 × 860 |
| --- | --- | --- |
| Edit the espresso example in Studio | [Studio](screens/creator/featured-studio-1440.jpg) | [Studio](screens/creator/featured-studio-390.jpg) |
| Review the ocean example in Video Agent | [Agent](screens/creator/featured-agent-1440.jpg) | [Agent](screens/creator/featured-agent-390.jpg) |
| Choose a model or browser tool | [AI Sources](screens/preview/settings-1440.jpg) | [AI Sources](screens/preview/settings-390.jpg) |
| Start from notes, a writer or manual slides | [Create slides](screens/preview/slides-write-1-1440.jpg) | [Create slides](screens/preview/slides-write-1-390.jpg) |
| Clean up a recording | [Speech Cleanup](screens/preview/apps-ai-speech-cleanup-1440.jpg) | [Speech Cleanup](screens/preview/apps-ai-speech-cleanup-390.jpg) |
| Animate an illustrated presenter | [Talking Avatar](screens/preview/tool-talking-avatar-1440.jpg) | [Talking Avatar](screens/preview/tool-talking-avatar-390.jpg) |
| Import a storyboard and preview a scene | [Storyboard](screens/creator/storyboard-1440.png) | [Storyboard](screens/creator/storyboard-390.png) |
| Add files to a prompt | [Attachments](screens/creator/oh-tools-attachments-1440.png) | [Attachments](screens/creator/oh-tools-attachments-390.png) |
| Turn the ocean image into a clip | [Preview](screens/creator/oh-tools-image-1440.png) | [Preview](screens/creator/oh-tools-image-390.png) |
| Edit captions and export subtitles | [Caption editor](screens/creator/oh-tools-captions-1440.png) | [Caption editor](screens/creator/oh-tools-captions-390.png) |
| Review an incomplete translation | [Review](screens/creator/translation-retry-1440.png) | [Review](screens/creator/translation-retry-390.png) |
| Choose the word that reveals a layer | [Picker](screens/creator/layer-1440.png) | [Picker](screens/creator/layer-390.png) |
| Review a webcam portrait | [Review](screens/creator/oh-webcam-1440.png) | [Review](screens/creator/oh-webcam-390.png) |
| Adjust a portrait and save a new look | [Appearance](screens/creator/appearance-1440.png) · [Looks](screens/creator/looks-1440.png) | [Appearance](screens/creator/appearance-390.png) · [Looks](screens/creator/looks-390.png) |
| Preview a quiz | [Quiz](screens/creator/quiz-1440.png) | [Quiz](screens/creator/quiz-390.png) |
| Import a Colab result | [Import](screens/creator/colab-1440.png) | [Import](screens/creator/colab-390.png) |
| Save a translated soundtrack | [Render](screens/creator/rendered-1440.png) | [Render](screens/creator/rendered-390.png) |

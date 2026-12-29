# Connect a local model

For a small image or English voiceover, try a browser model first. Larger images use [ComfyUI](https://www.comfy.org/download) and the image runner. Animating a photograph with a local model uses a separate [avatar runner](#connect-a-voice-or-talking-photo-model).

## Try a browser model

Open the [web studio](https://imagine-art.github.io/OpenHeyGen/). These tools run on your device. You need an internet connection for the first download and whenever the browser needs to replace missing files.

| Task | Where to start | Approximate first download |
| --- | --- | ---: |
| Draw a 16 × 16 PNG | **Creative Studio → Image → Pixel art**. Try “a red apple with a green leaf” and choose **Generate**. | 36 MB |
| Read an English script | **AI Sources → Voice → Choose a model → Kokoro English**. In **Creative Studio → Voice**, enter up to 2,000 characters, pick a voice and choose **Generate**. | 97 MB |
| Draft an English script | **AI Sources → Writing → Choose a model → SmolLM2 English**. Choose **Draft a script** and review the scenes before using them. Real model output remains unverified. | 367 MB |

To enlarge a sprite with crisp edges, run **Pixel sticker** in [Workflows](tools/workflows.md). To make a presenter video without downloading a model, [record your own narration](getting-started.md).

## Pick an image model

1. [Download OpenHeyGen](https://github.com/imagine-art/OpenHeyGen/releases/latest) for your computer. Extract the whole folder. The package includes Node.js and the editor. Install ComfyUI separately for local image generation.
2. Open **Start OpenHeyGen.command** on macOS, **Start OpenHeyGen.cmd** on Windows or **Start OpenHeyGen.sh** on Linux. Keep the launcher window open. The browser opens the editor and connects to its image runner automatically.
3. Choose **Use the best model for my computer**. If **Start ComfyUI** appears, select it and finish setup in the ComfyUI window. For a manual installation, open ComfyUI yourself and choose **Check again**. If the picker is missing, see [launcher versions](troubleshooting.md#the-model-picker-or-provider-shortcut-is-missing).
4. Review the suggested model, size and licence. Select **Download model** if needed and wait for verification. The runner checks file sizes and SHA-256 digests before installing downloads. For an existing model, use **Choose a model**.
5. In **Creative Studio → Image**, select **Full detail**, enter a description and choose **Generate**. Try “a kitchen table beside a sunny window, small pot of basil”. Choose **Download image** or **Use as background in a new video**. To use it in an existing scene, open **Media** in Studio, select the saved picture and choose **Use as background** or **Add to scene**.

You can choose **Continue without a model** at startup. To return, open **AI Sources → Images** and choose **Pick the best available model** or **Choose a model**.

### Check memory and disk space

The [model picker](../runtime/models.mjs) uses these estimates for one image at a time. Other programs can reduce available memory. Only Z-Image Turbo is selected automatically. The Stable Diffusion downloads require manual selection and acceptance of their usage restrictions.

| Model | Dedicated GPU memory + system RAM | Apple unified memory | Download | Free disk |
| --- | ---: | ---: | ---: | ---: |
| Z-Image Turbo | 8 GiB + 16 GiB | 24 GiB | 12.2 GB | 14 GB |
| SDXL Base 1.0 | 8 GiB + 8 GiB | 24 GiB | 7 GB | 8 GB |
| Stable Diffusion 1.5 | 4 GiB + 8 GiB | 16 GiB | 4.3 GB | 6 GB |

With the recommended Z-Image Turbo model, **Draft** uses a 512 px long edge. **Full resolution** produces 768 × 768 at **1:1**, 1024 × 576 at **16:9** or 576 × 1024 at **9:16**. See the [image runner guide](../runtime/README.md) for model files and licences.

### Run the latest launcher from source

Use Node.js 22.23 or later for the image runner. If you already have the current source, start at `npm ci` in the repository root.

```sh
git clone https://github.com/imagine-art/OpenHeyGen.git
cd OpenHeyGen
npm ci
npm ci --prefix runtime
npm run build
node runtime/launch.mjs
```

The launcher normally opens [the local studio](http://127.0.0.1:4933/). Press Ctrl+C in the launcher window to stop it. Rebuild after changing the web app. To [start a provider session](provider-keys.md#use-your-own-provider-account), replace the last command with `node runtime/launch.mjs --with-provider`.

### Pair the web studio manually

Use this option to keep working in the web studio with the projects stored there. Open ComfyUI first for local images. If you use a [provider through the image runner](provider-keys.md#configure-the-image-runner-manually), set its environment variable before starting the runner.

From the repository root with Node.js 22.23 or later, run the install command once, then start the runner.

```sh
npm ci --prefix runtime
node runtime/server.mjs
```

1. In the [web studio](https://imagine-art.github.io/OpenHeyGen/#/settings?stage=image&advanced=1), open **AI Sources → Advanced → Image creation** and select **ComfyUI** or the provider marked **via image runner**.
2. Copy the private token from your own runner window into **Pairing token** and choose **Connect image runner**. Allow local network access if prompted. Keep this token private. It can authorize downloads and paid jobs.
3. For ComfyUI, check **Hardware**, **Free space** and the connection status. Select an **Installed checkpoint** or review the suggested download. Choose **Refresh status** if you installed files separately.

The standalone image runner listens at `127.0.0.1:8789`. **Disconnect** or reload the hosted page to clear its pairing. Restarting the runner replaces the token. [Self-hosting](self-hosting.md) covers other site addresses.

## Connect a voice or talking-photo model

The avatar runner works with local commands and local HTTP services. A Mac can offer installed system voices. Review the [system voice restrictions](../apps/runner/README.md#what-you-get) before using them, especially for public videos. Windows and Linux can add [offline English voices](../apps/runner/README.md#offline-english-voices) with `npm run voices`, or use another speech plugin. Every platform needs a plugin to animate a photo with this runner.

1. Install the model you intend to run. Follow the [plugin guide](../apps/runner/README.md#add-a-plugin) to copy a matching template into `apps/runner/plugins.local` and replace the `FILL_IN` values. Only install plugins you trust.
2. From the repository root, use Node.js 22.18 or later. Run `npm ci` on a fresh checkout, then `npm run local`. The terminal lists the loaded plugins and prints an access token.
3. Open the address it prints, normally [127.0.0.1:7717](http://127.0.0.1:7717/). In **AI Sources → Advanced**, select **Local runner** under **Voice**, **Animation** or both. Paste this runner's access token into **Token** and choose **Test connection**. The two tasks can share one connection.
4. Choose a voice or presenter in Studio and try a short scene. Check the listed capabilities if a task is missing. The image runner's pairing token only works with the image runner.

## Other ways to generate media

- **Local video.** The Wan option in **Creative Studio → Video** has its own hardware check and [model files](../runtime/workflows/VIDEO.md). A working image model alone cannot generate clips. A full local Wan render remains unverified.
- **Google Colab.** In **AI Sources → Images**, choose **Use Google Colab → Make a picture or clip**. Download the [notebook](../runtime/Studio-Colab.ipynb), upload it to Colab and follow its steps interactively. Download the result, close the runtime and return to **Import Colab result**. Files and prompts you enter there go to Google. GPU availability and charges depend on your account.

[Troubleshooting](troubleshooting.md) · [Provider keys](provider-keys.md) · [Manual](README.md)

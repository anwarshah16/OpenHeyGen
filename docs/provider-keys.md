# Connect a provider key

Choose a provider for each task in **AI Sources**. For example, you can use your own recording and pay only for photo animation. For [images through the desktop launcher](#use-your-own-provider-account), the key stays with the local runner. For [direct connections](#connect-in-ai-sources), the browser handles the key.

| Task | Directly in AI Sources | Through the image runner |
| --- | --- | --- |
| Image creation | ImagineArt | fal, Replicate, ImagineArt |
| Creative Studio paid video | — | fal |
| Animation of a photo | ImagineArt, fal | — |
| Voice | ElevenLabs, fal, compatible servers (not OpenAI itself) | — |
| Script writing and translation | OpenAI or compatible | — |

For images, **ImagineArt** and **ImagineArt via image runner** are separate choices. Likewise, a fal key entered under **Voice** only configures the direct connection. Paid video uses the key in the image runner.

## Use your own provider account

1. Get an API key from [fal](https://fal.ai/dashboard/keys), [Replicate](https://replicate.com/account/api-tokens) or [ImagineArt](https://platform.imagine.art). Use a separate key with a spending limit if your provider offers one.
2. Close any previous launcher window. In the extracted [desktop package](https://github.com/imagine-art/OpenHeyGen/releases/latest), open **Start with provider.command** on macOS, **Start with provider.cmd** on Windows or **Start with provider.sh** on Linux. If the shortcut is missing, [launch from source](local-models.md#run-the-latest-launcher-from-source) with `node runtime/launch.mjs --with-provider`.
3. Use the arrow keys to choose the provider and press Enter. Paste your API key in the masked prompt and press Enter. Escape cancels setup.
4. Keep the window open. In the studio, confirm the selected provider, choose **Create an image** and select **Full detail**. Check the price in your provider account. Enter a description and select **Generate** to review the request.
5. When finished, stop the launcher with Ctrl+C. This ends the session. The launcher keeps the prompted key in memory and leaves it out of browser storage and settings files.

The launcher starts without validating your key or checking your credits. The provider receives your prompt once you confirm generation and may charge you. You can use these hosted models without installing ComfyUI.

### Configure the image runner manually

If you use a checkout, set the appropriate variable in the environment of the process that starts the runner. Keep keys out of frontend builds, Git, URLs and screenshots.

| Image source in **AI Sources → Advanced → Image creation** | Runner environment variable |
| --- | --- |
| fal via image runner | `FAL_KEY` |
| Replicate via image runner | `REPLICATE_API_TOKEN` |
| ImagineArt via image runner | `IMAGINEART_API_KEY` |

Follow [manual pairing](local-models.md#pair-the-web-studio-manually). Enter the runner's temporary **Pairing token** in the browser. Keep the provider key in the runner environment. After changing it, restart the runner and pair with the new token.

## Connect in AI Sources

1. Open [AI Sources](https://imagine-art.github.io/OpenHeyGen/#/settings) in a studio you trust. Choose **Advanced**, then find the task from the table above.
2. Under **Your own API key**, choose the provider and review **What is sent** and **Estimated cost**. Choose **Get a key** if needed.
3. Enter the key in **API key** and fill in any model or server settings. Changes save as you type. If several tasks use the same provider, the first task shows the connection fields.
4. Leave **Remember on this device** off for a tab-only session. Select **Test connection**. A successful check does not establish your balance or confirm that every model will run.
5. Try one short scene. Check the source and cost before generating. Voice previews can also use credits.

### Provider settings and data

- **ElevenLabs** needs access to read voices and generate speech. Enable creation or conversion only for the tools you use. Speech sends the script and selected voice. Voice tools may also send a recording or description.
- **fal** receives the script for speech. Animation uploads the photo and audio for the model provider. Anyone with the uploaded file links can open them. The app requests a one-day expiry.
- **ImagineArt** receives a description for an image, or the portrait, narration and motion instructions for animation. Review uploaded files in your provider account and remove them there when finished.
- **OpenAI or compatible** sends text and the configured key to the **Server address**. Check that address before entering a key. For a compatible server, use its API base address and model names. Writing and translation require structured JSON output from `/chat/completions`. Speech needs `/audio/speech` and a comma-separated list of supported **Voice names**, on a server other than OpenAI. A local server may accept requests without a key. It must allow requests from the studio's site.

### Remove a saved key

Select the provider under **Advanced** and choose **Forget what I entered**. This clears the connection fields for that provider. Revoke a compromised key at the provider too.

By default the browser uses session storage, which can return if it restores a closed tab. **Remember on this device** uses local storage until you remove the credentials. Other pages on the same origin can access that storage. GitHub Pages projects under one `owner.github.io` share an origin. Use a dedicated site you control or a local copy for sensitive work.

[Interrupted requests](troubleshooting.md#a-paid-request-was-interrupted) · [Local models](local-models.md) · [Manual](README.md)

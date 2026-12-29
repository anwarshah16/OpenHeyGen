# Stages and providers

Open **AI Sources** to choose each stage. For a first local image, [start the desktop app](../local-models.md#pick-an-image-model). For small illustrations and English narration, the [browser tools](../creative-studio.md) run in Chrome after their model files are available.

## What each adapter does today

The [adapter registry](../../packages/providers/src/index.ts) connects these sources. Some Creative Studio and editing tools, including pixel art and subject cutout, run separately from the stage adapters. For hosted services, [connect a provider](../provider-keys.md) and check that your account has access to the chosen model.

| Source | Voice | Talking photo | Script | Translation | Image | After an interruption |
|---|---|---|---|---|---|---|
| Still photo | | The photo stays still | | | | Nothing to collect |
| Kokoro English | English | | | | | Generate a new take |
| SmolLM2 English | | | English draft | | | Start a new draft |
| Local avatar runner | English after `npm run voices`, macOS voices, or through a plugin | Through a plugin | | | | Collects the same job |
| Image runner | | | | | ComfyUI or a session with fal or Replicate | Check provider history before retrying a paid request |
| ImagineArt | | 1 to 60 seconds, 480p or 720p | | | Yes | Collects the same video job |
| ElevenLabs | Yes, with word timing | | | | | Asks before sending again |
| OpenAI-compatible server | Yes, except from OpenAI itself | | Yes | Yes | | Asks before sending again |
| fal | Two speech models | Up to 60 seconds with the default model | | | | Collects the same video job |

[SmolLM2 English](../local-writer.md) may need a 367 MB download. [Browser dependencies](../production-dependencies.md) explains how the writing and transcription workers are packaged.

## Examples

| Tool | Where it runs | Sample output |
| --- | --- | --- |
| Z-Image Turbo | Local launcher with a separate ComfyUI installation | [768 × 768 PNG](../local-runs/image.png) |
| Mini Pixel Art | Browser | [16 × 16 sprite](../local-runs/pixel.png) and [masked edit](../local-runs/edit.png) |
| U²-Net small | Browser | [Cutout](../local-runs/cutout.png) and [mask](../local-runs/cutout-mask.png) |
| Kokoro-82M | Browser | [English speech](../local-runs/speech.wav) with the Heart voice |

The [narrated postcard](../workflows.md#examples) combines speech and an illustrated character using browser video composition. Generating a clip from a text prompt uses a separate [local video setup](../../runtime/workflows/VIDEO.md).

## Cost estimates

Open [Models and rates](../../README.md#models-and-rates) to compare the available models and see when prices were last updated.

Studio uses the selected provider’s adapter to estimate charges where possible. For example, the [ImagineArt adapter](../../packages/providers/src/adapters/imagineart.ts) rounds animation duration up to the next whole second. The [fal adapter](../../packages/providers/src/adapters/fal.ts) estimates animation using the default model and speech by the number of characters. A custom endpoint can have a different rate.

Review your account’s current pricing before starting a job. Generating narration and animating a photo can incur separate charges. If a connection drops, [check the earlier request](../troubleshooting.md#a-paid-request-was-interrupted) before submitting another one.

## Known limits

- **ImagineArt** uses the [official SDK](https://github.com/imagine-art/imagine-js) inside the paired local runner. The browser reads public prices without a key and stores returned media. Cancel stops polling. Accepted jobs can still be billed.
- **fal's default model** ignores movement directions. The app says so and leaves them out.
- **OpenAI-compatible servers** vary in their speech models and available voices. Choose a model your server offers. OpenAI shuts down `tts-1`, `tts-1-hd` and `gpt-4o-mini-tts` on 6 January 2027, and their replacement does not run on `/audio/speech` ([OpenAI's list](https://developers.openai.com/api/docs/deprecations)). The app therefore does not use OpenAI's own address for voices. Scripts and translation still work there.
- **Replicate** uses the [image runner adapter](../../packages/providers/src/adapters/image-runner.ts). Use [Start with provider](../provider-keys.md#use-your-own-provider-account) in packages that include the shortcut or [launch from source](../local-models.md#run-the-latest-launcher-from-source). Choose Replicate for that session.
- **Browser access** depends on the provider and the website origin. A successful connection check does not guarantee that uploads and generation are available.

## What an adapter must provide

The [provider contract](../../packages/contracts/src/provider.ts) defines what each adapter supplies.

- A manifest identifies where the source runs, which stages it offers, its settings and what data it receives.
- A readiness check reports whether the source can be used. A local capability check alone cannot validate a provider account.
- Each stage exposes its limits, estimates where available and its implementation.
- Job records distinguish a pending submission, a job number that can be collected, and a completed request.
- Provider errors use shared categories and describe recovery without including secrets.

See [Safety and licences](safety-and-licences.md#model-licences) for model notices and [runner modules](../runner-modules.md) for the image runner’s separate adapter contract.

# Safety and licences

## Working with faces and voices

Use your own media, an illustrated presenter or a portrait and recording you have permission to use. Agree on the intended audience and use before sharing a project or sending media to a provider.

- The [scene checks](../../packages/studio-core/src/project.ts) look for permission records for portraits and recordings. A local confirmation records your answer. It cannot verify someone’s identity.
- Review [permissions in Identity Vault](../creator-workflows.md#manage-permissions-and-test-exports) to withdraw permission for a look. Review [what happens to existing copies](data-and-deletion.md#what-deleting-covers).
- For voice creation and conversion, review the extra consent and account requirements in [Studio and voice tools](../studio-tools.md#avatars-and-voices).
- Studio draws an **AI-generated** label by default. Check the [export settings](../../apps/web/src/editor/controls.tsx) and the final video before sharing. Follow the disclosure rules for your audience and publishing platform.

## Before connecting a service

Under **AI Sources**, review which inputs the selected provider receives. Paid animation can send both the portrait and the narration. [Provider keys](../provider-keys.md) explains where credentials are kept and how to remove them. Keep keys and private files out of public issues and screenshots.

A local runner plugin executes code with your account’s permissions. Review its source and commands before installing it. Report security concerns through [private vulnerability reporting](../../SECURITY.md).

## Model licences

Check the licence for each part of a workflow, including the code, model weights, voices, encoders and any additional files. A provider’s hosted terms can differ from the terms for running weights locally. The project’s [Apache-2.0 licence](../../LICENSE) covers OpenHeyGen’s own code.

| Component | Where to check |
| --- | --- |
| English speech | [Kokoro notice](../../scripts/licenses/kokoro.txt) and [pronunciation dictionary](../../scripts/licenses/cmudict.txt) |
| English speech in the avatar runner | [Offline voices](../../apps/runner/README.md#offline-english-voices), downloaded only by `npm run voices` |
| Pixel art | [Mini Pixel Art notice](../../scripts/licenses/mini-pixel-art.txt) |
| Background removal | [U²-Net](../../scripts/licenses/u2net.txt) and [rembg](../../scripts/licenses/rembg.txt) |
| Local script drafts | [SmolLM2 notice](../../scripts/licenses/smollm2.txt) and [the pinned model](../local-writer.md#model-and-limits) |
| Transcription | [Whisper Tiny weights](https://huggingface.co/onnx-community/whisper-tiny/tree/ff4177021cc41f7db950912b73ea4fdf7d01d8e7) and [browser dependencies](../production-dependencies.md) |
| Local images | [Z-Image Turbo components and workflow](../../runtime/workflows/README.md) and [manual Stable Diffusion choices](../../runtime/README.md#how-it-chooses) |
| Local clips | [Wan component lists and pack details](../../runtime/workflows/VIDEO.md) |
| macOS system voices | [Avatar runner guidance](../../apps/runner/README.md#what-you-get) and the terms for your macOS version |

For a custom [runner plugin](../../apps/runner/README.md#add-a-plugin), record `code`, `weights`, `commercialUse` and `verifiedFrom` under `license` in `plugin.json`. See the [talking-photo example](../../apps/runner/examples/talking-photo-command/plugin.json). Keep required notices with the files you redistribute.

[Third-party notices](../../THIRD_PARTY_NOTICES.md) · [Browser notices](../../apps/web/public/third-party-notices.txt) · [Sample image credits](../production-dependencies.md#sample-images)

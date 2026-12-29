# Browser workflows

Run these features from the web app. Projects, video exports and media use the existing Studio store. Browser storage is local to one origin. Clearing it removes the local records.

## Projects, sharing and review

Use **Share** on a project to prepare an editable copy or the last finished video. **Invite people** opens the same chooser. Editing imports a separate project with a fresh ID and the usual portrait permission checks. Watching shares only the rendered file. Links embed up to 1 MB in the URL fragment. Anyone with a link can extract its contents. Links can appear in history, can be truncated by messaging software and cannot be revoked. A localhost address requires the recipient to have the app at the same local address. Use file download or device sharing for larger exports.

Select projects to include current and future exports in a collection, or add individual videos from **Exported Videos**. **Download web page** saves up to 200 MB of a collection as one HTML file to send or host yourself. A watch page supports timestamped comments and seeking, reactions, and a JSON download in **Insights**. Counts use the most recent 1,000 local play sessions and 5,000 reactions. The chart uses the last start or pause of each unfinished play. Recipients can save a shared clip locally and return their feedback file. There are no synchronized accounts, global counters or access controls.

## Assistants and generation

**Ask Vee** searches pages locally and can make a portrait copy of the latest project. Drafting requires a configured script writer. Speech recognition is optional and the browser may use a network speech service.

In **Scene planner** switch Auto-pilot to Chat to clarify the audience. Without a writer, use `Scene 1: revised words` to edit a numbered scene. Writer-backed chat includes the earlier conversation and current storyboard. Illustration uses the selected image provider after a cost prompt. Generated pictures override attachments at the same scene number. Intro titles and caption presets are editable in Studio. Recreate samples six frames within the first twelve seconds locally. It approximates framing, mean color and motion and caps the requested script duration at two minutes. It does not identify people or reconstruct shots.

**Batch mode** checks scene readiness and provider choices, asks for approval of the estimated total, then generates scenes and renders videos sequentially. Full body sends motion instructions to a compatible provider. Results depend on the source portrait and model. Closing the tab interrupts work. **Review and resume** reloads the queued project IDs and asks again. Finished exports are skipped. Check any unconfirmed provider requests in Studio before retrying. Already sent work may be charged. Web Locks guard against simultaneous runs where supported.

## Connections and cards

**Integrations → Automation Tools** accepts a user-selected CSV, calendar or script, up to 100 entries. Pick an avatar and voice, approve the batch, then optionally confirm an HTTPS notification. **Webhooks** also sends an existing export's completion event. The receiver must accept cross-origin JSON POSTs. The request omits browser credentials, does not follow redirects and contains only the event name, local video ID, title, duration, MIME type and creation time. Delivery stops at the first failure. Receivers can deduplicate by video ID. There is no persistent folder watcher, public endpoint or background service.

**Web Interface** opens a per-tab browser API for trusted scripts. Enable it in the dialog, then call `window.openHeyGen.projects()`, `importCopy(jsonText)` or `render(id, onProgress)`. Rendering requires finished takes and returns a Blob. Closing the dialog disables the API and aborts active renders.

**AI Business Card** lets visitors ask questions in a standalone HTML file. Only prepared topic answers can be returned. Browser speech is the default. The optional generation path uses the batch queue to embed a recorded avatar greeting and up to ten answer clips. The file contains the portrait, contact information, answers and clips. Check consent before distributing it. The card does not open a public site or stream a live model. Interrupted generation leaves saved projects in Batch mode. The builder does not automatically reassemble a card after reloading.

## Reused modules

The app uses its existing provider contracts, Studio generator, render pipeline, storage and permission checks. Browser dependencies already pinned in the web workspace include [Fuse.js 7.5.0](https://github.com/krisk/Fuse) for tool search, [MP4Box.js 2.6.0](https://github.com/gpac/mp4box.js) for MP4 presentation times and [Papa Parse 5.7.2](https://github.com/mholt/PapaParse) for CSV intake. No additional service or package installation is needed for these workflows.

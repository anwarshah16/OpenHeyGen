# Data and deletion

Save a project file and download important exports before clearing browser storage. Use the same browser profile and site address to return to saved work. Changing the hostname, port or protocol opens a separate library. For example, `localhost` and `127.0.0.1` are different hosts.

## Where data lives

| Data | Location | What to keep in mind |
| --- | --- | --- |
| Projects, avatars, templates, brand kits and media | [IndexedDB](../../packages/studio-core/src/store.ts) in this browser | A project copy can share assets with its original. |
| Uploaded voice and portrait permissions | Local records for the corresponding media | An [editable project import](../../apps/web/src/pages/projects/project-file.ts) requires confirmation for newly imported identities. |
| Pending requests | Local job records | Some providers let the studio resume a job from a saved identifier. Check the provider’s history before retrying. |
| Direct provider credentials | [Session storage or local storage](../../apps/web/src/settings.ts) | **Remember on this device** keeps the credentials across sessions. Other pages on the same origin can access that storage. |
| Image runner pairing token | In memory | Manually paired pages need a new connection after reload. Restarting the runner invalidates its previous token. |

See [Provider keys](../provider-keys.md) for the distinction between a direct connection and a key supplied in the desktop launcher. The [avatar runner](../../apps/runner/README.md#safety) also has its own token on disk.

## What deleting covers

| Action | Removed | Kept |
| --- | --- | --- |
| Move a project to Trash | Its entry in the active project list | The project and its media. Restore it from Trash. |
| Permanently delete a project from Trash | The project and its unused assets, including earlier recordings and generated takes | Finished exports and files still referenced by other projects, brand kits, workflows or avatars |
| Withdraw portrait permission | Approval for new uses of that look | Previously made takes, exports and separate looks |
| Choose **Forget what I entered** for a provider | Saved connection fields for that provider | The provider account and its API key. Revoke the key at the provider when needed. |
| Choose **Delete all local data** in AI Sources | Local projects, exports, media, job records, avatars, brand kits and studio settings | Downloaded files, local runner files, provider uploads and copies you shared |

[Project deletion](../../apps/web/src/pages/common/projects.ts) checks for shared assets. The [local reset](../../apps/web/src/pages/settings/wipe.ts) clears studio records in this browser. Close other studio tabs before resetting. Browser model caches and separately installed weights may need separate cleanup.

## Copies outside the studio

- For provider uploads, check the service’s retention settings. The [ImagineArt adapter](../../packages/providers/src/adapters/imagineart.ts) sends uploads to your account. The [fal adapter](../../packages/providers/src/adapters/fal.ts) requests a one-day expiry. OpenHeyGen cannot verify deletion at the service.
- [Shared project links and exported files](../browser-workflows.md#projects-sharing-and-review) can be copied by recipients. Deleting the original does not recall those copies.
- A [render file](../../apps/runner/README.md#render-a-saved-studio-job) contains source media, generated takes and permission details. Treat it as private and delete it separately when finished.

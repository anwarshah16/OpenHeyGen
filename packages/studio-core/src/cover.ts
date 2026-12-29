import { FRAME_SIZE, type Project, type Scene } from '@openheygen/contracts';
import type { StudioStore } from './api.ts';
import { loadBrand } from './brand-fonts.ts';
import { sceneDuration } from './captions.ts';
import { avatarKey, drawFrame, loadFrameFonts, projectText } from './compose.ts';
import { cancellable, throwIfCancelled } from './errors.ts';
import { isTakeCurrent } from './hash.ts';
import { layerTiming, visibleLayers } from './layer-timing.ts';
import { FrameVideo } from './media.ts';
import { checkReferences, references } from './permissions.ts';
import { sceneProblems } from './project.ts';
import { loadFrameImages } from './render.ts';
import { videoAt } from './video-timing.ts';

/** A scene can be split into several generated videos. The painter needs scene time,
 * while the video decoder needs time measured from the start of just one clip. */
export function coverMoment(scene: Scene, seconds: number) {
  const duration = sceneDuration(scene);
  if (!Number.isFinite(seconds) || !(duration > 0) || !Number.isFinite(duration)) {
    throw new Error('Choose a time inside the scene.');
  }
  const time = Math.min(duration, Math.max(0, seconds));
  const segments = scene.take?.segments ?? [];
  let start = 0;
  for (const [index, segment] of segments.entries()) {
    const end = start + segment.durationSec;
    if (time < end || index === segments.length - 1) {
      return { time, videoId: segment.videoAssetId, clipTime: Math.max(0, time - start) };
    }
    start = end;
  }
  return { time, videoId: null, clipTime: time };
}

/** Decode still assets once per selected scene. A cover never starts a generation,
 * loads a soundtrack, or depends on the size or playback state of the editor canvas. */
export async function prepareCover(store: StudioStore, project: Project, index: number, signal: AbortSignal) {
  const scene = project.scenes[index];
  if (!scene) throw new Error('Choose a scene first.');
  throwIfCancelled(signal);
  const avatars = await cancellable(signal, store.avatars.list());
  const recording = scene.audioAssetId ? await cancellable(signal, store.assets.get(scene.audioAssetId)) : undefined;
  if (scene.audioAssetId && recording?.kind !== 'audio') {
    throw new Error('The recording is missing. Restore it before saving a cover.');
  }
  const blocked = sceneProblems(scene, avatars, recording ? [recording] : []).find((p) =>
    p.code === 'no-consent' || p.code === 'no-recording-consent' ||
    (p.code === 'no-avatar' && (!!scene.avatarId || !!scene.take)));
  if (blocked) throw new Error(blocked.message);
  if (scene.take && (!scene.take.segments.length || !await cancellable(signal, isTakeCurrent(scene)))) {
    throw new Error('This scene changed after generation. Generate it again to use the new pose.');
  }
  const single = { ...project, scenes: [scene] };
  await cancellable(signal, checkReferences(store, references(single)));
  const [{ images, missing }] = await cancellable(signal, Promise.all([
    loadFrameImages(single, store), loadFrameFonts(projectText(single)), loadBrand(store, project.brandKitId, project.brandSnapshot),
  ]));
  if (missing.length || (scene.avatarId && !images.has(avatarKey(0)))) {
    throw new Error('A picture in this scene is missing or unreadable. Restore it before saving a cover.');
  }
  const size = FRAME_SIZE[project.aspect];
  return async (seconds: number, captions: boolean, request: AbortSignal): Promise<Blob> => {
    throwIfCancelled(request);
    const { time, videoId, clipTime } = coverMoment(scene, seconds);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser could not create the cover image.');
    const opened: FrameVideo[] = [];
    const frameOf = async (id: string, at: number, missing: string) => {
      const asset = await cancellable(request, store.assets.get(id));
      if (!asset || asset.kind !== 'video') throw new Error(missing);
      const video = new FrameVideo(asset.blob);
      opened.push(video);
      const ready = await video.seek(at, request);
      throwIfCancelled(request);
      if (!ready || !video.ready || !video.el.videoWidth || !video.el.videoHeight) {
        throw new Error('This browser could not read the selected video frame. Try another moment or browser.');
      }
      return video.el;
    };
    try {
      const frames = new Map(images);
      if (videoId) frames.set(avatarKey(0), await frameOf(videoId, clipTime, 'This scene’s video is missing. Restore it before saving a cover.'));
      for (const layer of visibleLayers(scene, time)) {
        if (layer.type !== 'image' || !layer.clipAssetId) continue;
        const { offset } = videoAt(layer.video, time - layerTiming(scene, layer).from * sceneDuration(scene));
        frames.set('clip:' + layer.id, await frameOf(layer.clipAssetId, offset, `The clip ${layer.name} is missing. Replace it before saving a cover.`));
      }
      const cover = { ...single, captions: { ...single.captions, enabled: captions && single.captions.enabled } };
      drawFrame(ctx, cover, 0, time, frames);
    } finally {
      for (const video of opened) video.destroy();
    }
    return cancellable(request, new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('The cover could not be saved as a PNG.')), 'image/png');
    }));
  };
}

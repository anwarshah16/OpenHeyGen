/** The one contract every AI source implements: local, ImagineArt, or the user's own vendor key. */

import type { VoiceTuning } from './project.ts';

export type Stage = 'voice' | 'talking-photo' | 'script' | 'translate' | 'image';
/** browser = no AI service, runs in the page. local = the user's machine. remote = a vendor over the internet. */
export type ProviderLocation = 'browser' | 'local' | 'remote';

export interface CredentialField {
  key: string;
  label: string;
  /** Secret values are never logged, exported or placed in URLs. */
  secret: boolean;
  required: boolean;
  placeholder?: string;
  help?: string;
  /** Used when the user leaves an optional field empty. */
  defaultValue?: string;
}

export interface ProviderManifest {
  id: string;
  name: string;
  tagline: string;
  location: ProviderLocation;
  stages: Stage[];
  credentials: CredentialField[];
  /** Plain-language statement of what leaves the browser. Shown before first use. */
  dataSent: string;
  /** True if it can be called from a static site. False means the local runner is needed. */
  worksInBrowser: boolean;
  keyUrl?: string;
  docsUrl?: string;
}

export interface Progress { phase: 'uploading' | 'queued' | 'running' | 'downloading'; note?: string; fraction?: number }

/**
 * Remembers a job that may cost money, so a dropped connection or a reload never pays for it twice.
 * The caller keeps the record. Adapters only report to it.
 */
export interface JobLog {
  /** A ticket from an earlier attempt. Collect that job instead of starting another. */
  resume?: string;
  /** Call right before the request that can cost money. */
  sending(): Promise<void>;
  /** Call once the job is accepted. The ticket must be enough to find it again, and must hold no secret. */
  accepted(ticket: string): Promise<void>;
  /** Call when nothing is left to collect: the job was refused, failed or was cancelled at the source. */
  over(): Promise<void>;
}

export interface RunContext {
  credentials: Readonly<Record<string, string>>;
  signal: AbortSignal;
  onProgress?: (p: Progress) => void;
  /** Injected so adapters can be tested with recorded responses. */
  fetch?: typeof fetch;
  /** Absent for work that is not tracked, such as a short voice sample. */
  job?: JobLog;
}

export interface Estimate { usd: number | null; note: string }
export interface CheckResult { ok: boolean; message: string }

export interface Voice {
  /** Explicit provider flags only. A shared voice may be saved without being owned. */
  owned?: boolean; saved?: boolean; accent?: string; professional?: boolean;
  id: string; name: string; language?: string; gender?: string; description?: string; previewUrl?: string;
  /** How old it sounds, how it sounds, and what it suits, in the source's own words. Absent when the source does not say. */
  age?: string; style?: string; use?: string;
}
export interface WordTiming { text: string; start: number; end: number }
export interface VoiceRequest { tuning?: VoiceTuning; text: string; voiceId: string; /** 0.5 to 2, 1 is normal */ speed: number; language?: string }
export interface VoiceResult { audio: Blob; words?: WordTiming[] }

export interface TalkingPhotoRequest {
  photo: Blob; audio: Blob; durationSec: number; resolution: '480p' | '720p'; motionPrompt?: string;
  /** Set only after checking the current portrait and any uploaded recording for this take. */
  permitted?: boolean;
}
export interface TalkingPhotoResult { video: Blob }

export interface VoicePreview { id: string; audio: Blob }
export interface VoiceEnrollment {
  id: string; name: string; verified: boolean; canTrain: boolean;
  samples: { id: string; name: string; seconds?: number }[];
  training: 'not_started' | 'queued' | 'fine_tuning' | 'fine_tuned' | 'failed' | 'delayed' | 'unknown';
  message?: string;
}
export interface ProfessionalVoices {
  create(req: {name: string; language: string; confirmedOwnVoice: boolean}, ctx: RunContext): Promise<string>;
  inspect(id: string, ctx: RunContext): Promise<VoiceEnrollment>;
  upload(id: string, files: File[], confirmedOwnVoice: boolean, ctx: RunContext): Promise<void>;
  removeSample(id: string, sampleId: string, ctx: RunContext): Promise<void>;
  challenge(id: string, ctx: RunContext): Promise<Blob>;
  verify(id: string, recording: File, confirmedOwnVoice: boolean, ctx: RunContext): Promise<void>;
  train(id: string, confirmedOwnVoice: boolean, ctx: RunContext): Promise<void>;
}
export type VoiceStreamInput = { text: string } | { file: File; confirmedOwnVoice: boolean };
export interface VoiceLab {
  version: 1;
  professional?: ProfessionalVoices;
  revoke?(voiceId: string, ctx: RunContext): Promise<void>;
  isRevoked?(voiceId: string): boolean;
  /** Dispatch mono PCM blocks as they arrive. Only a complete stream can be saved. */
  stream?(voiceId: string, input: VoiceStreamInput, play: (samples: Float32Array, rate: number) => void, ctx: RunContext): Promise<void>;
  design(description: string, ctx: RunContext): Promise<VoicePreview[]>;
  save(req: { name: string; description: string; previewId: string }, ctx: RunContext): Promise<string>;
  clone(req: { name: string; file: File; confirmedOwnVoice: boolean }, ctx: RunContext): Promise<{ id: string; requiresVerification: boolean }>;
  convert(req: { voiceId: string; file: File; confirmedOwnVoice: boolean }, ctx: RunContext): Promise<Blob>;
}
export interface VoiceStage {
  /** Initial values when explicitly opting into speaker controls on a compatible model. */
  tuning?(credentials: RunContext['credentials']): VoiceTuning | undefined;
  /** A free initial choice when provided by a browser voice. */
  defaultVoice?: Voice;
  lab?: VoiceLab;
  maxChars: number;
  /** Speeds it can speak at. 0.5 to 2 when absent. */
  speed?: { min: number; max: number };
  /** Some models on an otherwise adjustable source speak only at their natural speed. */
  fixedSpeed?(credentials: RunContext['credentials']): boolean;
  listVoices(ctx: RunContext): Promise<Voice[]>;
  speak(req: VoiceRequest, ctx: RunContext): Promise<VoiceResult>;
  /** credentials are the source's saved settings, such as a chosen model that changes the price. Absent when not known. */
  estimate(req: VoiceRequest, credentials?: Readonly<Record<string, string>>): Estimate;
}
export interface TalkingPhotoStage {
  minSeconds: number;
  maxSeconds: number;
  resolutions: Array<'480p' | '720p'>;
  /** False when motionPrompt would be ignored with these settings. True when absent. */
  usesMotion?(credentials: Readonly<Record<string, string>>): boolean;
  animate(req: TalkingPhotoRequest, ctx: RunContext): Promise<TalkingPhotoResult>;
  estimate(req: { durationSec: number; resolution: '480p' | '720p' }): Estimate;
}
export interface ScriptStage { write(req: { instruction: string; language?: string; targetSeconds?: number; format?: 'slides' | 'podcast' }, ctx: RunContext): Promise<{ scenes: string[] }> }
export interface TranslateStage { translate(req: { texts: string[]; sourceLanguage?: string; targetLanguage: string }, ctx: RunContext): Promise<{ texts: string[] }> }
export interface ImageStage {
  edit?(req: { prompt: string; aspect: '16:9' | '9:16' | '1:1'; image: string; strength: number }, ctx: RunContext): Promise<{ image: Blob }>;
  /** Approval covers only the displayed prompt or the reviewed batch, never a saved project. */
  create(req: { prompt: string; aspect: '16:9' | '9:16' | '1:1'; quality?: 'full'; approved?: boolean; confirmNewCharge?: () => boolean }, ctx: RunContext): Promise<{ image: Blob }>;
  estimate(): Estimate;
}

export interface ImageModel {
  id: string; name: string; gb: number; license: string; url: string; installed: boolean;
}
export interface ImageRunnerStatus {
  gpu: string; memoryGB: number; vramGB: number; diskGB: number | null;
  comfy: boolean; models: string[]; providers: string[];
  /** Explicit choice in the private launcher. No provider request has been made. */
  preferredProvider?: 'fal' | 'replicate' | 'imagineart';
  desktop?: 'start' | 'install' | 'opening' | 'manual' | 'restart';
  recommendation: ImageModel | null;
  manualOptions?: ImageModel[];
  reason: string; installing: boolean; progress: number; error?: string;
}
/** Pairing credentials are held in memory and shared only among the image runner adapters. */
export interface ImageRunner {
  provider: string;
  keyVariable?: string;
  status(ctx: RunContext): Promise<ImageRunnerStatus>;
  startDesktop?(ctx: RunContext): Promise<void>;
  install(id: string, acceptLicense: boolean, ctx: RunContext): Promise<void>;
}

export interface ProviderAdapter {
  imageRunner?: ImageRunner;
  /** Probe installed capabilities without submitting a paid job. */
  availableStages?(ctx: RunContext):Promise<Stage[]>;
  manifest: ProviderManifest;
  /** Cheap call that proves the key or server works. Must never start paid work. */
  check(ctx: RunContext): Promise<CheckResult>;
  /** For sources whose limits depend on the user's own setup. Runs before a script is split, so maxChars, minSeconds and maxSeconds are right. Free. */
  prepare?(ctx: RunContext): Promise<void>;
  /** Licence limits of what is installed, in plain words. Known after prepare(). Shown wherever its work is used. */
  notices?(): string[];
  voice?: VoiceStage;
  talkingPhoto?: TalkingPhotoStage;
  script?: ScriptStage;
  translate?: TranslateStage;
  image?: ImageStage;
}

export type ProviderErrorCode =
  | 'auth' | 'balance' | 'rate-limit' | 'rejected' | 'invalid-input'
  | 'network' | 'unsupported' | 'timeout' | 'cancelled' | 'unknown'
  /** It may already have been sent and charged. Only the user can decide to send it again. */
  | 'unconfirmed';

/** Every adapter converts vendor failures to this, with a message a person can act on. */
export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly providerId: string;
  readonly retryAfterSec: number | undefined;
  constructor(providerId: string, code: ProviderErrorCode, message: string, retryAfterSec?: number) {
    super(message);
    this.name = 'ProviderError';
    this.providerId = providerId;
    this.code = code;
    this.retryAfterSec = retryAfterSec;
  }
}

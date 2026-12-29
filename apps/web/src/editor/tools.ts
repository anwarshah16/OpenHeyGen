/** Tool registry. Adding a tool = one file in panels/ and one line here. */
import { CircleUserRound, ClosedCaption, Image, Layers, MousePointerClick, Music, Replace, Sparkles, SwatchBook, Video, type LucideIcon } from 'lucide-react';
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { Layout, Parts } from '../shell/icons.tsx';

export interface Tool { id: string; label: string; icon: LucideIcon; /** The sign is a full shape. */ full?: boolean; /** Sits at the bottom of the rail, away from the others. */ pinned?: boolean; Panel: LazyExoticComponent<ComponentType> }
export const tools = [
  { id: 'avatar', label: 'Avatar', icon: CircleUserRound, Panel: lazy(() => import('./panels/avatar.tsx')) },
  { id: 'brand', label: 'Brand', icon: SwatchBook, Panel: lazy(() => import('./panels/brand.tsx')) },
  { id: 'ai', label: 'AI Tools', icon: Sparkles, full: true, Panel: lazy(() => import('./panels/ai.tsx')) },
  { id: 'media', label: 'Media', icon: Image, Panel: lazy(() => import('./panels/media.tsx')) },
  { id: 'elements', label: 'Elements', icon: Parts, Panel: lazy(() => import('./panels/elements.tsx')) },
  { id: 'music', label: 'Music', icon: Music, Panel: lazy(() => import('./panels/music.tsx')) },
  { id: 'captions', label: 'Captions', icon: ClosedCaption, Panel: lazy(() => import('./panels/captions.tsx')) },
  { id: 'recorder', label: 'Screen Recorder', icon: Video, Panel: lazy(() => import('./panels/recorder.tsx')) },
  { id: 'templates', label: 'Templates', icon: Layout, Panel: lazy(() => import('./panels/templates.tsx')) },
  { id: 'find', label: 'Find and replace', icon: Replace, Panel: lazy(() => import('./panels/find-replace.tsx')) },
  { id: 'layers', label: 'Layers', icon: Layers, Panel: lazy(() => import('./panels/layers.tsx')) },
  { id: 'interactivity', label: 'Interactivity', icon: MousePointerClick, pinned: true, Panel: lazy(() => import('./panels/interactivity.tsx')) },
] as const satisfies Tool[];
export type ToolId = (typeof tools)[number]['id'];

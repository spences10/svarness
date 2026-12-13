/**
 * The viewports a reel plays in, in CSS pixels. The site sizes each
 * reel's frame from these, and the stills and play scripts use them.
 */
import type { Shape } from './types.ts';

export const frames: Record<
	Shape,
	{ width: number; height: number }
> = {
	wide: { width: 1280, height: 720 },
	tall: { width: 390, height: 640 },
};

export const shapes: readonly Shape[] = ['wide', 'tall'];

/** Every playable reel, starting with the landing page demos. */
export const reel_names = [
	'twin',
	'showreel',
	'widgets',
	'views',
	'agents',
	'components',
	'thinking',
	'shell',
	'queue',
	'skills',
] as const;

export type ReelName = (typeof reel_names)[number];

/**
 * What the site's play button posts to a reel's frame: a pause holds
 * the scene where it is.
 */
export type ReelControl = {
	readonly reel_control: 'pause' | 'resume';
};

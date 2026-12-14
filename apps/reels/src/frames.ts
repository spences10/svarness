import { reel_viewports as frames } from '@svarness/presentation/reels';

export { frames };

/** `neon-afterglow` from `Neon Afterglow`. */
export const theme_slug = (name: string) =>
	name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export type Shape = keyof typeof frames;

export const shapes = Object.values(frames).map(({ shape }) => shape);

export const reel_names = [
	'showreel',
	'components',
	'views',
	'agents',
	'workflows',
] as const;

export type ReelName = (typeof reel_names)[number];

/** Sent to the site after the first draw or a playback failure. */
export type ReelStatus = { readonly reel_status: 'ready' | 'failed' };

/** The site's play button posts this to its iframe. */
export type ReelControl = {
	readonly reel_control: 'pause' | 'resume';
};

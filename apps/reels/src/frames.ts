import { reel_viewports as frames } from '@svarness/presentation/reels';

export { frames };

export const theme_slug = (name: string) =>
	name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export type Shape = keyof typeof frames;

export const shapes = Object.values(frames).map(({ shape }) => shape);

export const reel_names = [
	'showreel',
	'extensions',
	'components',
	'views',
	'art',
	'agents',
	'workflows',
] as const;

export type ReelName = (typeof reel_names)[number];

export type ReelStatus = { readonly reel_status: 'ready' | 'failed' };

export type ReelControl = {
	readonly reel_control: 'pause' | 'resume';
};

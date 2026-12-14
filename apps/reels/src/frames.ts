import { reel_viewports as frames } from '@svarness/view/reels';

export { frames };

export type Shape = keyof typeof frames;

export const shapes = Object.values(frames).map(({ shape }) => shape);

export const reel_names = [
	'showreel',
	'components',
	'views',
	'agents',
] as const;

export type ReelName = (typeof reel_names)[number];

/** The site's play button posts this to its iframe. */
export type ReelControl = {
	readonly reel_control: 'pause' | 'resume';
};

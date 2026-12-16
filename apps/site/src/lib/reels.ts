import type { ReelName, Shape } from '@svarness/reels/frames';

export {
	frames,
	type ReelControl,
	type ReelName,
	type ReelStatus,
	type Shape,
} from '@svarness/reels/frames';

export const tall_below_px = 640;

const stills = import.meta.glob<string>('./reels/*.webp', {
	eager: true,
	import: 'default',
	query: '?url',
});

export function reel_still(
	name: ReelName,
	shape: Shape,
	theme: string,
) {
	return stills[`./reels/${name}-${shape}-${theme}.webp`];
}

export const reel_page = (
	name: ReelName,
	shape: Shape,
	theme: string,
) =>
	`/reels/build/index.html?scene=${name}&shape=${shape}&theme=${encodeURIComponent(theme)}`;

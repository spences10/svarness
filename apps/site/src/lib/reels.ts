/**
 * The live reels: the browser twin's real client playing a script
 * (apps/reels), built into static/reels/build/ before the site.
 */
import { frames, type ReelName } from '@svarness/reels/frames';

export type { ReelControl, ReelName } from '@svarness/reels/frames';

export type Shape = keyof typeof frames;

export { frames };

/** Below this width the page shows the tall reel, as on a phone. */
export const tall_below_px = 640;

export const stills = import.meta.glob<string>('./reels/*.webp', {
	eager: true,
	import: 'default',
	query: '?url',
});

/** A reel's last frame, shown until the reel runs. Absent before `pnpm run reels:stills`. */
export function reel_still(
	name: ReelName,
	shape: Shape,
	theme: string,
) {
	return stills[`./reels/${name}-${shape}-${theme}.webp`];
}

/** The stage page that plays one reel in one shape and theme. */
export const reel_page = (
	name: ReelName,
	shape: Shape,
	theme: string,
) =>
	`/reels/build/index.html?scene=${name}&shape=${shape}&theme=${encodeURIComponent(theme)}`;

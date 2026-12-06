/**
 * The live reels: the browser twin's real client playing a script
 * (apps/reels), built into static/reels/build/ before the site.
 */

/** The reels there are, by their scene's name (apps/reels/src/scenes). */
export type ReelName = 'components';

/** The size the stage lays the page out at, before it is scaled. */
export const reel_stage = { width: 1000, height: 560 } as const;

/** The stage page that plays one reel in one of the app's themes. */
export const reel_page = (name: ReelName, theme: string) =>
	`/reels/build/index.html?scene=${name}&theme=${encodeURIComponent(theme)}`;

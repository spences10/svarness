/** The app's themes on the site: `<html data-theme>`, kept per browser. */

/** `neon-afterglow` from `Neon Afterglow`. */
export const theme_slug = (name: string) =>
	name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

export type SiteTheme = {
	readonly slug: string;
	readonly name: string;
	readonly background: string;
	readonly accent: string;
};

/** The localStorage key app.html reads before the first paint. */
export const theme_key = 'svarness-theme';

/** The theme the site opens in: Neon Afterglow, the brand's colours. */
export const default_theme = 'neon-afterglow';

/** Shows the site in a theme and keeps the choice for the next visit. */
export function use_theme(slug: string) {
	document.documentElement.dataset.theme = slug;

	try {
		localStorage.setItem(theme_key, slug);
	} catch {
		// Private windows may refuse storage; the theme still applies.
	}
}

/** The theme on screen now. */
export const current_theme = () =>
	document.documentElement.dataset.theme ?? default_theme;

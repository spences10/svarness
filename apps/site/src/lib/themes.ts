export { theme_slug } from '@svarness/reels/frames';

export type SiteTheme = {
	readonly slug: string;
	readonly name: string;
	readonly background: string;
	readonly accent: string;
};

export const theme_key = 'svarness-theme';

export const default_theme = 'neon-afterglow';

export function use_theme(slug: string) {
	document.documentElement.dataset.theme = slug;

	try {
		localStorage.setItem(theme_key, slug);
	} catch {}
}

export const current_theme = () =>
	document.documentElement.dataset.theme ?? default_theme;

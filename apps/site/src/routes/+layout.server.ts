import { site_themes, theme_css } from '#lib/server/themes.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => ({
	theme_css,
	themes: site_themes,
});

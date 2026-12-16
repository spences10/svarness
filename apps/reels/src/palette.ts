import {
	themes,
	theme_vars,
	type Theme,
} from '@svarness/presentation';
import { theme_slug } from './frames.ts';

function swatches(theme: Theme) {
	const vars = theme_vars(theme);
	const colors = new Map<string, string>();

	for (const [role, color] of Object.entries(theme_vars(themes[0]))) {
		if (color.startsWith('#') && !colors.has(color))
			colors.set(color, vars[role]);
	}

	colors.set('#ffffff', theme.text);

	return [...colors];
}

export const reel_palettes = themes.map((theme) => ({
	slug: theme_slug(theme.name),
	background: theme.background,
	accent: theme.accent,
	success: theme.success,
	warning: theme.warning,
	text: theme.text,
	swatches: swatches(theme),
}));

export type ReelPalette = (typeof reel_palettes)[number];

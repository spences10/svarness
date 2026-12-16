import type { ThemeColors } from '@svarness/presentation';

export function scroll_options(
	theme: Pick<ThemeColors, 'muted' | 'surface'>,
	track: string = theme.surface,
) {
	return {
		trackOptions: {
			foregroundColor: theme.muted,
			backgroundColor: track,
		},
	};
}

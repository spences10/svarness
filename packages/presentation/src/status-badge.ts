import type { Piece } from './markdown-cells.ts';
import type { ThemeColors } from './theme.ts';

export const badge_styles = [
	{ value: 'solid', label: 'Solid' },
	{ value: 'padded', label: 'Padded' },
	{ value: 'soft', label: 'Soft' },
	{ value: 'quiet', label: 'Quiet' },
] as const;

export const default_badge_style = badge_styles[0].value;

// Used by both the settings preview and the transcript.
export function status_badge(
	text: string,
	kind: string | number,
	theme: ThemeColors,
	mode: string = default_badge_style,
): Piece {
	const tone =
		kind === 'success' || kind === 'warning' || kind === 'danger'
			? kind
			: 'info';

	const color = tone === 'info' ? theme.accent : theme[tone];

	switch (mode) {
		case 'padded':
			return {
				text: ` ${text} `,
				style: { fg: theme.surface, bg: color },
			};
		case 'soft':
			return {
				text: ` ${text} `,
				style: { fg: color, bg: theme.surface },
			};
		case 'quiet': {
			const symbol = {
				info: '○',
				success: '✓',
				warning: '!',
				danger: '✗',
			}[tone];

			return {
				text: `${symbol} ${text}`,
				style: { fg: theme.muted },
			};
		}

		default:
			return {
				text,
				style: { fg: theme.surface, bg: color, bold: true },
			};
	}
}

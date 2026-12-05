import type { StyleDefinitionInput } from 'opentui-svelte/core';
import { neon_afterglow } from './themes/neon-afterglow';

export type Theme = {
	name: string;
	background: string;
	surface: string;
	text: string;
	muted: string;
	accent: string;
	border: string;
	success: string;
	warning: string;
	danger: string;
	user: string;
	markdown?: Readonly<Record<string, StyleDefinitionInput>>;
};

export const themes: readonly Theme[] = [
	{
		name: 'Midnight',
		background: '#101724',
		surface: '#1b2638',
		text: '#eef3fa',
		muted: '#adbad0',
		accent: '#96c6ff',
		border: '#74859e',
		success: '#89dec1',
		warning: '#f4c979',
		danger: '#ffacac',
		user: '#d4b7ff',
	},
	{
		name: 'Paper',
		background: '#fffaf0',
		surface: '#f1e9d8',
		text: '#322c27',
		muted: '#635548',
		accent: '#704194',
		border: '#897b67',
		success: '#286042',
		warning: '#784a0a',
		danger: '#982a3e',
		user: '#135e81',
	},
	{
		name: 'Evergreen',
		background: '#101e1a',
		surface: '#1d302a',
		text: '#ecf6e9',
		muted: '#b2c6b6',
		accent: '#aada87',
		border: '#789382',
		success: '#82dac3',
		warning: '#ffd781',
		danger: '#ffaf99',
		user: '#a7d5f9',
	},
	neon_afterglow,
];

// Pure style definitions; the screen owns the SyntaxStyle for its renderer.
export function markdown_styles(theme: Theme) {
	const heading = { fg: theme.accent, bold: true };
	const link = { fg: theme.accent, underline: true };
	const styles: Record<string, StyleDefinitionInput> = {
		default: { fg: theme.text },
		conceal: { fg: theme.muted },
		'markup.heading': heading,
		...Object.fromEntries(
			[1, 2, 3, 4, 5, 6].map((level) => [
				`markup.heading.${level}`,
				heading,
			]),
		),
		'markup.strong': { bold: true },
		'markup.italic': { italic: true },
		'markup.strikethrough': { strikethrough: true },
		'markup.list': { fg: theme.accent },
		'markup.quote': { fg: theme.muted },
		'markup.link': link,
		'markup.link.label': link,
		'markup.link.url': link,
		'markup.raw': { fg: theme.warning },
		keyword: { fg: theme.user },
		string: { fg: theme.success },
		number: { fg: theme.warning },
		function: { fg: theme.accent },
		comment: { fg: theme.muted, italic: true },
	};
	for (const [scope, override] of Object.entries(
		theme.markdown ?? {},
	)) {
		styles[scope] = { ...styles[scope], ...override };
	}
	return styles;
}

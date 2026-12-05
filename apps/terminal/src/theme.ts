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
	// Colours for highlighted code, picked from the palette and checked for contrast.
	syntax: Readonly<Record<SyntaxToken, string>>;
	// Optional Markdown colours; headings use accent, quotes and rules use muted.
	markup?: Partial<
		Record<'link' | 'list' | 'quote' | 'code', string>
	>;
};

export const syntax_tokens = [
	'keyword',
	'string',
	'number',
	'comment',
	'function',
	'type',
	'punctuation',
	'operator',
	'variable',
] as const;
export type SyntaxToken = (typeof syntax_tokens)[number];

// Colours used by the Markdown renderer, with the palette as the fallback.
export function markup_colors(theme: Theme) {
	return {
		heading: theme.accent,
		link: theme.markup?.link ?? theme.accent,
		list: theme.markup?.list ?? theme.accent,
		quote: theme.markup?.quote ?? theme.muted,
		code: theme.markup?.code ?? theme.warning,
		rule: theme.border,
	};
}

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
		syntax: {
			keyword: '#d4b7ff',
			string: '#89dec1',
			number: '#f4c979',
			comment: '#adbad0',
			function: '#96c6ff',
			type: '#7fd9e8',
			punctuation: '#adbad0',
			operator: '#f0a8c0',
			variable: '#eef3fa',
		},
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
		syntax: {
			keyword: '#704194',
			string: '#286042',
			number: '#784a0a',
			comment: '#635548',
			function: '#135e81',
			type: '#00676b',
			punctuation: '#635548',
			operator: '#8a3d5c',
			variable: '#322c27',
		},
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
		syntax: {
			keyword: '#a7d5f9',
			string: '#aada87',
			number: '#ffd781',
			comment: '#b2c6b6',
			function: '#82dac3',
			type: '#f0b8e0',
			punctuation: '#b2c6b6',
			operator: '#ffaf99',
			variable: '#ecf6e9',
		},
	},
	neon_afterglow,
];

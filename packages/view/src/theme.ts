import { neon_afterglow } from './neon-afterglow.ts';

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
	styles?: Partial<
		Record<SyntaxToken, { bold?: boolean; italic?: boolean }>
	>;
	// The terminal emulator chooses its own font and ligatures.
	typography?: {
		family?: string;
		ligatures?: boolean;
		weight?: number;
	};
	// Optional Markdown colours; headings use accent, quotes and rules use muted.
	markup?: Partial<
		Record<'link' | 'list' | 'quote' | 'code', string>
	>;
};

// The colours shared components read. The terminal passes a real theme; the
// page passes css_theme, whose values are CSS variables.
export type ThemeColors = Pick<
	Theme,
	| 'surface'
	| 'text'
	| 'muted'
	| 'accent'
	| 'border'
	| 'success'
	| 'warning'
	| 'danger'
>;

/**
 * The colours of a panel over the app in the terminal: the app's
 * background inside its rounded line, and the surface colour for what is
 * picked out in it. A terminal colours whole cells, so a panel filled with
 * another colour than what is behind it has square corners outside the
 * rounded ones.
 */
export const panel_theme = (theme: Theme): Theme => ({
	...theme,
	surface: theme.background,
	background: theme.surface,
});

export const css_theme: ThemeColors = {
	surface: 'var(--surface)',
	text: 'var(--text)',
	muted: 'var(--muted)',
	accent: 'var(--accent)',
	border: 'var(--border)',
	success: 'var(--success)',
	warning: 'var(--warning)',
	danger: 'var(--danger)',
};

// What code and typed text read: the colours above plus the syntax table, the
// user's colour and the Markdown code colour.
export type CodeColors = ThemeColors &
	Pick<Theme, 'syntax' | 'styles' | 'user' | 'markup'>;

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

// css_theme with the syntax, user and code colours as CSS variables.
export const css_code_colors: CodeColors = {
	...css_theme,
	user: 'var(--user)',
	markup: { code: 'var(--code)' },
	syntax: {
		keyword: 'var(--syntax-keyword)',
		string: 'var(--syntax-string)',
		number: 'var(--syntax-number)',
		comment: 'var(--syntax-comment)',
		function: 'var(--syntax-function)',
		type: 'var(--syntax-type)',
		punctuation: 'var(--syntax-punctuation)',
		operator: 'var(--syntax-operator)',
		variable: 'var(--syntax-variable)',
	},
};

// Colours used by the Markdown renderer, with the palette as the fallback.
export function markup_colors(
	theme: Pick<
		Theme,
		'accent' | 'muted' | 'warning' | 'border' | 'markup'
	>,
) {
	return {
		heading: theme.accent,
		link: theme.markup?.link ?? theme.accent,
		list: theme.markup?.list ?? theme.accent,
		quote: theme.markup?.quote ?? theme.muted,
		code: theme.markup?.code ?? theme.warning,
		rule: theme.border,
	};
}

const palettes: readonly Theme[] = [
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

export const themes: readonly Theme[] = palettes.map((palette) => ({
	...palette,
	styles: {
		keyword: { italic: true },
		comment: { italic: true },
		function: { bold: true },
	},
	typography: {
		family: 'VictorMono Nerd Font Mono',
		ligatures: true,
		weight: 400,
	},
}));

// A theme as it crosses the wire: the syntax table is keyed by plain strings.
export type ThemeData = Omit<Theme, 'syntax'> & {
	syntax: Readonly<Record<string, string>>;
};

/** The theme with this name, or the first one. */
export const theme_named = (name: string, available = themes) =>
	available.find((theme) => theme.name === name) ?? available[0];

// The theme as CSS custom properties; the page follows the terminal.
export function theme_vars(theme: ThemeData): Record<string, string> {
	const markup = markup_colors(theme);
	const { family, weight, ligatures } = theme.typography ?? {};

	// Always write the defaults too: the page reuses the same root on a switch.
	const vars: Record<string, string> = {
		'--mono': family
			? `"${family}", var(--mono-default)`
			: 'var(--mono-default)',
		'--font-weight': String(weight ?? 'normal'),
		'--ligatures': ligatures === false ? 'none' : 'normal',
		'--bg': theme.background,
		'--surface': theme.surface,
		'--text': theme.text,
		'--muted': theme.muted,
		'--accent': theme.accent,
		'--border': theme.border,
		'--success': theme.success,
		'--warning': theme.warning,
		'--danger': theme.danger,
		'--user': theme.user,
		'--heading': markup.heading,
		'--link': markup.link,
		'--list': markup.list,
		'--quote': markup.quote,
		'--code': markup.code,
	};

	for (const [token, color] of Object.entries(theme.syntax))
		vars[`--syntax-${token}`] = color;

	return vars;
}

export function is_light(hex: string) {
	const n = parseInt(hex.slice(1), 16);

	if (!Number.isFinite(n)) return false;
	const r = (n >> 16) & 255;
	const g = (n >> 8) & 255;
	const b = n & 255;

	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140;
}

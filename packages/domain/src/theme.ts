export const palette_colors = [
	'background',
	'surface',
	'text',
	'muted',
	'accent',
	'border',
	'success',
	'warning',
	'danger',
	'user',
] as const;

export const markup_tokens = [
	'link',
	'list',
	'quote',
	'code',
] as const;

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

type PaletteColors = Record<(typeof palette_colors)[number], string>;

type ThemeOptions = {
	name: string;
	styles?: Partial<
		Record<SyntaxToken, { bold?: boolean; italic?: boolean }>
	>;
	typography?: {
		family?: string;
		ligatures?: boolean;
		weight?: number;
	};
	markup?: Partial<Record<(typeof markup_tokens)[number], string>>;
};

export type ThemePalette = ThemeOptions &
	PaletteColors & {
		syntax: Readonly<Record<SyntaxToken, string>>;
	};

export type ExtensionTheme = ThemeOptions &
	Partial<PaletteColors> & {
		base?: string;
		syntax?: Partial<Record<SyntaxToken, string>>;
	};

import type { MarkdownNode } from '@svarness/markdown';
import type { ThemeColors } from '@svarness/view';
import {
	getContext,
	setContext,
	type Component,
	type Snippet,
} from 'svelte';

export * from './data.ts';

export * from './reply-parts.ts';

export { set_view_theme, view_theme } from './views.ts';

export { ticker } from './ticker.ts';

// The drawing contract. Shared components are written only against these
// primitives; each app supplies its own implementations (OpenTUI elements in
// the terminal, DOM elements with inline styles on the web).
//
// Sizes are in terminal cells. The terminal uses them as they are; the web
// maps a cell to 1ch across and 1lh down.

export type Side = 'left' | 'right' | 'top' | 'bottom';

export type BoxProps = {
	// A column unless told otherwise.
	flexDirection?: 'row' | 'column';
	gap?: number;
	padding?: number;
	paddingX?: number;
	paddingY?: number;
	paddingLeft?: number;
	margin?: number;
	marginTop?: number;
	// true: all sides; or just these sides.
	border?: boolean | readonly Side[];
	borderColor?: string;
	backgroundColor?: string;
	// Cells, or a percentage such as '100%'.
	width?: number | `${number}%`;
	height?: number | `${number}%`;
	flexGrow?: number;
	flexShrink?: number;
	// Content wider than the box scrolls sideways on the page. The terminal
	// has no sideways scroll and cuts it.
	scroll_x?: boolean;
	// Makes the box clickable: a left click in the terminal; a click or
	// Enter/Space on the page.
	onclick?: () => void;
	children?: Snippet;
};

// A block of text. `pre` keeps spaces and newlines; otherwise whitespace
// collapses. `pre` text runs past the edge unless `wrap` breaks it at words.
// Give it `content` or children (text, Span and Link).
export type TextProps = {
	fg?: string;
	bg?: string;
	bold?: boolean;
	italic?: boolean;
	pre?: boolean;
	wrap?: boolean;
	// Makes the text clickable, as a Box's onclick does.
	onclick?: () => void;
	content?: string;
	children?: Snippet;
};

// Inline text inside a Text.
export type SpanProps = {
	fg?: string;
	bg?: string;
	bold?: boolean;
	italic?: boolean;
	children?: Snippet;
};

// An inline link inside a Text.
export type LinkProps = {
	href: string;
	fg?: string;
	children?: Snippet;
};

// Renders a Markdown node with the app's own Markdown component. The theme
// is only meaningful to the terminal; the web styles through CSS.
export type MarkdownProps = {
	node: MarkdownNode;
	theme: ThemeColors;
	streaming?: boolean;
	gap?: number;
	// The colour of plain text, when it is not the theme's.
	fg?: string;
	// Cells to fit tables and rules in. The web fits them with CSS.
	width?: number;
};

export type Primitives = {
	Box: Component<BoxProps>;
	Text: Component<TextProps>;
	Span: Component<SpanProps>;
	Link: Component<LinkProps>;
	Markdown: Component<MarkdownProps>;
	// How many cells a string occupies.
	text_width(text: string): number;
};

const primitives_key = Symbol('primitives');

export const set_primitives = (primitives: Primitives) =>
	setContext(primitives_key, primitives);

export function get_primitives(): Primitives {
	const primitives = getContext<Primitives | undefined>(
		primitives_key,
	);

	if (!primitives)
		throw new Error(
			'@svarness/ui: no primitives; call set_primitives in the app first.',
		);

	return primitives;
}

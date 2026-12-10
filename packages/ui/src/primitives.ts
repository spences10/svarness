import type { MarkdownNode } from '@svarness/markdown';
import type { CodeColors } from '@svarness/view';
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
	alignItems?: 'flex-start' | 'center' | 'flex-end';
	justifyContent?: 'flex-start' | 'center' | 'flex-end';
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
	strike?: boolean;
	children?: Snippet;
};

// An inline link inside a Text.
export type LinkProps = {
	href: string;
	fg?: string;
	children?: Snippet;
};

// Draws a directive node (::name or :::name) with the app's own component
// for it. Markdown hands it every directive it meets. The theme is only
// meaningful to the terminal; the web styles through CSS.
export type DirectiveProps = {
	node: MarkdownNode;
	theme: CodeColors;
	streaming?: boolean;
};

// A picture. Where the app cannot show pixels (the terminal) it draws
// `label`, the chip text such as `[Image #1] name.png`; the page draws the
// picture the server keeps under `hash` and the label under it.
export type ImageProps = {
	// None for an image kept without its data.
	hash?: string;
	label: string;
	fg?: string;
};

// What a Pixels primitive draws and steps. A SplashScene is one.
export type PixelSource = {
	// The cells it fills and the pixels it is made of.
	size: {
		columns: number;
		rows: number;
		width: number;
		height: number;
	};
	// RGBA, `size.width` by `size.height`. The same array each time.
	render(): Uint8Array;
	// Counts up each time the pixels change.
	frame: number;
	// Moves it on by `seconds`.
	step(seconds: number): void;
	// Nothing more will change.
	done: boolean;
};

// A surface of RGBA pixels, `columns` cells across at most. The app says how
// many pixels one cell holds (`cell`, in the pixels of the source) and
// `source` makes the frames for that; it returns undefined when they will
// not fit. Called again if the cell changes.
// While `animate` the app steps the source from its own clock, until it is
// done and `more` is false; once the source is done it calls `ontick` with
// each step's seconds, so the caller can move its own parts on (the typed
// lines). Without `animate` the finished frame is drawn once.
export type PixelsProps = {
	columns: number;
	source: (cell: {
		width: number;
		height: number;
	}) => PixelSource | undefined;
	animate: boolean;
	more?: boolean;
	ontick?: (seconds: number) => void;
};

export type Primitives = {
	Box: Component<BoxProps>;
	Text: Component<TextProps>;
	Span: Component<SpanProps>;
	Link: Component<LinkProps>;
	Directive: Component<DirectiveProps>;
	Image: Component<ImageProps>;
	Pixels: Component<PixelsProps>;
	// Whether the system asks for less motion; the terminal never does.
	reduced_motion(): boolean;
	// How many cells a string occupies.
	text_width(text: string): number;
	// Where a link in a reply goes: its URL, or for a workspace path the
	// address the app opens it at. An empty string for a link that goes nowhere.
	link_href(href: string): string;
	// Call as a component starts. The function it returns gives the cells a
	// card's text has to fit in; the page fits text with CSS and gives none.
	text_room(): () => number | undefined;
	// Call as a component starts. The function it returns gives the cells a
	// block of a reply (a table) can fill when its parent does not say; the
	// page lets blocks scroll sideways and gives none.
	block_room(): () => number | undefined;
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

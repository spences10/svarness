import type { MarkdownNode } from '@svarness/markdown';
import type { CodeColors, Keystroke } from '@svarness/view';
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

// The terminal supplies OpenTUI implementations of these drawing primitives.
// Sizes are in terminal cells.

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
	marginLeft?: number;
	// true: all sides; or just these sides.
	border?: boolean | readonly Side[];
	borderColor?: string;
	rounded?: boolean;
	// Text set into the top border (`border` true or listing 'top').
	title?: string;
	titleColor?: string;
	backgroundColor?: string;
	// Cells, or a percentage such as '100%'.
	width?: number | `${number}%`;
	max_width?: number | `${number}%`;
	height?: number | `${number}%`;
	flexGrow?: number;
	flexShrink?: number;
	alignItems?: 'flex-start' | 'center' | 'flex-end';
	justifyContent?: 'flex-start' | 'center' | 'flex-end';
	// Left click.
	onclick?: () => void;
	// Also offer the header's action on selectable output, but not on drag.
	ontextclick?: () => void;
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

// Markdown passes all directives to the shared dispatcher.
export type DirectiveProps = {
	node: MarkdownNode;
	theme: CodeColors;
	streaming?: boolean;
};

// An attachment chip such as `[Image #1] name.png`.
export type ImageProps = {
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
	// Nothing more will change, until it is stirred.
	done: boolean;
	// The pointer is over it, at this pixel of `size`. The source may move
	// and stop being done; it is stepped again until it is.
	stir?(x: number, y: number): void;
};

// A surface of RGBA pixels, `columns` cells across at most. The app says how
// many pixels one cell holds (`cell`, in the pixels of the source) and
// `source` makes the frames for that; it returns undefined when they will
// not fit. Called again if the cell changes.
// While `animate` the app steps the source from its own clock, until it is
// done and `more` is false; once the source is done it calls `ontick` with
// each step's seconds, so the caller can move its own parts on (the typed
// lines). While `animate`, the pointer moving over it stirs the source.
// Without `animate` the finished frame is drawn once.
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

// A column that scrolls vertically. Give it a `height`, or use `flexGrow`
// to fill what its parent leaves. The transcript has its own scroll container
// to follow new output and jump to the bottom.
export type ScrollProps = {
	width?: number | `${number}%`;
	height?: number | `${number}%`;
	flexGrow?: number;
	flexShrink?: number;
	marginLeft?: number;
	// The bar's thumb, and the track it runs in: the colour the box sits on.
	scrollbar?: { thumb: string; track: string };
	children?: Snippet;
};

// A single line of text to type into. The caller owns the text: `value` is
// what it holds now, and `oninput` hands back what it should hold after each
// edit. `onsubmit` is Enter. `focused` says whether it takes the typing.
// With `masked` the field shows one dot per character. Colours are the
// caller's: `fg` for the text, `bg` behind it, `placeholder_color`, and
// `cursor_color` for the caret. It takes the width its parent gives it.
// Use it for a filter, a name or an API key; the composer's several lines
// are not this.
export type InputProps = {
	value: string;
	oninput: (value: string) => void;
	onsubmit?: () => void;
	placeholder?: string;
	// Override the renderer's input limit for plain text.
	max_length?: number;
	masked?: boolean;
	focused?: boolean;
	fg?: string;
	bg?: string;
	placeholder_color?: string;
	cursor_color?: string;
};

// What a handler passed to `on_key` says of a key: true when it used it, so
// no other part of the app acts on it too. Nothing (undefined) or false
// leaves the key to the rest of the app.
export type KeyHandler = (key: Keystroke) => boolean | void;

export type Primitives = {
	Box: Component<BoxProps>;
	Text: Component<TextProps>;
	Span: Component<SpanProps>;
	Link: Component<LinkProps>;
	View: Component<{ index: number; theme: CodeColors }>;
	Image: Component<ImageProps>;
	Pixels: Component<PixelsProps>;
	Scroll: Component<ScrollProps>;
	Input: Component<InputProps>;
	// Whether the user or the system asks for less motion.
	reduced_motion(): boolean;
	// How many cells a string occupies.
	text_width(text: string): number;
	// Where a link in a reply goes: its URL, or for a workspace path the
	// address the app opens it at. An empty string for a link that goes nowhere.
	// 'path' is a literal filename, not URL-encoded Markdown.
	link_href(href: string, kind?: 'path'): string;
	// Call at component startup to get the current width in cells, for a
	// card's text or a reply block such as a table.
	text_room(): () => number;
	block_room(): () => number;
	// Listen until the component is destroyed. A panel with an Input acts on
	// named keys (Esc, Enter, arrows) and leaves letters to the Input.
	on_key(handler: KeyHandler): void;
};

const primitives_key = Symbol('primitives');

export const set_primitives = (primitives: Primitives) =>
	setContext(primitives_key, primitives);

export function get_primitives(
	fallback?: () => Primitives,
): Primitives {
	const primitives = getContext<Primitives | undefined>(
		primitives_key,
	);

	if (!primitives && fallback) return set_primitives(fallback());

	if (!primitives)
		throw new Error(
			'@svarness/ui: no primitives; call set_primitives in the app first.',
		);

	return primitives;
}

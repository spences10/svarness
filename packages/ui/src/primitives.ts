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

// The drawing contract. Shared components are written only against these
// primitives; each app supplies its own implementations (OpenTUI elements in
// the terminal, DOM elements with inline styles on the web).
//
// Sizes are in terminal cells. The terminal uses them as they are; the web
// maps a cell to 1ch across and 1lh down.

export type Side = 'left' | 'right' | 'top' | 'bottom';

// What a piece of drawing means, for assistive technology. The page turns
// it into ARIA roles (a screen reader finds headings, lists, tables and
// task boxes); the terminal ignores it. Markdown is drawn with it. A
// `table` holds `row`s that hold `cell`s or `columnheader`s; a `list` holds
// `listitem`s. `heading` takes `level` (1-6), `checkbox` takes `checked`.
export type Role =
	| 'status'
	| 'heading'
	| 'paragraph'
	| 'list'
	| 'listitem'
	| 'table'
	| 'row'
	| 'columnheader'
	| 'cell'
	| 'blockquote'
	| 'separator'
	| 'code'
	| 'checkbox';

// Props every piece of drawing takes for assistive technology; the terminal
// ignores them all.
export type MeaningProps = {
	role?: Role;
	// The heading level, 1 to 6.
	level?: number;
	// The state of a `checkbox`.
	checked?: boolean;
	// For something clickable that opens and closes: whether it is open.
	expanded?: boolean;
	// Only decoration (grid lines, list markers): hidden from a screen reader.
	decorative?: boolean;
};

export type BoxProps = MeaningProps & {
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
	// Round corners on a border: drawn so in the terminal, a small radius on
	// the page.
	rounded?: boolean;
	// A line of text set into the top border, in `titleColor`. Needs a border
	// on the top (`border` true or listing 'top'); on the page it sits over the
	// line the same way.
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
	// Content wider than the box scrolls sideways on the page. The terminal
	// has no sideways scroll and cuts it.
	scroll_x?: boolean;
	// Makes the box clickable: a left click in the terminal; a click or
	// Enter/Space on the page.
	onclick?: () => void;
	// Also offer the header's action on selectable output, but not on drag.
	ontextclick?: () => void;
	children?: Snippet;
};

// A block of text. `pre` keeps spaces and newlines; otherwise whitespace
// collapses. `pre` text runs past the edge unless `wrap` breaks it at words.
// Give it `content` or children (text, Span and Link).
export type TextProps = MeaningProps & {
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
export type SpanProps = Pick<MeaningProps, 'role' | 'decorative'> & {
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

// A column of content that scrolls up and down when it is taller than the
// box. The box takes the room it is given: say `height`, or `flexGrow` to
// fill what its parent leaves. The terminal draws OpenTUI's scroll bar,
// coloured by `scrollbar`; the page uses the browser's, tinted the same.
// Sideways it never scrolls. `label` names it for a screen reader (the page
// makes it a labelled region). The transcripts keep their own scroll
// containers (following new output, jump to bottom).
export type ScrollProps = {
	width?: number | `${number}%`;
	height?: number | `${number}%`;
	flexGrow?: number;
	flexShrink?: number;
	marginLeft?: number;
	// The bar's thumb, and the track it runs in: the colour the box sits on.
	scrollbar?: { thumb: string; track: string };
	label?: string;
	children?: Snippet;
};

// A single line of text to type into. The caller owns the text: `value` is
// what it holds now, and `oninput` hands back what it should hold after each
// edit. `onsubmit` is Enter. `focused` says whether it takes the typing.
// With `masked` the value is never drawn: the field shows one dot a
// character, and on the page it is a password field. Colours are the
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
	// Call as a component starts. The function it returns gives the cells a
	// card's text has to fit in; the page fits text with CSS and gives none.
	text_room(): () => number | undefined;
	// Call as a component starts. The function it returns gives the cells a
	// block of a reply (a table) can fill when its parent does not say; the
	// page lets blocks scroll sideways and gives none.
	block_room(): () => number | undefined;
	// Call as a component starts, to be told of keys for as long as it lives
	// (the listener goes when the component is destroyed). A panel is drawn
	// only while it is open, so it hears keys only then. The key names are
	// the terminal's (Keystroke, in @svarness/view). Both apps also hand it
	// the keys typed into an Input, so a panel with an Input acts on named
	// keys (Esc, Enter, arrows) and leaves letters to the Input. The page
	// does not hear keys typed in the composer or any other text field.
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

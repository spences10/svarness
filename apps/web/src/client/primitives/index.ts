import type { Primitives } from '@svarness/ui';
import Directive from '../directive.svelte';
import { link_href } from '../link-href.ts';
import Box from './box.svelte';
import Image from './image.svelte';
import Input from './input.svelte';
import { on_key } from './keys.ts';
import Link from './link.svelte';
import Pixels from './pixels.svelte';
import Scroll from './scroll.svelte';
import Span from './span.svelte';
import Text from './text.svelte';

// The page's drawing primitives for @svarness/ui: DOM elements with inline styles.
// A function, because the drawing of a directive uses these.
export const web_primitives = (): Primitives => ({
	Box,
	Text,
	Span,
	Link,
	Directive: Directive as Primitives['Directive'],
	Image,
	Pixels,
	Scroll,
	Input,
	// Not on the server, which has no matchMedia.
	reduced_motion: () =>
		globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
			.matches ?? false,
	// Monospace, so a cell is a character.
	text_width: (text) => Array.from(text).length,
	link_href: (href) => link_href(href) ?? '',
	text_room: () => () => undefined,
	block_room: () => () => undefined,
	on_key,
});

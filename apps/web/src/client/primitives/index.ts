import type { Primitives } from '@svarness/ui';
import { transcript_links } from '@svarness/view';
import { safe_href } from '@svarness/views/runtime';
import View from '../directives/view-frame.svelte';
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
export const web_primitives = (): Primitives => ({
	Box,
	Text,
	Span,
	Link,
	View,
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
	link_href: transcript_links(
		(href) => safe_href(href, { mailto: true }) ?? '',
		(path) => '/file?path=' + encodeURIComponent(path),
	),
	text_room: () => () => undefined,
	block_room: () => () => undefined,
	on_key,
});

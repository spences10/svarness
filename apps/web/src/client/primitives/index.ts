import type { Primitives } from '@svarness/ui';
import { prefersReducedMotion } from 'svelte/motion';
import View from '../directives/view-frame.svelte';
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
export const web_primitives = (
	reduce_motion = () => false,
): Primitives => ({
	Box,
	Text,
	Span,
	Link,
	View,
	Image,
	Pixels,
	Scroll,
	Input,
	reduced_motion: () =>
		reduce_motion() || prefersReducedMotion.current,
	// Monospace, so a cell is a character.
	text_width: (text) => Array.from(text).length,
	link_href: (href, kind) => link_href(href, kind) ?? '',
	text_room: () => () => undefined,
	block_room: () => () => undefined,
	on_key,
});

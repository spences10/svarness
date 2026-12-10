import { string_width } from '@svarness/app/string-width';
import { link_href } from '@svarness/app/transcript/link-href';
import type { Primitives } from '@svarness/ui';
import { text_room, use_dimensions } from '../dimensions.ts';
import Directive from '../directives/directive.svelte';
import Box from './box.svelte';
import Image from './image.svelte';
import Link from './link.svelte';
import Pixels from './pixels.svelte';
import Span from './span.svelte';
import Text from './text.svelte';

// The terminal's drawing primitives for @svarness/ui: OpenTUI elements. A function,
// because the drawing of a directive, which use these.
export const terminal_primitives = (): Primitives => ({
	Box,
	Text,
	Span,
	Link,
	Directive: Directive as Primitives['Directive'],
	Image,
	Pixels,
	reduced_motion: () => false,
	text_width: (text) => string_width(text),
	link_href,
	text_room: () => {
		const dimensions = use_dimensions();

		return () => text_room(dimensions);
	},
	block_room: () => {
		const dimensions = use_dimensions();

		// The terminal less the app's padding.
		return () => Math.max(10, dimensions.width - 5);
	},
});

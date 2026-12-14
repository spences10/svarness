import { string_width } from '@svarness/app/string-width';
import { link_href } from '@svarness/app/transcript/link-href';
import type { Primitives } from '@svarness/ui';
import { onKeyPress } from 'opentui-svelte';
import { use_chat_width } from '../dimensions.ts';
import View from '../directives/view-host.svelte';
import Box from './box.svelte';
import Image from './image.svelte';
import Input from './input.svelte';
import Link from './link.svelte';
import Pixels from './pixels.svelte';
import Scroll from './scroll.svelte';
import Span from './span.svelte';
import Text from './text.svelte';

// The terminal's drawing primitives for @svarness/ui: OpenTUI elements.
export const terminal_primitives = (
	reduced_motion = () => false,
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
	reduced_motion,
	text_width: (text) => string_width(text),
	link_href,
	text_room: () => {
		const width = use_chat_width();

		// Less the scrollbar, card border and padding.
		return () => Math.max(10, width() - 5);
	},
	on_key: (handler) =>
		onKeyPress((key) => {
			const typed =
				!key.ctrl && !key.meta && key.sequence.length === 1
					? key.sequence
					: undefined;

			const used = handler({
				// The keypad's Enter is Enter.
				name: key.name === 'kpenter' ? 'return' : key.name,
				ctrl: key.ctrl,
				shift: key.shift,
				alt: key.meta || key.option,
				...(typed !== undefined && typed >= ' ' && { text: typed }),
			});

			if (used) key.preventDefault();
		}),
	block_room: () => {
		const width = use_chat_width();

		// Leave one cell for the scrollbar.
		return () => Math.max(10, width() - 1);
	},
});

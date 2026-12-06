import type { Primitives } from '@svarness/ui';
import Markdown from '../Markdown.svelte';
import Box from './Box.svelte';
import Link from './Link.svelte';
import Span from './Span.svelte';
import Text from './Text.svelte';

// The terminal's drawing primitives for @svarness/ui: OpenTUI elements. A function,
// because Markdown renders directives, which use these.
export const terminal_primitives = (): Primitives => ({
	Box,
	Text,
	Span,
	Link,
	Markdown: Markdown as Primitives['Markdown'],
	text_width: (text) => Bun.stringWidth(text),
});

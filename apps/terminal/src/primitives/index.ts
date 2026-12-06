import type { Primitives } from '@svarness/ui';
import Markdown from '../markdown.svelte';
import Box from './box.svelte';
import Link from './link.svelte';
import Span from './span.svelte';
import Text from './text.svelte';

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

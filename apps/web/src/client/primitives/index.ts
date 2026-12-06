import type { Primitives } from '@svarness/ui';
import Markdown from '../Markdown.svelte';
import Box from './Box.svelte';
import Link from './Link.svelte';
import Span from './Span.svelte';
import Text from './Text.svelte';

// The page's drawing primitives for @svarness/ui: DOM elements with inline styles.
// A function, because Markdown renders directives, which use these.
export const web_primitives = (): Primitives => ({
	Box,
	Text,
	Span,
	Link,
	Markdown: Markdown as Primitives['Markdown'],
	// Monospace, so a cell is a character.
	text_width: (text) => Array.from(text).length,
});

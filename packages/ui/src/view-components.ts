import type { view_components } from '@svarness/views';
import type { Component } from 'svelte';
import { get_primitives } from './primitives.ts';
import Callout from './view-callout.svelte';
import Chart from './view-chart.svelte';
import Cut from './view-cut.svelte';
import Link from './view-link.svelte';
import Progress from './view-progress.svelte';
import Tree from './view-tree.svelte';

export { plan_view, take } from '@svarness/views/runtime';

// The host supplies the primitives via context. Cut belongs only to the
// wrapper; Link checks the URL before handing it to the host's Link.
export function get_view_components() {
	const primitives = get_primitives();

	return {
		Box: primitives.Box,
		Text: primitives.Text,
		Span: primitives.Span,
		Link,
		Callout,
		Chart,
		Tree,
		Progress,
		Cut,
	} satisfies Record<
		keyof typeof view_components | 'Cut',
		Component<any>
	>;
}

<script lang="ts">
	import {
		set_primitives,
		set_view_theme,
		type Primitives,
	} from '@svarness/ui';
	import { css_theme } from '@svarness/view';
	import type { Component } from 'svelte';
	import Box from '../client/primitives/box.svelte';
	import Link from '../client/primitives/link.svelte';
	import Span from '../client/primitives/span.svelte';
	import Text from '../client/primitives/text.svelte';
	import Nothing from './nothing.svelte';

	let {
		view_component,
		data,
	}: { view_component: Component<{ data: unknown }>; data: unknown } =
		$props();

	// The page's DOM primitives, without directives: a view cannot use them, and
	// leaving them out keeps the directive code out of the frame.
	set_primitives({
		Box,
		Text,
		Span,
		Link,
		Directive: Nothing as Primitives['Directive'],
		Image: Nothing as Primitives['Image'],
		Pixels: Nothing as Primitives['Pixels'],
		Scroll: Nothing as Primitives['Scroll'],
		Input: Nothing as Primitives['Input'],
		reduced_motion: () => false,
		text_width: (text) => Array.from(text).length,
		link_href: () => '',
		block_room: () => () => undefined,
		text_room: () => () => undefined,
		// A view takes no keys.
		on_key: () => {},
	});

	set_view_theme(() => css_theme);

	// A component tag needs a capitalised name.
	const View = $derived(view_component);

	const one_line = (error: unknown) =>
		(error instanceof Error ? error.message : String(error))
			.split('\n')[0]
			.slice(0, 200);
</script>

<svelte:boundary>
	<View {data} />
	{#snippet failed(error)}
		<div class="warn">⚠ {one_line(error)}</div>
	{/snippet}
</svelte:boundary>

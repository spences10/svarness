<script lang="ts">
	import { scroll_options } from '@svarness/app/scroll-bar';
	import { pin_layout } from '@svarness/app/widgets/pins';
	import { get_primitives } from '@svarness/ui';
	import PickerFrame from '@svarness/ui/picker-frame.svelte';
	import type { Theme } from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import type {
		MouseEvent,
		ScrollBoxRenderable,
	} from 'opentui-svelte/core';
	import { onMount, type Snippet } from 'svelte';
	import { cubicIn, cubicOut } from 'svelte/easing';
	import { Tween } from 'svelte/motion';
	import { use_dimensions } from '../dimensions.ts';

	let {
		theme,
		onclose,
		title,
		footer,
		onmove,
		onback,
		children,
	}: {
		theme: Theme;
		onclose: () => void;
		title: string;
		footer?: string;
		// A windowed list moves its selection instead of scrolling the frame.
		onmove?: (delta: number) => void;
		onback?: () => boolean;
		children: Snippet<[number]>;
	} = $props();

	const dimensions = use_dimensions();

	const width = $derived(
		pin_layout(dimensions.width) === 'column'
			? Math.round(dimensions.width * 0.55)
			: dimensions.width,
	);

	const { reduced_motion } = get_primitives();

	const offset = new Tween(reduced_motion() ? 0 : 1, {
		duration: 180,
		easing: cubicOut,
	});

	let closing = false;
	let scroll: ScrollBoxRenderable | undefined;
	let pending = 0;

	onMount(() => {
		if (reduced_motion()) return;
		offset.target = 0;

		return () => void offset.set(0, { duration: 0 });
	});

	async function close() {
		if (closing) return;
		closing = true;

		if (!reduced_motion())
			await offset.set(1, {
				duration: 150 * (1 - offset.current),
				easing: cubicIn,
			});
		onclose();
	}

	// Terminals can deliver several wheel ticks between paints. Spread a
	// burst across frames, but keep a single tick as precise as an arrow.
	function step() {
		if (!pending || !scroll) return;

		const rows =
			Math.sign(pending) * Math.ceil(Math.abs(pending) / 3);

		const before = scroll.scrollTop;
		scroll.scrollBy(rows);
		pending = scroll.scrollTop === before ? 0 : pending - rows;

		if (pending) scroll.afterLayout(step);
	}

	function wheel(event: MouseEvent) {
		const direction = event.scroll?.direction;

		if (event.modifiers.shift) return;

		if (direction !== 'up' && direction !== 'down') return;
		const delta = direction === 'up' ? -1 : 1;

		if (onmove) {
			event.stopPropagation();

			return onmove(delta);
		}

		if (!scroll || reduced_motion()) return;
		event.stopPropagation();

		if (!pending) scroll.afterLayout(step);
		pending = pending * delta < 0 ? delta : pending + delta;
	}

	onKeyPress((key) => {
		if (key.name === 'escape') {
			if (!onback?.()) void close();
		} else if (onmove) return;
		else if (key.name === 'pageup') scroll?.scrollBy(-1, 'viewport');
		else if (key.name === 'pagedown') scroll?.scrollBy(1, 'viewport');
		else if (key.name === 'up') scroll?.scrollBy(-1);
		else if (key.name === 'down') scroll?.scrollBy(1);
		else return;
		pending = 0;
		key.preventDefault();
	});
</script>

<box
	position="absolute"
	right={-Math.round(width * offset.current)}
	top={0}
	{width}
	height="100%"
>
	<PickerFrame {title} {theme} {width} height="100%" {footer}>
		{#if onmove}
			<box flexGrow={1} minHeight={1} onMouseScroll={wheel}>
				{@render children(Math.max(1, width - 6))}
			</box>
		{:else}
			<scrollbox
				flexGrow={1}
				minHeight={1}
				scrollX={false}
				scrollbarOptions={scroll_options(theme)}
				{@attach (el) => {
					scroll = el.renderable;
				}}
			>
				<box flexShrink={0} onMouseScroll={wheel}>
					<!-- Two borders, four padding cells and the scrollbar. -->
					{@render children(Math.max(1, width - 7))}
				</box>
			</scrollbox>
		{/if}
	</PickerFrame>
</box>

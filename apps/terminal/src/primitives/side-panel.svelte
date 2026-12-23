<script lang="ts">
	import { scroll_options } from '@svarness/app/scroll-bar';
	import { pin_layout } from '@svarness/app/widgets/pins';
	import type { KeyHints, Theme } from '@svarness/presentation';
	import { get_primitives } from '@svarness/ui';
	import PickerFrame from '@svarness/ui/picker-frame.svelte';
	import { onKeyPress } from 'opentui-svelte';
	import type {
		MouseEvent,
		ScrollBoxRenderable,
		TextRenderable,
	} from 'opentui-svelte/core';
	import { onMount, type Snippet } from 'svelte';
	import { cubicIn, cubicOut } from 'svelte/easing';
	import { Tween } from 'svelte/motion';
	import { use_dimensions } from '../dimensions.ts';
	import { smooth_scroll, vertical_tick } from './smooth-scroll.ts';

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
		footer?: KeyHints | string;
		onmove?: (delta: number) => void;
		onback?: () => boolean;
		children: Snippet<
			[number, (target: TextRenderable, line: number) => void]
		>;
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

	function center_line(target: TextRenderable, line: number) {
		const box = scroll;
		box?.afterLayout(() => {
			if (target.isDestroyed) return;
			const row = target.lineInfo.lineSources.indexOf(line - 1);

			if (row < 0) return;
			box.scrollBy(
				target.screenY -
					box.viewport.screenY +
					row -
					Math.floor(box.viewport.height / 2),
			);
		});
	}

	function move_selection(event: MouseEvent) {
		const delta = vertical_tick(event);

		if (!delta) return;
		event.stopPropagation();
		onmove?.(delta);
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
		scroll?.scrollAcceleration.reset();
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
			<box flexGrow={1} minHeight={1} onMouseScroll={move_selection}>
				{@render children(Math.max(1, width - 6), center_line)}
			</box>
		{:else}
			<scrollbox
				flexGrow={1}
				minHeight={1}
				scrollX={false}
				scrollbarOptions={scroll_options(theme)}
				{@attach (el) => {
					scroll = el.renderable;
					smooth_scroll(scroll, reduced_motion);
				}}
			>
				<box flexShrink={0}>
					{@render children(Math.max(1, width - 7), center_line)}
				</box>
			</scrollbox>
		{/if}
	</PickerFrame>
</box>

<script lang="ts">
	import type { MouseEvent, OptimizedBuffer } from '@opentui/core';
	import { onAnimationTick } from 'opentui-svelte';
	import {
		boot_log,
		cell_pixels,
		decrypt,
		splash_size,
		splash_tagline,
		splash_timing,
		SplashScene,
		type BootFact,
		type Theme,
	} from '@svarness/view';

	let {
		theme,
		width,
		facts,
		animate,
		leaving = false,
	}: {
		theme: Theme;
		width: number;
		// The boot log's lines: real facts about this start.
		facts: readonly BootFact[];
		// Off: the finished sign straight away, nothing moving.
		animate: boolean;
		// The user has started typing: the LEDs scatter.
		leaving?: boolean;
	} = $props();

	const size = $derived(splash_size(width));

	const scene = $derived(
		size && new SplashScene(size, theme, { animate }),
	);

	// The text's own clock; it keeps going after the scene settles.
	let time = $state(0);

	let running = $state(true);

	// When the last boot log line has finished typing.
	const typed_by = $derived(
		splash_timing.boot_log +
			facts.reduce(
				(total, fact) =>
					total + fact.label.length + fact.value.length + 2,
				0,
			) /
				90,
	);

	// Ticks while something moves; stops so an idle splash costs nothing.
	onAnimationTick(
		() => (animate && (running || leaving) ? 30 : undefined),
		(delta) => {
			if (leaving) scene?.leave();
			scene?.step(delta / 1000);
			time += delta / 1000;

			if (time > typed_by && (scene?.done ?? true)) running = false;
		},
	);

	function draw(
		this: { x: number; y: number },
		buffer: OptimizedBuffer,
	) {
		if (!scene) return;
		const pixels = scene.render();

		buffer.drawSuperSampleBuffer(
			this.x,
			this.y,
			pixels,
			pixels.length,
			'rgba8unorm',
			scene.width * 4,
		);
	}

	// Moving the mouse over the sign stirs the LEDs.
	function stir(this: { x: number; y: number }, event: MouseEvent) {
		if (!scene || !animate) return;
		scene.stir(
			(event.x - this.x + 0.5) * cell_pixels,
			(event.y - this.y + 0.5) * cell_pixels,
		);
		running = true;
	}

	const shown_time = $derived(animate ? time : Infinity);

	const tagline = $derived(
		decrypt(splash_tagline, shown_time, ...splash_timing.tagline),
	);

	const log = $derived(
		boot_log(facts, shown_time, splash_timing.boot_log),
	);
</script>

<box flexDirection="column" alignItems="center" marginTop={1}>
	{#if scene}
		<box
			width={scene.width / cell_pixels}
			height={scene.height / cell_pixels}
			renderAfter={draw}
			onMouseMove={stir}
		></box>
	{:else}
		<text><b fg={theme.accent}>SVARNESS</b></text>
	{/if}
	<text marginTop={1} fg={theme.text} content={tagline || ' '}></text>
	<box flexDirection="column" marginTop={1}>
		{#each log as line, i (i)}
			<text fg={theme.muted} content={line}></text>
		{/each}
	</box>
</box>

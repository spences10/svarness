<script lang="ts">
	import {
		fact_colors,
		facts_typed_in,
		splash_size,
		SplashScene,
		typed_facts,
	} from '@svarness/view';
	import type { WebTheme, WireScalars } from '../wire/index.ts';

	let {
		splash,
		theme,
	}: {
		splash: NonNullable<WireScalars['splash']>;
		theme: WebTheme;
	} = $props();

	// The sign's pixels are 2 CSS pixels across, as in a terminal whose
	// cells are 10 by 22.
	const pixel = 2;
	const size = splash_size(40, { width: 5, height: 11 });

	// Seconds since the sign was lit, for typing the lines under it.
	let typing = $state(0);

	const typed = $derived(
		typed_facts(splash.facts, splash.animate ? typing : Infinity),
	);

	const value_colors = $derived(fact_colors(splash.facts, theme));

	/** Draws the sign, and runs its animation unless the system asks for less motion. */
	function sign(canvas: HTMLCanvasElement) {
		const context = canvas.getContext('2d');

		if (!size || !context) return;

		const moves =
			splash.animate &&
			!matchMedia('(prefers-reduced-motion: reduce)').matches;

		const scene = new SplashScene(size, theme.background, {
			animate: moves,
		});

		const image = context.createImageData(size.width, size.height);
		let shown = -1;

		const draw = () => {
			const pixels = scene.render();

			if (shown === scene.frame) return;
			shown = scene.frame;
			image.data.set(pixels);
			context.putImageData(image, 0, 0);
		};

		draw();
		typing = moves ? 0 : Infinity;

		if (!moves) return;
		const typed_by = facts_typed_in(splash.facts);
		let last = performance.now();

		let frame = requestAnimationFrame(function tick(now) {
			const seconds = (now - last) / 1000;

			last = now;

			if (scene.done) typing += seconds;
			else scene.step(seconds);
			draw();

			if (!scene.done || typing < typed_by)
				frame = requestAnimationFrame(tick);
		});

		return () => cancelAnimationFrame(frame);
	}
</script>

<div class="splash">
	{#if size}
		<canvas
			width={size.width}
			height={size.height}
			style:width="{size.width * pixel}px"
			aria-hidden="true"
			{@attach sign}
		></canvas>
	{/if}
	<dl class="splash-facts">
		{#each typed as fact, i (i)}
			<div>
				<dt class="muted">{fact.label}</dt>
				<dd>
					{#each fact.value as char, column (column)}<span
							style:color={value_colors[column]}>{char}</span
						>{/each}
				</dd>
			</div>
		{/each}
	</dl>
</div>

<script lang="ts">
	import type { PixelsProps } from '@svarness/ui';

	// `columns` is the source's to fit: it sizes itself by it.
	let { source, animate, more, ontick }: PixelsProps = $props();

	// Pixels 5 across and 11 down a cell, as in a terminal whose cells are
	// 10 by 22 screen pixels.
	const frames = $derived(source({ width: 5, height: 11 }));

	/** Draws the frames, and runs them while `animate`. */
	function draw(canvas: HTMLCanvasElement) {
		const context = canvas.getContext('2d');

		if (!frames || !context) return;
		const current = frames;

		const image = context.createImageData(
			current.size.width,
			current.size.height,
		);

		let shown = -1;

		const paint = () => {
			const pixels = current.render();

			if (shown === current.frame) return;
			shown = current.frame;
			image.data.set(pixels);
			context.putImageData(image, 0, 0);
		};

		paint();

		if (!animate) return;
		let last = performance.now();

		let id = requestAnimationFrame(function tick(now) {
			const seconds = (now - last) / 1000;

			last = now;

			if (current.done) ontick?.(seconds);
			else current.step(seconds);
			paint();

			if (!current.done || more) id = requestAnimationFrame(tick);
		});

		return () => cancelAnimationFrame(id);
	}
</script>

{#if frames}
	<canvas
		width={frames.size.width}
		height={frames.size.height}
		style="width:{frames.size
			.columns}ch;max-width:100%;height:auto;image-rendering:pixelated;flex-shrink:0"
		aria-hidden="true"
		{@attach draw}
	></canvas>
{/if}

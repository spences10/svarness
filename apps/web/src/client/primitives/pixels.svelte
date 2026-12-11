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
		// The frame asked for, or 0 while nothing moves.
		let id = 0;
		// Done once: the caller's own parts keep their clock from then on,
		// even while a stir moves the source again.
		let finished = false;

		const tick = (now: number) => {
			const seconds = (now - last) / 1000;

			last = now;

			if (current.done) finished = true;
			else current.step(seconds);

			if (finished) ontick?.(seconds);
			paint();
			id = !current.done || more ? requestAnimationFrame(tick) : 0;
		};

		id = requestAnimationFrame(tick);

		// The pointer over the canvas, as a pixel of the source.
		const stir = (event: PointerEvent) => {
			const box = canvas.getBoundingClientRect();

			current.stir?.(
				((event.clientX - box.left) / box.width) * current.size.width,
				((event.clientY - box.top) / box.height) *
					current.size.height,
			);

			if (id || current.done) return;
			last = performance.now();
			id = requestAnimationFrame(tick);
		};

		canvas.addEventListener('pointermove', stir);

		return () => {
			canvas.removeEventListener('pointermove', stir);
			cancelAnimationFrame(id);
		};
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

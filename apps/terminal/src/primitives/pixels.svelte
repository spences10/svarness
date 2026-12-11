<script lang="ts">
	import {
		NativeImage,
		type MouseEvent,
		type OptimizedBuffer,
	} from '@opentui/core';
	import type { PixelSource, PixelsProps } from '@svarness/ui';
	import {
		art_cell,
		halve_rows,
		type CellSize,
	} from '@svarness/view';
	import { getRenderer, onAnimationTick } from 'opentui-svelte';
	import { onDestroy } from 'svelte';

	// `columns` is the source's to fit: it sizes itself by it.
	let { source, animate, more, ontick }: PixelsProps = $props();

	const renderer = getRenderer();

	// The terminal's cell size in screen pixels, once it reports one: the
	// picture is then sent as an image. Measured as OpenTUI's image does.
	const screen_cell = (): CellSize | undefined => {
		const resolution = renderer.resolution;
		const { terminalWidth: cols, terminalHeight: rows } = renderer;

		if (!resolution || !cols || !rows) return undefined;

		return {
			width: Math.round(resolution.width / cols),
			height: Math.round(resolution.height / rows),
		};
	};

	// The terminal answers the size query after the app starts, with no
	// event, so draw() checks again each time and switches to images.
	let image_cell = $state(screen_cell());

	// Without images: square pixels 2 across and 4 down a cell, halved to
	// the 2 by 2 that OpenTUI's block drawing takes.
	const frames = $derived(
		source(
			image_cell ? art_cell(image_cell) : { width: 2, height: 4 },
		),
	);

	const size = $derived(frames?.size);

	// The pointer has stirred the source and it has not come to rest. The
	// source's `done` is not reactive, so this says when to look again.
	let stirred = $state(false);

	// Stops once the source is done and nothing else moves, so an idle
	// picture costs nothing.
	const moving = $derived(
		animate && (stirred || !frames?.done || more),
	);

	// The source that has been done once: the caller's own parts keep
	// their clock from then on, even while a stir moves it again.
	let finished: PixelSource | undefined;

	onAnimationTick(
		() => (moving ? 24 : undefined),
		(delta) => {
			const seconds = delta / 1000;

			if (frames?.done) finished = frames;
			else frames?.step(seconds);

			if (!frames || finished === frames) ontick?.(seconds);

			if (frames?.done) stirred = false;
			renderer.requestRender();
		},
	);

	// The pointer over the picture, as a pixel of the source.
	function stir(this: { x: number; y: number }, event: MouseEvent) {
		if (!animate || !frames?.stir) return;
		const { width, height, columns, rows } = frames.size;

		frames.stir(
			((event.x - this.x + 0.5) * width) / columns,
			((event.y - this.y + 0.5) * height) / rows,
		);
		stirred = !frames.done;
	}

	// The image on screen and the source frame it shows. The same image is
	// drawn again until the source changes: a new one each draw makes the
	// terminal replace it, which flickers.
	let shown:
		| { image: NativeImage; source: PixelSource; frame: number }
		| undefined;

	onDestroy(() => shown?.image.dispose());

	// The pixels scaled up to the screen without smoothing, so each stays a
	// crisp square.
	function image_of(
		current: PixelSource,
		pixels: Uint8Array,
		to: CellSize,
	) {
		if (shown?.source === current && shown.frame === current.frame)
			return shown.image;

		const small = NativeImage.fromRgba(
			pixels,
			current.size.width,
			current.size.height,
		);

		const image = small.resize({
			width: current.size.columns * to.width,
			height: current.size.rows * to.height,
			kernel: 'nearest',
		});

		small.dispose();
		shown?.image.dispose();
		shown = { image, source: current, frame: current.frame };

		return image;
	}

	function draw(
		this: { x: number; y: number },
		buffer: OptimizedBuffer,
	) {
		const measured = screen_cell();

		if (
			measured?.width !== image_cell?.width ||
			measured?.height !== image_cell?.height
		)
			image_cell = measured;

		if (!frames) return;
		const pixels = frames.render();
		const image = image_cell && image_of(frames, pixels, image_cell);

		if (image) {
			buffer.drawImage(
				image,
				this.x,
				this.y,
				frames.size.columns,
				frames.size.rows,
				image.width,
				image.height,
			);

			return;
		}

		const blocks = halve_rows(
			pixels,
			frames.size.width,
			frames.size.height,
		);

		buffer.drawSuperSampleBuffer(
			this.x,
			this.y,
			blocks,
			blocks.length,
			'rgba8unorm',
			frames.size.width * 4,
		);
	}
</script>

{#if size}
	<box
		width={size.columns}
		height={size.rows}
		renderAfter={draw}
		onMouseMove={stir}
	></box>
{/if}

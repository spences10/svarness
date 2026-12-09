<script lang="ts">
	import {
		NativeImage,
		type MouseEvent,
		type OptimizedBuffer,
	} from '@opentui/core';
	import { getRenderer, onAnimationTick } from 'opentui-svelte';
	import { onDestroy } from 'svelte';
	import {
		boot_log,
		decrypt,
		halve_rows,
		splash_size,
		splash_tagline,
		splash_timing,
		SplashScene,
		type BootFact,
		type CellSize,
		type SplashLayout,
		type Theme,
	} from '@svarness/view';

	let {
		theme,
		width,
		facts,
		animate,
		leaving = false,
		layout = 'sign',
	}: {
		theme: Theme;
		width: number;
		// The boot log's lines: real facts about this start.
		facts: readonly BootFact[];
		// Off: the finished scene straight away, nothing moving.
		animate: boolean;
		// The user has started typing: the LEDs scatter.
		leaving?: boolean;
		// The icon alone, or the icon and the LED sign.
		layout?: SplashLayout;
	} = $props();

	const renderer = getRenderer();

	// The terminal's real cell size when it reports one: the scene is then
	// sent as an image (kitty or sixel; OpenTUI picks, or falls back to
	// blocks). Without it, square pixels 2 across and 4 down a cell, halved
	// to the 2 by 2 that OpenTUI's block drawing takes.
	const pixel_cell = (): CellSize | undefined => {
		const resolution = renderer.resolution;

		const { terminalWidth: columns, terminalHeight: rows } = renderer;

		if (!resolution || !columns || !rows) return undefined;

		// Measured as OpenTUI's image renderable measures cells.
		return {
			width: resolution.width / columns,
			height: resolution.height / rows,
		};
	};

	// The terminal answers the size query after the app starts, with no
	// event, so draw() checks again each time and switches to images.
	let image_cell = $state(pixel_cell());

	const same_cell = (a?: CellSize, b?: CellSize) =>
		a?.width === b?.width && a?.height === b?.height;

	const cell = $derived(image_cell ?? { width: 2, height: 4 });

	// With images, the scene is drawn small and scaled up without
	// smoothing, so it reads as pixel art: about 3 screen pixels a pixel,
	// a whole number of them across each cell.
	const scene_cell = $derived.by((): CellSize => {
		if (!image_cell) return cell;
		const across = Math.max(2, Math.round(image_cell.width / 3));

		return {
			width: across,
			height: Math.round(
				(image_cell.height / image_cell.width) * across,
			),
		};
	});

	const size = $derived(splash_size(width, scene_cell, layout));

	const scene = $derived(
		size && new SplashScene(size, theme, { animate, layout }),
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

	// Images cost more to send than cells, so they tick slower. Stops once
	// nothing moves, so an idle splash costs nothing.
	const fps = $derived.by(() => {
		if (!animate || (!running && !leaving)) return undefined;

		return image_cell ? 15 : 30;
	});

	onAnimationTick(
		() => fps,
		(delta) => {
			if (leaving) scene?.leave();
			scene?.step(delta / 1000);
			time += delta / 1000;

			if (time > typed_by && (scene?.done ?? true)) running = false;
		},
	);

	// The image last sent; freed once the next one replaces it.
	let shown: NativeImage | undefined;

	onDestroy(() => shown?.dispose());

	function draw(
		this: { x: number; y: number },
		buffer: OptimizedBuffer,
	) {
		const measured = pixel_cell();

		if (!same_cell(measured, image_cell)) image_cell = measured;

		if (!scene || !size) return;
		const pixels = scene.render();

		if (!image_cell) {
			const blocks = halve_rows(pixels, size.width, size.height);

			buffer.drawSuperSampleBuffer(
				this.x,
				this.y,
				blocks,
				blocks.length,
				'rgba8unorm',
				size.width * 4,
			);

			return;
		}

		const small = NativeImage.fromRgba(
			pixels,
			size.width,
			size.height,
		);

		const image = small.resize({
			width: Math.round(size.columns * image_cell.width),
			height: Math.round(size.rows * image_cell.height),
			kernel: 'nearest',
		});

		small.dispose();

		buffer.drawImage(
			image,
			this.x,
			this.y,
			size.columns,
			size.rows,
			image.width,
			image.height,
		);
		shown?.dispose();
		shown = image;
	}

	// Moving the mouse over the scene stirs the LEDs.
	function stir(this: { x: number; y: number }, event: MouseEvent) {
		if (!scene || !animate) return;
		scene.stir(
			(event.x - this.x + 0.5) * scene_cell.width,
			(event.y - this.y + 0.5) * scene_cell.height,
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
	{#if size}
		<box
			width={size.columns}
			height={size.rows}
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

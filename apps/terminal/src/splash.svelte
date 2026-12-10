<script lang="ts">
	import { NativeImage, type OptimizedBuffer } from '@opentui/core';
	import { getRenderer, onAnimationTick } from 'opentui-svelte';
	import { onDestroy } from 'svelte';
	import {
		art_cell,
		fact_colors,
		facts_typed_in,
		halve_rows,
		splash_size,
		SplashScene,
		typed_facts,
		type CellSize,
		type SplashFact,
		type Theme,
	} from '@svarness/view';

	let {
		theme,
		width,
		facts,
		animate = true,
	}: {
		theme: Theme;
		width: number;
		// The lines under the sign.
		facts: readonly SplashFact[];
		// Off: the finished sign and lines straight away, nothing moving.
		animate?: boolean;
	} = $props();

	const renderer = getRenderer();

	// The terminal's cell size in screen pixels, once it reports one: the
	// sign is then sent as an image. Measured as OpenTUI's image does.
	const screen_cell = (): CellSize | undefined => {
		const resolution = renderer.resolution;
		const { terminalWidth: columns, terminalHeight: rows } = renderer;

		if (!resolution || !columns || !rows) return undefined;

		return {
			width: Math.round(resolution.width / columns),
			height: Math.round(resolution.height / rows),
		};
	};

	// The terminal answers the size query after the app starts, with no
	// event, so draw() checks again each time and switches to images.
	let image_cell = $state(screen_cell());

	// Without images: square pixels 2 across and 4 down a cell, halved to
	// the 2 by 2 that OpenTUI's block drawing takes.
	const cell = $derived(
		image_cell ? art_cell(image_cell) : { width: 2, height: 4 },
	);

	const size = $derived(splash_size(width, cell));

	const scene = $derived(
		size && new SplashScene(size, theme.background, { animate }),
	);

	// Seconds since the sign was lit, for typing the lines under it.
	let typing = $state(0);

	const typed = $derived(
		typed_facts(facts, animate ? typing : Infinity),
	);

	// One gradient of the theme's colours across the values.
	const value_colors = $derived(fact_colors(facts, theme));

	const moving = $derived(
		animate && (!scene?.done || typing < facts_typed_in(facts)),
	);

	// Stops once the sign is lit and the lines are typed, so an idle
	// splash costs nothing.
	onAnimationTick(
		() => (moving ? 24 : undefined),
		(delta) => {
			if (scene && !scene.done) scene.step(delta / 1000);
			else typing += delta / 1000;
			renderer.requestRender();
		},
	);

	// The image on screen and the scene frame it shows. The same image is
	// drawn again until the scene changes: a new one each draw makes the
	// terminal replace it, which flickers.
	let shown:
		| { image: NativeImage; scene: SplashScene; frame: number }
		| undefined;

	onDestroy(() => shown?.image.dispose());

	// The scene's pixels scaled up to the screen without smoothing, so
	// each stays a crisp square.
	function image_of(pixels: Uint8Array, to: CellSize) {
		if (!scene || !size) return undefined;

		if (shown?.scene === scene && shown.frame === scene.frame)
			return shown.image;

		const small = NativeImage.fromRgba(
			pixels,
			size.width,
			size.height,
		);

		const image = small.resize({
			width: size.columns * to.width,
			height: size.rows * to.height,
			kernel: 'nearest',
		});

		small.dispose();
		shown?.image.dispose();
		shown = { image, scene, frame: scene.frame };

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

		if (!scene || !size) return;
		const pixels = scene.render();
		const image = image_cell && image_of(pixels, image_cell);

		if (image) {
			buffer.drawImage(
				image,
				this.x,
				this.y,
				size.columns,
				size.rows,
				image.width,
				image.height,
			);

			return;
		}

		const blocks = halve_rows(pixels, size.width, size.height);

		buffer.drawSuperSampleBuffer(
			this.x,
			this.y,
			blocks,
			blocks.length,
			'rgba8unorm',
			size.width * 4,
		);
	}
</script>

<!-- Grows to fill the empty conversation, so the sign sits mid-way down. -->
<box
	flexDirection="column"
	alignItems="center"
	justifyContent="center"
	flexGrow={1}
>
	{#if size}
		<box width={size.columns} height={size.rows} renderAfter={draw}
		></box>
	{/if}
	<box flexDirection="column" marginTop={1}>
		{#each typed as fact, i (i)}
			<box flexDirection="row" height={1}>
				<text fg={theme.muted} content={fact.label}></text>
				<!-- A text a character: each has its own colour. -->
				{#each fact.value as char, column (column)}
					<text fg={value_colors[column]} content={char}></text>
				{/each}
			</box>
		{/each}
	</box>
</box>

<script lang="ts">
	// Every splash version, stacked and labelled, to compare and pick
	// one. `pnpm run splash:gallery`; r replays them all, q quits.
	import { ticker } from '@svarness/ui';
	import {
		block_frames,
		block_rows,
		dot_frames,
		dot_rows,
		dot_width,
		type Theme,
	} from '@svarness/view';
	import { getRenderer, onKeyPress } from 'opentui-svelte';
	import Splash from './splash.svelte';
	import SplashRuns from './splash-runs.svelte';
	import { use_dimensions } from './dimensions.ts';

	let { theme, version }: { theme: Theme; version: string } =
		$props();

	const renderer = getRenderer();
	const dimensions = use_dimensions();

	let run = $state(0);

	onKeyPress((key) => {
		if (key.name === 'r') run++;
		if (key.name === 'q' || (key.ctrl && key.name === 'c'))
			renderer.destroy();
	});

	const colors = $derived([
		theme.accent,
		theme.warning,
		theme.success,
	]);

	const facts = $derived([
		{ label: 'version', value: `svarness ${version}` },
		{ label: 'runtime', value: `Node ${process.versions.node}` },
		{ label: 'workspace', value: 'svarness' },
	]);

	// A fresh ticker for each replay: reading `run` makes a new one.
	const block_tick = $derived.by(() => {
		void run;

		return ticker(40, block_frames * 2);
	});

	const packed_tick = $derived.by(() => {
		void run;

		return ticker(40, dot_frames);
	});

	const spaced_tick = $derived.by(() => {
		void run;

		return ticker(40, dot_frames);
	});
</script>

<scrollbox
	width="100%"
	height="100%"
	backgroundColor={theme.background}
	focused
>
	<box flexDirection="column" padding={1} gap={1}>
		<text fg={theme.muted}
			>Splash versions. ↑ ↓ scroll · r replays · q quits</text
		>
		{#key run}
			<box flexDirection="column" alignItems="center" gap={1}>
				<text fg={theme.accent} content="1  Block letters"></text>
				<box flexDirection="column">
					<SplashRuns rows={block_rows(colors, block_tick())} />
				</box>
			</box>
			<box flexDirection="column" alignItems="center" gap={1}>
				<text fg={theme.accent} content="2  LED board, packed"></text>
				<box flexDirection="column">
					<SplashRuns
						rows={dot_rows(
							colors,
							theme.border,
							packed_tick(),
							false,
						)}
					/>
				</box>
			</box>
			<box flexDirection="column" alignItems="center" gap={1}>
				<text fg={theme.accent} content="3  LED board, spaced"></text>
				{#if dimensions.width - 2 >= dot_width(true)}
					<box flexDirection="column">
						<SplashRuns
							rows={dot_rows(
								colors,
								theme.border,
								spaced_tick(),
								true,
							)}
						/>
					</box>
				{:else}
					<text
						fg={theme.muted}
						content={`Needs ${dot_width(true)} columns.`}
					></text>
				{/if}
			</box>
			<box flexDirection="column" alignItems="center">
				<text fg={theme.accent} content="4  Pixel scene"></text>
				<Splash
					{theme}
					width={dimensions.width - 4}
					{facts}
					animate
				/>
			</box>
		{/key}
	</box>
</scrollbox>

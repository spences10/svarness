<script lang="ts">
	import CopyButton from '#lib/components/copy-button.svelte';
	import Icon from '#lib/components/icon.svelte';
	import sunset from '#lib/creations/midnight-pass.webp';
	import train from '#lib/creations/night-train.webp';
	import orbit from '#lib/creations/orbit.webp';
	import radio from '#lib/creations/radio-aurora.webp';
	import pond from '#lib/creations/still-water.webp';
	import git from '#lib/creations/working-tree.webp';
	import { Dialog } from 'bits-ui';

	const creations = [
		{
			title: 'Midnight Pass',
			src: sunset,
			alt: 'A pixel sunset reflected in a lake between two mountain ridges.',
			prompt:
				'Draw a pixel-art sunset over a mountain lake in a terminal view. Use coloured half blocks for the reflection.',
		},
		{
			title: 'Night Train',
			src: train,
			alt: 'A departure board with six trains, the Aurora Express route and a seat map showing 42 of 48 seats booked.',
			prompt:
				'Make a station departure board with six fictional night trains. Show the route and a seat map for the next one.',
		},
		{
			title: 'Radio Aurora',
			src: radio,
			alt: 'A multicoloured frequency spectrum, stereo meters and playback progress for a fictional radio station.',
			prompt:
				'Design a late-night radio player in a terminal view. Use sample data for the spectrum, stereo meters and track progress.',
		},
		{
			title: 'Working Tree',
			src: git,
			alt: 'A Git snapshot showing changes across 31 files and a heatmap of the last 150 commits by day and hour.',
			prompt:
				'Summarise the changes since HEAD by folder. Chart lines added and removed, then draw a heatmap of the last 150 commits in three-hour windows.',
		},
		{
			title: 'Still Water',
			src: pond,
			alt: 'Two orange and white koi swimming among lily pads and pink flowers, drawn with terminal characters.',
			prompt:
				'Draw two koi circling each other in a deep green pond. Use coloured half blocks for the fish, ripples and water lilies.',
		},
		{
			title: 'Orbit 07',
			src: orbit,
			alt: 'A pixel-art satellite tracing a golden orbit around Earth, with sample altitude, speed and elapsed time.',
			prompt:
				'Make a pixel-art satellite tracker with a tiny Earth, a golden orbital path and a strip of sample telemetry.',
		},
	];
</script>

<div
	class="col-span-full mt-3 grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3"
>
	{#each creations as item (item.src)}
		<Dialog.Root>
			<Dialog.Trigger
				class="group overflow-hidden rounded-lg border bg-card text-left transition-colors hover:border-link focus-visible:border-link"
				aria-label={`Enlarge ${item.title}`}
			>
				<img
					src={item.src}
					alt={item.alt}
					loading="lazy"
					class="aspect-[520/401] w-full bg-[#101724] object-contain"
				/>
				<span
					class="flex items-center justify-between gap-1 border-t px-2.5 py-3 font-mono text-xs font-semibold text-foreground group-hover:text-link sm:px-4 sm:text-base"
				>
					{item.title}
					<Icon name="expand" size={15} />
				</span>
			</Dialog.Trigger>
			<Dialog.Portal>
				<Dialog.Overlay
					class="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm"
				/>
				<Dialog.Content
					class="fixed top-1/2 left-1/2 z-50 max-h-[94dvh] w-[94vw] max-w-2xl -translate-1/2 overflow-auto rounded-lg border bg-background shadow-2xl"
				>
					<div
						class="sticky top-0 flex items-center justify-between border-b bg-card px-4 py-2"
					>
						<Dialog.Title class="font-mono font-bold">
							{item.title}
						</Dialog.Title>
						<Dialog.Close
							class="rounded-md border px-3 py-1.5 font-mono text-sm hover:border-link"
						>
							Close
						</Dialog.Close>
					</div>
					<img
						src={item.src}
						alt={item.alt}
						class="max-h-[62dvh] w-full bg-[#101724] object-contain"
					/>
					<div
						class="flex items-start justify-between gap-3 border-t p-4"
					>
						<Dialog.Description class="text-secondary-foreground">
							<strong
								class="mb-1 block font-mono text-sm text-foreground"
							>
								Try this prompt
							</strong>
							{item.prompt}
						</Dialog.Description>
						<CopyButton
							value={item.prompt}
							label={`Copy prompt for ${item.title}`}
						/>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	{/each}
</div>

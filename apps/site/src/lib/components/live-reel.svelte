<!-- Only the selected demo mounts its frame. Reduced motion starts on the still. -->
<script lang="ts">
	import { doc_path } from '#lib/docs/links.ts';
	import { landing_copy } from '#lib/messaging.ts';
	import {
		frames,
		reel_page,
		reel_still,
		tall_below_px,
		type ReelControl,
		type Shape,
	} from '#lib/reels.ts';
	import { current_theme, default_theme } from '#lib/themes.ts';
	import { afterNavigate } from '$app/navigation';
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import Icon from './icon.svelte';
	import SelectionPill from './landing/selection-pill.svelte';
	import Button from './ui/button/button.svelte';
	import * as Tabs from './ui/tabs/index.ts';

	let { home = false }: { home?: boolean } = $props();
	const { reel_controls: controls } = landing_copy;

	const demos = $derived(
		home ? landing_copy.home_demos : landing_copy.browser_demos,
	);

	let selected = $state('');

	const scene = $derived(
		demos.find((demo) => demo.name === selected) ?? demos[0],
	);

	let theme = $state(default_theme);
	let available = $state(0);
	let width = $state(0);
	let near = $state(false);
	let chosen = $state<'play' | 'pause' | null>(null);
	let replay = $state(0);
	let loaded = $state('');
	let iframe = $state<HTMLIFrameElement>();
	let showcase: HTMLElement;
	let fullscreen = $state(false);
	let can_expand = $state(false);

	const shape: Shape = $derived(
		available > 0 && available < tall_below_px ? 'tall' : 'wide',
	);

	const frame = $derived(frames[shape]);
	const src = $derived(reel_page(scene.name, shape, theme));
	const key = $derived(`${src}:${replay}`);
	const ready = $derived(loaded === key);

	const wanted = $derived(
		chosen === 'play' ||
			(chosen === null && !prefersReducedMotion.current),
	);

	const live = $derived(
		near && width > 0 && (wanted || (ready && chosen === 'pause')),
	);

	const playing = $derived(live && wanted);
	const still = $derived(reel_still(scene.name, shape, theme));

	function select(name: string) {
		selected = name;
		chosen = null;
	}

	afterNavigate(({ to }) => {
		const name = to?.url.searchParams.get('demo');

		// Earlier homepage links used the pinned file as the edit demo.
		if (home && name === 'widgets') select('showreel');
		else if (name && demos.some((demo) => demo.name === name))
			select(name);
	});

	function playback() {
		const message: ReelControl = {
			reel_control: wanted ? 'resume' : 'pause',
		};

		iframe?.contentWindow?.postMessage(message, location.origin);
	}

	function toggle() {
		chosen = playing ? 'pause' : 'play';
		playback();
	}

	function restart() {
		chosen = 'play';
		replay++;
	}

	function watch_view(box: HTMLElement) {
		const observer = new IntersectionObserver(([entry]) => {
			near = entry?.isIntersecting ?? false;

			if (!near) loaded = '';
		});

		observer.observe(box);

		return () => observer.disconnect();
	}

	onMount(() => {
		can_expand = document.fullscreenEnabled;
		theme = current_theme();

		const observer = new MutationObserver(
			() => (theme = current_theme()),
		);

		observer.observe(document.documentElement, {
			attributeFilter: ['data-theme'],
		});

		return () => observer.disconnect();
	});

	async function expand() {
		try {
			if (fullscreen) await document.exitFullscreen();
			else await showcase.requestFullscreen();
		} catch {
			can_expand = false;
		}
	}
</script>

<svelte:document
	onfullscreenchange={() =>
		(fullscreen = document.fullscreenElement === showcase)}
/>

{#snippet control(
	label: string,
	icon: 'play' | 'pause' | 'replay' | 'shrink' | 'expand',
	action: () => void,
)}
	<Button
		variant="ghost"
		size="icon"
		class="hover:bg-background"
		aria-label={label}
		title={label}
		onclick={action}
	>
		<Icon name={icon} size={20} />
	</Button>
{/snippet}

<figure
	id="showcase"
	bind:this={showcase}
	class={[
		'overflow-hidden bg-background',
		fullscreen ? 'flex flex-col' : 'mb-(--space) rounded-lg border',
	]}
>
	<Tabs.Root value={scene.name} onValueChange={select} class="h-full">
		<div
			class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-card px-4 py-2.5 max-[44rem]:gap-2 max-[44rem]:p-2"
		>
			<Tabs.List
				aria-label={landing_copy.reel_label}
				class={home
					? 'grid grid-cols-4 gap-(--gap) [--gap:0.25rem] max-sm:w-full max-sm:[--gap:0.125rem]'
					: 'max-[44rem]:w-full max-[44rem]:justify-center'}
			>
				{#if home}
					<SelectionPill
						selected={demos.findIndex(
							(demo) => demo.name === scene.name,
						)}
						class="rounded-[0.625rem] bg-background inset-ring-link"
					/>
				{/if}
				{#each demos as demo, index (demo.name)}
					<Tabs.Trigger
						value={demo.name}
						style={home ? `grid-column: ${index + 1}` : undefined}
						class={home
							? 'relative row-start-1 hover:bg-transparent aria-selected:border-transparent aria-selected:bg-transparent max-sm:px-0 max-sm:text-[clamp(0.625rem,3.3vw,0.875rem)]'
							: 'max-[44rem]:px-2 max-[44rem]:text-[0.8125rem] max-[55rem]:[&_svg]:hidden'}
					>
						{#if !home && demo.name !== 'components'}
							<Icon
								name={demo.name === 'showreel' ? 'code' : demo.name}
							/>
						{/if}
						{demo.label}
					</Tabs.Trigger>
				{/each}
			</Tabs.List>
			<div class="ms-auto flex">
				{@render control(
					playing ? controls.pause : controls.play,
					playing ? 'pause' : 'play',
					toggle,
				)}
				{@render control(controls.replay, 'replay', restart)}
				{#if can_expand}
					{@render control(
						fullscreen ? controls.shrink : controls.expand,
						fullscreen ? 'shrink' : 'expand',
						expand,
					)}
				{/if}
			</div>
		</div>
		<div
			class={fullscreen
				? 'grid flex-1 place-items-center @container-size'
				: ''}
			bind:clientWidth={available}
			{@attach watch_view}
		>
			{#each demos as demo (demo.name)}
				<Tabs.Content value={demo.name}>
					{#if scene.name === demo.name}
						<div
							class={[
								'relative aspect-(--ratio) overflow-hidden select-none',
								fullscreen
									? 'w-[min(100cqw,calc(100cqh*var(--ratio)))]'
									: 'w-full',
							]}
							bind:clientWidth={width}
							style:--ratio={frame.width / frame.height}
						>
							{#if still && width > 0 && (!live || !ready)}
								<img
									class="size-full"
									src={still}
									alt=""
									width={frame.width}
									height={frame.height}
								/>
							{/if}
							{#if live}
								{#key key}
									<iframe
										bind:this={iframe}
										{src}
										title={scene.caption}
										tabindex="-1"
										aria-hidden="true"
										width={frame.width}
										height={frame.height}
										class={[
											'pointer-events-none absolute inset-0 origin-top-left',
											!ready && 'opacity-0',
										]}
										style:transform="scale({width / frame.width})"
										onload={() => {
											loaded = key;
											playback();
										}}
									></iframe>
								{/key}
							{/if}
						</div>
					{/if}
				</Tabs.Content>
			{/each}
		</div>
	</Tabs.Root>
	<figcaption
		class={[
			'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-5 py-4 text-secondary-foreground max-[44rem]:p-3.5',
			fullscreen && 'max-[44rem]:hidden',
		]}
	>
		<span
			>{scene.caption}
			<a href={doc_path(scene.doc)}>{scene.label} docs</a></span
		>
		<small class="font-mono text-[0.8125rem] text-muted-foreground"
			>{landing_copy.reel_note}</small
		>
	</figcaption>
</figure>

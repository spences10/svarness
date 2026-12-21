<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';
	import { restore_package_manager } from '#lib/package-manager.svelte.ts';
	import { site } from '#lib/site.ts';
	import { swipe } from '#lib/swipe.ts';
	import {
		current_theme,
		default_theme,
		use_theme,
		type SiteTheme,
	} from '#lib/themes.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import CommandPalette from '../command-palette.svelte';
	import Icon from '../icon.svelte';
	import Logo from '../logo.svelte';
	import ThemePicker from '../theme-picker.svelte';
	import Button from '../ui/button/button.svelte';

	const sections = [
		{ path: '/docs', label: chrome_copy.docs, current: 'location' },
		{
			path: '/extensions',
			label: chrome_copy.extensions,
			current: 'page',
		},
		{
			path: '/changelog',
			label: chrome_copy.changelog,
			current: 'page',
		},
		{ path: '/about', label: 'About', current: 'page' },
	] as const;

	let { themes }: { themes: readonly SiteTheme[] } = $props();
	let palette: CommandPalette;
	let modifier = $state('Ctrl');
	let chosen = $state(default_theme);

	onMount(() => {
		restore_package_manager();
		chosen = current_theme();

		if (/Mac|iPad|iPhone/.test(navigator.platform)) modifier = 'Cmd';
	});

	function pick(slug: string) {
		if (chosen === slug) return;
		chosen = slug;
		swipe('theme', () => use_theme(slug));
	}
</script>

<header
	class="sticky top-0 z-20 border-b bg-background/95 backdrop-blur-md [view-transition-name:site-header]"
>
	<div
		class="mx-auto flex h-(--header-height) max-w-page items-center gap-[clamp(1rem,2.5vw,2.25rem)] px-gutter font-mono text-sm leading-[normal] font-medium whitespace-nowrap max-[42rem]:gap-3 max-[42rem]:text-[0.8125rem] max-[31rem]:gap-1 max-[22rem]:px-1.5"
	>
		<a
			href={resolve('/')}
			class="flex no-underline"
			aria-label={chrome_copy.home}
		>
			<Logo />
		</a>
		<nav
			class="ms-auto flex items-center gap-[clamp(1rem,2.5vw,2.25rem)] max-[42rem]:gap-3 max-[22rem]:gap-2 [&_a]:py-2.5 [&_a]:text-secondary-foreground [&_a]:no-underline [&_a:hover]:text-foreground [&_a[aria-current]]:text-foreground"
			aria-label={chrome_copy.nav_label}
		>
			{#each sections as section (section.path)}
				{const active = $derived(
					page.url.pathname === section.path ||
						page.url.pathname.startsWith(`${section.path}/`),
				)}
				<a
					class={[
						'relative',
						section.path === '/about' && 'max-[65rem]:hidden',
						section.path === '/changelog' && 'max-[38rem]:hidden',
					]}
					href={resolve(section.path)}
					aria-current={active ? section.current : undefined}
				>
					{section.label}
					{#if active}
						<span
							aria-hidden="true"
							class="absolute inset-x-0 bottom-0 h-0.5 bg-primary [view-transition-name:nav-cursor]"
						></span>
					{/if}
				</a>
			{/each}
			<a class="max-[47rem]:hidden" href={site.repository}>
				{chrome_copy.github}
				<Icon name="external" size={14} />
			</a>
		</nav>
		<Button
			variant="outline"
			size="sm"
			class="gap-2.5 bg-transparent font-normal max-[54rem]:border-0 max-[54rem]:px-2.5 max-[22rem]:px-1.25"
			aria-label="Open command palette"
			title="Search docs and commands"
			aria-haspopup="dialog"
			aria-keyshortcuts="Control+k Meta+k"
			onclick={() => palette.show()}
		>
			<Icon name="search" />
			<span class="max-[54rem]:hidden">Search or run</span>
			<kbd
				class="ms-4 rounded-md bg-card px-1.5 py-0.5 text-xs max-[54rem]:hidden"
			>
				{modifier} K
			</kbd>
		</Button>
		<ThemePicker {themes} {chosen} {pick} />
	</div>
</header>
<CommandPalette bind:this={palette} {themes} {chosen} {pick} />

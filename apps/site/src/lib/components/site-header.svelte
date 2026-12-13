<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';
	import { restore_package_manager } from '#lib/package-manager.svelte.ts';
	import { site } from '#lib/site.ts';
	import {
		current_theme,
		default_theme,
		use_theme,
		type SiteTheme,
	} from '#lib/themes.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import CommandPalette from './command-palette.svelte';
	import Icon from './icon.svelte';
	import Logo from './logo.svelte';
	import ThemePicker from './theme-picker.svelte';
	import Button from './ui/button/button.svelte';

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
		chosen = slug;
		use_theme(slug);
	}
</script>

<header
	class="sticky top-0 z-20 border-b bg-background/95 backdrop-blur-md"
>
	<div
		class="mx-auto flex h-(--header-height) max-w-page items-center gap-[clamp(1rem,2.5vw,2.25rem)] px-gutter font-mono text-sm leading-[normal] font-medium whitespace-nowrap max-[42rem]:gap-3 max-[42rem]:text-[0.8125rem] max-[31rem]:gap-1 max-[22rem]:px-1.5"
	>
		<a
			href={resolve('/')}
			class="flex no-underline"
			aria-label={chrome_copy.home}><Logo /></a
		>
		<nav
			class="ms-auto flex items-center gap-[clamp(1rem,2.5vw,2.25rem)] max-[42rem]:gap-3 max-[22rem]:gap-2 [&_a]:py-2.5 [&_a]:text-secondary-foreground [&_a]:no-underline [&_a:hover]:text-foreground [&_a[aria-current]]:text-foreground [&_a[aria-current]]:inset-shadow-[0_-2px_var(--accent)]"
			aria-label={chrome_copy.nav_label}
		>
			<a
				href={resolve('/docs')}
				aria-current={page.url.pathname.startsWith('/docs')
					? 'location'
					: undefined}>{chrome_copy.docs}</a
			>
			<a
				href={resolve('/changelog')}
				aria-current={page.url.pathname === '/changelog'
					? 'page'
					: undefined}>{chrome_copy.changelog}</a
			>
			<a
				class="max-[60rem]:hidden"
				href={resolve('/about')}
				aria-current={page.url.pathname === '/about'
					? 'page'
					: undefined}>About</a
			>
			<a class="max-[42rem]:hidden" href={site.repository}
				>{chrome_copy.github} <Icon name="external" size={14} /></a
			>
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
				>{modifier} K</kbd
			>
		</Button>
		<ThemePicker {themes} {chosen} {pick} />
	</div>
</header>
<CommandPalette bind:this={palette} {themes} {chosen} {pick} />

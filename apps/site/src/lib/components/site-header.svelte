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

<header>
	<div class="bar">
		<a href={resolve('/')} class="home" aria-label={chrome_copy.home}
			><Logo /></a
		>
		<nav aria-label={chrome_copy.nav_label}>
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
			<a class="github" href={site.repository}
				>{chrome_copy.github} <Icon name="external" size={14} /></a
			>
		</nav>
		<button
			type="button"
			aria-label="Open command palette"
			title="Search docs and commands"
			aria-haspopup="dialog"
			aria-keyshortcuts="Control+k Meta+k"
			onclick={() => palette.show()}
		>
			<Icon name="search" />
			<span>Search or run</span><kbd>{modifier} K</kbd>
		</button>
		<ThemePicker {themes} {chosen} {pick} />
	</div>
</header>
<CommandPalette bind:this={palette} {themes} {chosen} {pick} />

<style>
	header {
		position: sticky;
		top: 0;
		z-index: 20;
		background: color-mix(in srgb, var(--bg) 94%, transparent);
		backdrop-filter: blur(10px);
		border-bottom: 1px solid var(--hairline);
	}
	.bar,
	nav,
	button,
	.home {
		display: flex;
		align-items: center;
	}
	.bar {
		gap: clamp(1rem, 2.5vw, 2.25rem);
		max-width: var(--page-width);
		height: var(--header-height);
		margin-inline: auto;
		padding-inline: var(--gutter);
		font: 500 0.875rem var(--font-mono);
		white-space: nowrap;
	}
	a {
		text-decoration: none;
		color: var(--secondary);
	}
	a:hover,
	a[aria-current] {
		color: var(--text);
	}
	nav {
		gap: clamp(1rem, 2.5vw, 2.25rem);
		margin-inline-start: auto;
	}
	nav a {
		padding-block: 0.6rem;
	}
	nav a[aria-current] {
		box-shadow: inset 0 -2px var(--accent);
	}
	button {
		gap: 0.625rem;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--hairline);
		border-radius: var(--radius);
		font: 0.8125rem var(--font-mono);
		color: var(--secondary);
		background: transparent;
		cursor: pointer;
	}
	button:hover {
		border-color: var(--link);
		color: var(--link);
	}
	kbd {
		color: var(--secondary);
		font-size: 0.75rem;
		padding: 0.125rem 0.375rem;
		border-radius: 0.375rem;
		background: var(--surface);
		margin-left: 1rem;
	}
	@media (max-width: 54rem) {
		button span,
		kbd {
			display: none;
		}
		button {
			padding: 0.625rem;
			border: 0;
		}
	}
	@media (max-width: 42rem) {
		.github {
			display: none;
		}
		.bar,
		nav {
			gap: 0.75rem;
			font-size: 0.8125rem;
		}
	}
	@media (max-width: 31rem) {
		.home :global(.name) {
			display: none;
		}
		.bar {
			gap: 0.25rem;
		}
	}
	@media (max-width: 22rem) {
		.bar {
			padding-inline: 0.375rem;
		}
		button {
			padding-inline: 0.3125rem;
		}
		nav {
			gap: 0.5rem;
		}
	}
</style>

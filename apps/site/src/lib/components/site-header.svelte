<!-- The bar on top of every page: home, docs, the project, the theme. -->
<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';
	import { site } from '#lib/site.ts';
	import type { SiteTheme } from '#lib/themes.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Logo from './logo.svelte';
	import ThemePicker from './theme-picker.svelte';

	let { themes }: { themes: readonly SiteTheme[] } = $props();

	const in_docs = $derived(page.url.pathname.startsWith('/docs'));
</script>

<header class="header">
	<div class="bar">
		<a href={resolve('/')} class="home" aria-label={chrome_copy.home}>
			<Logo />
		</a>
		<nav aria-label={chrome_copy.nav_label}>
			<a
				href={resolve('/docs')}
				aria-current={in_docs ? 'page' : undefined}
			>
				{chrome_copy.docs}
			</a>
			<a href={site.repository}>{chrome_copy.github}</a>
			<a href={site.npm}>{chrome_copy.npm}</a>
		</nav>
		<ThemePicker {themes} />
	</div>
</header>

<style>
	.header {
		position: sticky;
		top: 0;
		z-index: 20;
		background: color-mix(in srgb, var(--bg) 92%, transparent);
		backdrop-filter: blur(8px);
		border-bottom: 1px solid
			color-mix(in srgb, var(--border) 40%, transparent);
	}

	/* On the page's column, so the logo sits over the content's edge. */
	.bar {
		display: flex;
		align-items: center;
		gap: 1.5rem;
		max-width: var(--page-width);
		height: var(--header-height);
		margin-inline: auto;
		padding-inline: var(--gutter);
	}

	.home {
		text-decoration: none;
	}

	nav {
		display: flex;
		gap: 1.25rem;
		margin-inline-start: auto;
		font-family: var(--font-mono);
		font-size: 0.8125rem;
	}

	nav a {
		color: var(--muted);
		text-decoration: none;
	}

	nav a:hover,
	nav a[aria-current='page'] {
		color: var(--text);
	}

	nav a[aria-current='page'] {
		text-decoration: underline;
		text-decoration-color: var(--accent);
		text-decoration-thickness: 2px;
	}

	@media (max-width: 30rem) {
		.bar {
			gap: 0.875rem;
		}

		nav {
			gap: 0.875rem;
		}

		.header :global(.name) {
			display: none;
		}
	}
</style>

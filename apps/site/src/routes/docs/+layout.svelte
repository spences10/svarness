<script lang="ts">
	import DocSidebar from '#lib/components/docs/sidebar.svelte';
	import { docs_copy } from '#lib/messaging.ts';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// On a phone the menu is folded away; it folds again when a doc opens.
	let menu_open = $state(false);

	afterNavigate(() => {
		menu_open = false;
	});
</script>

<div class="docs">
	<button
		type="button"
		class="menu-toggle"
		aria-expanded={menu_open}
		aria-controls="docs-menu"
		onclick={() => (menu_open = !menu_open)}
	>
		<span aria-hidden="true">{menu_open ? '▾' : '▸'}</span>
		{docs_copy.open_menu}
	</button>
	<aside id="docs-menu" class:open={menu_open}>
		<DocSidebar groups={data.groups} current={page.url.pathname} />
	</aside>
	<div class="page">
		{@render children()}
	</div>
</div>

<style>
	.docs {
		display: grid;
		grid-template-columns: 15rem minmax(0, 1fr);
		gap: 3rem;
		max-width: var(--page-width);
		margin-inline: auto;
		padding: 2rem var(--gutter) 4rem;
	}

	aside {
		position: sticky;
		top: calc(var(--header-height) + 1.5rem);
		align-self: start;
		max-height: calc(100dvh - var(--header-height) - 3rem);
		overflow-y: auto;
		scrollbar-width: thin;
		padding-inline-end: 0.5rem;
	}

	.menu-toggle {
		display: none;
	}

	.page {
		min-width: 0;
	}

	@media (max-width: 52rem) {
		.docs {
			grid-template-columns: minmax(0, 1fr);
			gap: 1rem;
			padding-top: 1rem;
		}

		.menu-toggle {
			display: inline-flex;
			gap: 0.5rem;
			justify-self: start;
			padding: 0.5rem 0.75rem;
			font: inherit;
			font-family: var(--font-mono);
			font-size: 0.8125rem;
			color: var(--text);
			background: var(--surface);
			border: 1px solid
				color-mix(in srgb, var(--border) 60%, transparent);
			border-radius: 4px;
			cursor: pointer;
		}

		aside {
			position: static;
			display: none;
			max-height: none;
			padding: 1rem;
			background: var(--surface);
			border-radius: var(--radius);
		}

		aside.open {
			display: block;
		}
	}
</style>

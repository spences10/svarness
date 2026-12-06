<!--
	A window the landing page's mocks are drawn in: the terminal app, or
	the browser twin. Drawn with HTML and the theme's colours; not a
	screenshot.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		kind: 'terminal' | 'browser';
		/** The status bar's text, or the browser's address. */
		title: string;
		/** Right of the title: the model in the terminal's status bar. */
		aside?: string;
		/** No padding: the content fills the window, as a live reel does. */
		bare?: boolean;
		/** Controls at the right of the bar, such as a reel's play button. */
		controls?: Snippet;
		children: Snippet;
	};

	let {
		kind,
		title,
		aside,
		bare = false,
		controls,
		children,
	}: Props = $props();
</script>

<div class="pane {kind}">
	<div class="bar">
		{#if kind === 'browser'}
			<span class="dots"><i></i><i></i><i></i></span>
			<span class="address">{title}</span>
		{:else}
			<span class="status">{title}</span>
			{#if aside}<span class="aside">{aside}</span>{/if}
		{/if}
		{@render controls?.()}
	</div>
	<div class="screen" class:bare>
		{@render children()}
	</div>
</div>

<style>
	.pane {
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg);
		font-family: var(--font-mono);
		font-size: 0.75rem;
		line-height: 1.7;
		color: var(--text);
		box-shadow: 0 1.5rem 3rem -1.5rem
			color-mix(in srgb, var(--accent) 30%, transparent);
	}

	.bar {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		padding: 0.5rem 0.875rem;
		border-bottom: 1px solid var(--border);
		background: var(--surface);
		white-space: nowrap;
		overflow: hidden;
	}

	.status {
		color: var(--accent);
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.aside {
		margin-inline-start: auto;
		color: var(--muted);
	}

	.dots {
		display: flex;
		gap: 0.3rem;
	}

	.dots i {
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		corner-shape: round;
		background: color-mix(in srgb, var(--muted) 45%, transparent);
	}

	.address {
		flex: 1;
		padding: 0.125rem 0.625rem;
		border-radius: 999px;
		corner-shape: round;
		background: var(--bg);
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.screen {
		display: grid;
		gap: 0.75rem;
		padding: 1rem 1.125rem 1.125rem;
	}

	.screen.bare {
		display: block;
		padding: 0;
	}
</style>

<!-- The app's themes as swatches; picking one re-colours the site. -->
<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';
	import {
		current_theme,
		default_theme,
		use_theme,
		type SiteTheme,
	} from '#lib/themes.ts';
	import { onMount } from 'svelte';

	let { themes }: { themes: readonly SiteTheme[] } = $props();

	// The page is built in the default theme; app.html may have
	// applied another before it loaded.
	let chosen = $state(default_theme);

	onMount(() => {
		chosen = current_theme();
	});

	function pick(slug: string) {
		chosen = slug;
		use_theme(slug);
	}
</script>

<fieldset class="picker" title={chrome_copy.theme.hint}>
	<legend class="visually-hidden">{chrome_copy.theme.label}</legend>
	{#each themes as theme (theme.slug)}
		<label
			class="swatch"
			style:--swatch-bg={theme.background}
			style:--swatch-accent={theme.accent}
		>
			<input
				type="radio"
				name="theme"
				value={theme.slug}
				checked={chosen === theme.slug}
				onchange={() => pick(theme.slug)}
			/>
			<span class="visually-hidden">{theme.name}</span>
		</label>
	{/each}
</fieldset>

<style>
	.picker {
		display: flex;
		gap: 0.375rem;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.swatch {
		position: relative;
		display: block;
		width: 1.125rem;
		height: 1.125rem;
		border-radius: 3px;
		border: 1px solid var(--border);
		background: linear-gradient(
			135deg,
			var(--swatch-bg) 50%,
			var(--swatch-accent) 50%
		);
		cursor: pointer;
	}

	.swatch:has(input:checked) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.swatch:has(input:focus-visible) {
		outline: 2px solid var(--text);
		outline-offset: 2px;
	}

	input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
</style>

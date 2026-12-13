<script lang="ts">
	import { docs_copy } from '#lib/messaging.ts';
	import { resolve } from '$app/paths';

	type Props = {
		query?: string;
		onquery?: (query: string) => void;
	};

	let { query, onquery }: Props = $props();
	const copy = docs_copy.search;
</script>

<form
	role="search"
	action={resolve('/docs/search')}
	data-sveltekit-replacestate={onquery ? '' : undefined}
	data-sveltekit-reset={onquery ? 'false' : undefined}
>
	<input
		id={onquery ? 'search' : 'docs-query'}
		type="search"
		name="q"
		value={query}
		placeholder={copy.placeholder}
		aria-label={copy.title}
		oninput={(event) => onquery?.(event.currentTarget.value)}
	/>
	<button type="submit">{copy.submit}</button>
</form>

<style>
	form {
		display: flex;
		padding: 0.375rem;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}

	form:focus-within {
		border-color: var(--accent);
		box-shadow: 0 0 0 2px
			color-mix(in srgb, var(--accent) 24%, transparent);
	}

	input {
		flex: 1;
		min-width: 0;
		padding: 0.5rem;
		border: 0;
		background: transparent;
		color: var(--text);
		font: 1rem var(--font-mono);
		outline: none;
	}

	input::placeholder {
		color: var(--secondary);
	}

	button {
		padding: 0.75rem 1rem;
		border: 0;
		border-radius: calc(var(--radius) - 0.25rem);
		background: var(--accent);
		color: var(--bg);
		font: 600 0.875rem var(--font-mono);
		cursor: pointer;
	}

	button:hover {
		background: var(--heading);
	}
</style>

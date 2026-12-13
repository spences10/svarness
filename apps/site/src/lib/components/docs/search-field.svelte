<script lang="ts">
	import Button from '#lib/components/ui/button/button.svelte';
	import Input from '#lib/components/ui/input/input.svelte';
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
	class="flex rounded-lg border border-input bg-card p-1.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/24"
	role="search"
	action={resolve('/docs/search')}
	data-sveltekit-replacestate={onquery ? '' : undefined}
	data-sveltekit-reset={onquery ? 'false' : undefined}
>
	<Input
		class="h-auto flex-1 border-0 p-2 font-mono placeholder:text-secondary-foreground focus-visible:ring-0"
		id={onquery ? 'search' : 'docs-query'}
		type="search"
		name="q"
		value={query}
		placeholder={copy.placeholder}
		aria-label={copy.title}
		oninput={(event) => onquery?.(event.currentTarget.value)}
	/>
	<Button
		type="submit"
		class="h-[42px] rounded-[calc(var(--radius)-0.25rem)] px-4 font-semibold hover:bg-heading"
	>
		{copy.submit}
	</Button>
</form>

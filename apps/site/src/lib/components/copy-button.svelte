<!-- Copies a value and says so for two seconds. -->
<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';
	import { onDestroy } from 'svelte';
	import Icon from './icon.svelte';
	import Button from './ui/button/button.svelte';

	let {
		value,
		label,
		class: class_name = '',
	}: { value: string; label?: string; class?: string } = $props();

	let said = $state<'' | 'done' | 'failed'>('');
	let timer: ReturnType<typeof setTimeout> | undefined;

	const caption = $derived(
		said ? chrome_copy.copy[said] : chrome_copy.copy.label,
	);

	onDestroy(() => clearTimeout(timer));

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			said = 'done';
		} catch {
			said = 'failed';
		}

		clearTimeout(timer);
		timer = setTimeout(() => (said = ''), 2000);
	}
</script>

<Button
	variant="ghost"
	size="sm"
	class="text-muted-foreground {class_name}"
	title={caption}
	onclick={copy}
	aria-label={label ?? `${chrome_copy.copy.label} ${value}`}
>
	<Icon name={said === 'done' ? 'check' : 'copy'} size={17} />
	<span
		class={said === 'failed' ? '' : 'max-[36rem]:sr-only'}
		aria-live="polite">{caption}</span
	>
</Button>

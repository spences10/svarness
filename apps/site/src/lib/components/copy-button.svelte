<!-- Copies a value and says so for two seconds. -->
<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';
	import { onDestroy } from 'svelte';
	import Icon from './icon.svelte';

	type Props = {
		value: string;
		/** What is copied, for a screen reader: `Copy npx svarness`. */
		label?: string;
		class?: string;
	};

	let { value, label, class: class_name = '' }: Props = $props();

	let said = $state<'' | 'done' | 'failed'>('');
	let timer: ReturnType<typeof setTimeout> | undefined;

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

<button
	type="button"
	class="copy {class_name}"
	data-status={said}
	title={said ? chrome_copy.copy[said] : chrome_copy.copy.label}
	onclick={copy}
	aria-label={label ?? `${chrome_copy.copy.label} ${value}`}
>
	<Icon name={said === 'done' ? 'check' : 'copy'} size={17} />
	<span aria-live="polite"
		>{said ? chrome_copy.copy[said] : chrome_copy.copy.label}</span
	>
</button>

<style>
	.copy {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		min-height: 2.5rem;
		font: inherit;
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--muted);
		background: transparent;
		border: 0;
		/* Nested in a box: its radius less the box's padding. */
		border-radius: calc(var(--radius) - 0.375rem);
		padding: 0.5rem 0.75rem;
		cursor: pointer;
	}

	@media (max-width: 36rem) {
		.copy:not([data-status='failed']) span {
			position: absolute;
			clip-path: inset(50%);
			width: 1px;
			height: 1px;
			overflow: hidden;
		}
	}

	.copy:hover {
		color: var(--text);
		background: color-mix(in srgb, var(--text) 8%, transparent);
	}
</style>

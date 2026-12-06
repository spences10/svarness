<!-- Copies a value and says so for two seconds. -->
<script lang="ts">
	import { chrome_copy } from '#lib/messaging.ts';

	type Props = {
		value: string;
		/** What is copied, for a screen reader: `Copy bunx svarness`. */
		label?: string;
		class?: string;
	};

	let { value, label, class: class_name = '' }: Props = $props();

	let said = $state<'' | 'done' | 'failed'>('');
	let timer: ReturnType<typeof setTimeout> | undefined;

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
	onclick={copy}
	aria-label={label ?? `${chrome_copy.copy.label} ${value}`}
>
	<span aria-live="polite">
		{said ? chrome_copy.copy[said] : chrome_copy.copy.label}
	</span>
</button>

<style>
	.copy {
		font: inherit;
		font-family: var(--font-mono);
		font-size: 0.8125rem;
		color: var(--muted);
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 4px;
		padding: 0.25rem 0.625rem;
		cursor: pointer;
	}

	.copy:hover {
		color: var(--text);
		border-color: var(--accent);
	}
</style>

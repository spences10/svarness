<!-- A shell command to run, with a button that copies it. -->
<script lang="ts">
	import CopyButton from '../copy-button.svelte';

	type Props = {
		command: string;
		size?: 'large' | 'small';
	};

	let { command, size = 'large' }: Props = $props();
</script>

<div class="line {size}">
	<span class="prompt" aria-hidden="true">$</span>
	<code>{command}</code>
	<CopyButton value={command} />
</div>

<style>
	.line {
		display: inline-flex;
		align-items: center;
		gap: 0.75rem;
		max-width: 100%;
		padding: 0.5rem 0.5rem 0.5rem 1rem;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
		font-family: var(--font-mono);
	}

	.large {
		font-size: 1.125rem;
	}

	.small {
		padding-block: 0.25rem;
		font-size: 0.875rem;
	}

	.prompt {
		color: var(--accent);
	}

	code {
		flex: 1;
		font-size: 1em;
		color: var(--text);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
</style>

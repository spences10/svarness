<!-- A shell command to run, with a button that copies it. -->
<script lang="ts">
	import { launch_command } from '#lib/messaging.ts';
	import { package_manager } from '#lib/package-manager.svelte.ts';
	import CopyButton from '../copy-button.svelte';

	type Props = {
		/** What follows `svarness`, such as `--demo`. */
		args?: string;
		size?: 'large' | 'small';
	};

	let { args = '', size = 'large' }: Props = $props();

	/** How a shell colours a word: the program, a flag, or plain. */
	function kind_of(text: string, index: number) {
		if (index === 0) return 'program';

		if (text.startsWith('-')) return 'flag';

		return 'word';
	}

	const command = $derived(
		launch_command(package_manager.current, args),
	);

	const words = $derived(
		command
			.split(' ')
			.map((text, index) => ({ text, kind: kind_of(text, index) })),
	);
</script>

<div class="line {size}">
	<span class="prompt" aria-hidden="true">$</span>
	<code
		>{#each words as word, index (index)}{#if index > 0}{' '}{/if}<span
				class={word.kind}>{word.text}</span
			>{/each}</code
	>
	<CopyButton value={command} />
</div>

<style>
	/* As the README hero draws it: one quiet box, the copy inside it. */
	.line {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		width: 100%;
		min-height: 3rem;
		padding: 0.375rem 0.375rem 0.375rem 1.125rem;
		border: 1px solid
			color-mix(in srgb, var(--border) 55%, transparent);
		border-radius: var(--radius);
		background: var(--surface);
		font-family: var(--font-mono);
	}

	.large {
		font-size: 1.125rem;
	}

	.small {
		font-size: 0.9375rem;
	}

	.prompt {
		color: var(--link);
	}

	.program {
		color: var(--syntax-function);
	}

	.flag {
		color: var(--syntax-keyword);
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

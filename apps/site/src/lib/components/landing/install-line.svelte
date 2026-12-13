<!-- A shell command to run, with a button that copies it. -->
<script lang="ts">
	import { launch_command } from '#lib/messaging.ts';
	import { package_manager } from '#lib/package-manager.svelte.ts';
	import CopyButton from '../copy-button.svelte';

	type Props = {
		/** What follows `svarness`, such as `--demo`. */
		args?: string;
	};

	let { args = '' }: Props = $props();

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

<div class="line">
	<span class="prompt" aria-hidden="true">$</span>
	<code
		>{#each words as word, index (index)}<span class={word.kind}
				>{index ? ` ${word.text}` : word.text}</span
			>{/each}</code
	>
	<CopyButton value={command} />
</div>

<style>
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
		background: var(--bg);
		font-family: var(--font-mono);
		font-size: clamp(0.9375rem, 1.35vw, 1.0625rem);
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
		overflow-wrap: anywhere;
	}

	@media (max-width: 24rem) {
		.line {
			padding-left: 0.625rem;
			gap: 0.375rem;
		}
		.prompt {
			display: none;
		}
	}
</style>

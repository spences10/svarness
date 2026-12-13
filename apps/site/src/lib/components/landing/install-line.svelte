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
	function word_colour(text: string, index: number) {
		if (index === 0) return 'text-(--syntax-function)';

		if (text.startsWith('-')) return 'text-(--syntax-keyword)';

		return 'text-foreground';
	}

	const command = $derived(
		launch_command(package_manager.current, args),
	);
</script>

<div
	class="flex min-h-12 w-full items-center gap-3 rounded-lg border border-input/55 bg-background p-1.5 pl-4.5 font-mono text-[clamp(0.9375rem,1.35vw,1.0625rem)] max-[24rem]:gap-1.5 max-[24rem]:pl-2.5"
>
	<span class="text-link max-[24rem]:hidden" aria-hidden="true"
		>$</span
	>
	<code class="flex-1 text-[1em] wrap-anywhere"
		>{#each command.split(' ') as word, index (index)}<span
				class={word_colour(word, index)}
				>{index ? ` ${word}` : word}</span
			>{/each}</code
	>
	<CopyButton value={command} />
</div>

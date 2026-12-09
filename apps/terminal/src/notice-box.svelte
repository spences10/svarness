<script lang="ts">
	import { set_primitives, set_view_theme } from '@svarness/ui';
	import Callout from '@svarness/ui/view-callout.svelte';
	import type { Theme } from '@svarness/view';
	import { notice_parts, type StartupNotice } from './notice';
	import { terminal_primitives } from './primitives';

	let {
		notice,
		startup_notice,
		theme,
	}: {
		notice?: string;
		startup_notice?: StartupNotice;
		theme: Theme;
	} = $props();

	set_primitives(terminal_primitives());

	set_view_theme(() => theme);

	const restored = $derived(
		notice === undefined ? startup_notice?.restored : undefined,
	);

	const text = $derived(notice ?? startup_notice?.text ?? '');
	const lines = $derived(text ? notice_parts(text) : []);
</script>

{#if text || restored !== undefined}
	<box marginTop={1} flexShrink={0}>
		{#if restored !== undefined}
			<Callout
				kind={restored ? 'info' : 'warning'}
				title={restored
					? 'Conversation restored.'
					: 'New conversation started. No saved conversation was found.'}
				text="Reload rereads settings, extensions and guardrails."
			/>
		{/if}
		<!-- URLs render as terminal hyperlinks (OSC 8). -->
		{#each lines as parts, l (l)}<text
				fg={theme.text}
				whiteSpace="pre"
				>{#each parts as part, i (i)}{#if part.url}<a
							href={part.text}
							fg={theme.accent}>{part.text}</a
						>{:else}{part.text}{/if}{/each}</text
			>{/each}
	</box>
{/if}

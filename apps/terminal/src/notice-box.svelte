<script lang="ts">
	import { set_primitives, set_view_theme } from '@svarness/ui';
	import Callout from '@svarness/ui/view-callout.svelte';
	import type { Theme } from '@svarness/view';
	import {
		notice_box_id,
		notice_parts,
		type NoticeContent,
		type StartupNotice,
	} from './notice.ts';
	import { terminal_primitives } from './primitives/index.ts';

	let {
		notice,
		startup_notice,
		peer,
		error,
		theme,
	}: {
		peer?: string;
		error?: string;
		notice?: NoticeContent;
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
	<box id={notice_box_id} marginTop={1} flexShrink={0}>
		{#if restored !== undefined}
			<Callout
				kind={restored ? 'info' : 'warning'}
				title={restored
					? 'Conversation restored.'
					: 'New conversation started. No saved conversation was found.'}
				text="Reload rereads settings, extensions and guardrails."
			/>
		{/if}
		{#each lines as parts, l (l)}<text
				fg={theme.text}
				whiteSpace="pre"
				>{#each parts as part, i (i)}{#if part.href}<a
							href={part.href}
							fg={theme.accent}
							underline>{part.text}</a
						>{:else if part.role === 'heading'}<b fg={theme.accent}
							>{part.text}</b
						>{:else if part.role === 'failure'}<span fg={theme.danger}
							>{part.text}</span
						>{:else}{part.text}{/if}{/each}</text
			>{/each}
	</box>
{/if}
{#if peer}<text marginTop={1} fg={theme.text} content={peer}
	></text>{/if}
{#if error}<text
		marginTop={1}
		fg={theme.danger}
		content={'Request failed · ' + error}
	></text>{/if}

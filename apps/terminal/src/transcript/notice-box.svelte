<script lang="ts">
	import { set_primitives, set_view_theme } from '@svarness/ui';
	import NoticeLines from '@svarness/ui/notice-box.svelte';
	import PeerNotice from '@svarness/ui/peer-notice.svelte';
	import Callout from '@svarness/ui/view-callout.svelte';
	import {
		notice_box_id,
		type NoticeContent,
		type StartupNotice,
		type Theme,
	} from '@svarness/presentation';
	import { terminal_primitives } from '../primitives/index.ts';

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
</script>

{#if text || restored !== undefined}
	<box id={notice_box_id} marginTop={1} flexShrink={0}>
		{#if restored !== undefined}
			<Callout
				kind={restored ? 'info' : 'warning'}
				title={restored
					? 'Conversation restored.'
					: 'New conversation started. No saved conversation was found.'}
				text="Reload rereads settings and extensions."
			/>
		{/if}
		{#if text}<NoticeLines notice={text} {theme} />{/if}
	</box>
{/if}
{#if peer}<PeerNotice {peer} {theme} />{/if}
{#if error}<text
		marginTop={1}
		fg={theme.danger}
		content={'Request failed · ' + error}
	></text>{/if}

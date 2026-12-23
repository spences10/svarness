<script lang="ts">
	import type { ExtensionNotice } from '@svarness/app/services';
	import {
		notice_box_id,
		type NoticeContent,
		type StartupNotice,
		type Theme,
	} from '@svarness/presentation';
	import { get_primitives, set_block_theme } from '@svarness/ui';
	import { Callout } from '@svarness/ui/blocks';
	import Notice from '@svarness/ui/extension-notice.svelte';
	import NoticeLines from '@svarness/ui/notice-box.svelte';
	import { terminal_primitives } from '../primitives/index.ts';

	let {
		notice,
		startup_notice,
		notices,
		error,
		theme,
	}: {
		notices?: readonly ExtensionNotice[];
		error?: string;
		notice?: NoticeContent;
		startup_notice?: StartupNotice;
		theme: Theme;
	} = $props();

	const { Box, Text } = get_primitives(terminal_primitives);

	set_block_theme(() => theme);

	const restored = $derived(
		notice === undefined ? startup_notice?.restored : undefined,
	);

	const text = $derived(notice ?? startup_notice?.text ?? '');
</script>

{#if text || restored !== undefined}
	<Box id={notice_box_id} marginTop={1} flexShrink={0}>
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
	</Box>
{/if}
{#each notices ?? [] as item (item.id)}
	<Notice text={item.text} {theme} />
{/each}
{#if error}
	<Box marginTop={1} flexShrink={0}>
		<Text fg={theme.danger} content={'Request failed: ' + error} />
	</Box>
{/if}

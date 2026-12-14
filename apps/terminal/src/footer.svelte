<script lang="ts">
	import type { AgentNav } from '@svarness/app/agent/nav.svelte';
	import { QuitKey } from '@svarness/app/quit-key.svelte';
	import { clip_label } from '@svarness/app/status';
	import { string_width } from '@svarness/app/string-width';
	import type { ChatMessage } from '@svarness/domain';
	import { context_meter } from '@svarness/rules';
	import {
		agents_status_text,
		meter_text,
		type Theme,
	} from '@svarness/presentation';
	import { getRenderer, onKeyPress } from 'opentui-svelte';
	import { onDestroy } from 'svelte';
	import { use_dimensions } from './dimensions.ts';
	import Box from './primitives/box.svelte';
	import Text from './primitives/text.svelte';

	let {
		theme,
		hint,
		messages,
		agents,
		clipboard_notice,
	}: {
		theme: Theme;
		hint: string;
		messages: readonly ChatMessage[];
		agents?: AgentNav;
		clipboard_notice?: string;
	} = $props();

	const renderer = getRenderer();
	const quit = new QuitKey();

	onDestroy(() => quit.dispose());

	// Ctrl+C quits on the second press; with Shift it copies a selection.
	// The composer answers the first press too: it empties the draft.
	onKeyPress((key) => {
		if (!key.ctrl || key.shift || key.meta || key.name !== 'c')
			return;
		key.preventDefault();

		if (quit.press()) renderer.destroy();
	});

	// What takes the key line's place for a moment.
	const notice = $derived(quit.hint || clipboard_notice);

	const dimensions = use_dimensions();
	const meter = $derived(context_meter(messages));
	const shown = $derived(meter ? meter_text(meter) : '');

	const room = $derived(
		dimensions.width - string_width(shown) - (shown ? 5 : 4),
	);

	const status = $derived(
		agents && !agents.viewed && !agents.picking && !notice
			? agents_status_text(agents.rows)
			: '',
	);

	const rest = $derived(notice || (agents?.keys(hint) ?? hint));

	const keys = $derived(
		clip_label(
			(status && rest ? ' · ' : '') + rest,
			room - string_width(status),
		),
	);
</script>

<Box flexDirection="row" height={1} flexShrink={0}>
	<Box flexDirection="row" flexGrow={1}>
		{#if status}
			<Text
				fg={theme.accent}
				content={clip_label(status, room)}
				onclick={() => agents?.show_picker()}
			/>
		{/if}
		<Text fg={theme.muted} content={keys} />
	</Box>
	{#if shown}
		<Text
			fg={meter?.warn ? theme.warning : theme.muted}
			content={shown}
		/>
	{/if}
</Box>

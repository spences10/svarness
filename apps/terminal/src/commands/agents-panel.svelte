<script lang="ts">
	import {
		agent_line,
		panel_rows,
		window_start,
	} from '@svarness/app/agent/line';
	import type { AgentNav } from '@svarness/app/agent/nav.svelte';
	import type { Feedback } from '@svarness/app/feedback.svelte';
	import {
		agent_parent_text,
		agents_title_text,
		no_agents_text,
		type Theme,
	} from '@svarness/presentation';
	import { get_primitives } from '@svarness/ui';
	import { use_dimensions } from '../dimensions.ts';
	import PickerFrame from '@svarness/ui/picker-frame.svelte';
	import Text from '../primitives/text.svelte';

	let {
		agents,
		theme,
		feedback,
	}: { agents: AgentNav; theme: Theme; feedback: Feedback } =
		$props();

	const dimensions = use_dimensions();
	const rows = $derived(agents.rows);
	const selected = $derived(agents.selected);
	const start = $derived(window_start(rows.length, selected));
	const visible = $derived(rows.slice(start, start + panel_rows));

	const width = $derived(Math.min(72, dimensions.width - 2));
	const room = $derived(width - 6);

	const { on_key } = get_primitives();

	on_key((key) => agents.key({ ...key, meta: key.alt }, ''));
</script>

<PickerFrame
	{theme}
	{width}
	title={visible.length < rows.length
		? `${agents_title_text} · ${start + 1}–${start + visible.length}/${rows.length}`
		: agents_title_text}
>
	{#if agents.has_parent}
		<Text
			pre
			fg={agents.parent_selected ? theme.accent : theme.text}
			onclick={() => feedback.attempt(() => agents.parent())}
			content={`${agents.parent_selected ? '›' : ' '} ${agent_parent_text}`}
		/>
	{/if}
	{#each visible as row, i (row.saved_id ?? row.name)}
		{@const chosen = start + i === selected}
		<Text
			pre
			fg={chosen ? theme.accent : theme.text}
			onclick={() =>
				feedback.attempt(() => agents.open(row.saved_id ?? row.name))}
			wrap={chosen}
			content={agent_line(row, chosen ? 2 * room : room, chosen)}
		/>
	{/each}
	{#if !agents.has_parent && !rows.length}
		<Text wrap fg={theme.muted} content={no_agents_text} />
	{/if}
	<Text wrap fg={theme.muted} content={agents.hint} />
</PickerFrame>

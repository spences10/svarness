<script lang="ts">
	import { error_text, view_data } from '@svarness/core';
	import type { ViewRecord } from '@svarness/domain';
	import {
		view_not_available_text,
		type CodeColors,
	} from '@svarness/presentation';
	import {
		get_primitives,
		reply_parts,
		set_block_theme,
	} from '@svarness/ui';
	import { view_name_problem } from '@svarness/views';
	import { load_view } from '../../views.ts';

	let props: { theme: CodeColors } & (
		| { index: number }
		| { record: ViewRecord }
	) = $props();

	const { Box, Text } = get_primitives();
	const parts = reply_parts();
	const theme = $derived(props.theme);

	set_block_theme(() => theme);

	function extension_record(record: ViewRecord): ViewRecord {
		const problem = record.error ?? view_name_problem(record.name);

		if (problem) return { ...record, error: problem };

		try {
			const snapshot = view_data(JSON.stringify(record.data));

			return 'error' in snapshot
				? { ...record, error: snapshot.error }
				: { ...record, data: snapshot.kept };
		} catch {
			return { ...record, error: 'View data must be JSON.' };
		}
	}

	const view = $derived(
		'record' in props
			? extension_record(props.record)
			: parts?.view(props.index),
	);

	const data = $derived(
		view &&
			('record' in props ? view.data : $state.snapshot(view.data)),
	);

	const template = $derived(
		view && !view.error ? view.template : undefined,
	);

	const loading = $derived(
		template !== undefined ? load_view(template) : undefined,
	);

	const one_line = (error: unknown) =>
		error_text(error).split('\n')[0].slice(0, 200);
</script>

{#snippet warning(message: string)}
	<Text
		wrap
		fg={theme.warning}
		content={`⚠ view "${view?.name ?? ''}": ${message}`}
	/>
{/snippet}

{#if view}
	{#if view.error || !loading}
		{@render warning(view.error ?? view_not_available_text)}
	{:else}
		{#await loading then View}
			<svelte:boundary>
				<Box
					flexShrink={0}
					border={['left']}
					borderColor={theme.border}
					paddingX={1}
				>
					<Text fg={theme.muted} content={view.name} />
					<View {data} />
				</Box>
				{#snippet failed(error)}
					{@render warning(one_line(error))}
				{/snippet}
			</svelte:boundary>
		{:catch error}
			{@render warning(one_line(error))}
		{/await}
	{/if}
{/if}

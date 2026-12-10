<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import { set_view_theme } from '@svarness/ui';
	import { reply_parts } from '@svarness/ui';
	import type { Theme } from '@svarness/view';
	import { view_not_available_text } from '@svarness/view';
	import { load_view } from '../views.ts';

	let {
		node,
		args,
		theme,
	}: { node: MarkdownNode; args: DirectiveArgs; theme: Theme } =
		$props();

	const parts = reply_parts();

	// Only the marker the conversation inserted shows the view.
	const view = $derived(
		parts?.owns(node.id) ? parts.view(Number(args.index)) : undefined,
	);

	// A plain copy: the view reads data, never the reply's state.
	const data = $derived(view && $state.snapshot(view.data));

	const loading = $derived(
		view && !view.error ? load_view(view.template) : undefined,
	);

	set_view_theme(() => theme);

	const one_line = (error: unknown) =>
		(error instanceof Error ? error.message : String(error))
			.split('\n')[0]
			.slice(0, 200);
</script>

{#snippet warning(message: string)}
	<text flexShrink={0} fg={theme.warning} wrapMode="word"
		>{`⚠ view "${view?.name ?? ''}": ${message}`}</text
	>
{/snippet}

{#if view}
	{#if view.error || !loading}
		{@render warning(view.error ?? view_not_available_text)}
	{:else}
		{#await loading then View}
			<svelte:boundary>
				<box
					flexShrink={0}
					border={['left']}
					borderColor={theme.border}
					paddingX={1}
				>
					<text fg={theme.muted} flexShrink={0}>{view.name}</text>
					<View {data} />
				</box>
				{#snippet failed(error)}
					{@render warning(one_line(error))}
				{/snippet}
			</svelte:boundary>
		{:catch error}
			{@render warning(one_line(error))}
		{/await}
	{/if}
{/if}

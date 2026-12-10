<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import type { CommandRun } from '@svarness/core';
	import {
		command_detail,
		command_line,
		command_label,
		command_tone,
		opens_failed,
		output_summary,
	} from '@svarness/view';
	import { reply_parts } from '../context.ts';

	let { node, args }: { node: MarkdownNode; args: DirectiveArgs } =
		$props();

	const parts = reply_parts();

	const run = $derived(
		parts?.owns(node.id)
			? parts.command(Number(args.index))
			: undefined,
	);
</script>

{#snippet head(run: CommandRun)}
	<header>
		<strong>{command_label(run)}</strong>
		<code>{command_line(run)}</code>
		<span class="muted">{command_detail(run)}</span>
	</header>
	{#if run.error}<p class="danger">{run.error}</p>{/if}
{/snippet}

<!-- A pending command is shown in the review card until it is decided. -->
{#if run && run.status !== 'pending'}
	{#if run.output}
		<!-- Open or closed, the command and its output go together, as in the
			terminal: a closed card cuts the command to one line. -->
		<details
			class="card command tone-{command_tone(run)}"
			open={run.status === 'running' ||
				opens_failed(run) ||
				undefined}
		>
			<summary>
				{@render head(run)}
				<span class="muted">{output_summary(run)}</span>
			</summary>
			<pre class="output">{run.output}</pre>
		</details>
	{:else}
		<section class="card command tone-{command_tone(run)}">
			{@render head(run)}
			{#if run.status !== 'declined' && run.status !== 'blocked'}
				<p class="muted">(no output)</p>
			{/if}
		</section>
	{/if}
{/if}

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
		source_output,
		source_rows,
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

	// Output that is one source file, coloured by its language.
	const source = $derived(run ? source_output(run) : undefined);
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
			{#if source}
				<pre class="output"><code
						>{#each source_rows(run.output, source) as row, i (i)}{#if row.gutter}<span
									class="muted">{row.gutter}</span
								>{/if}{#each row.segments as segment, j (j)}{#if segment.token}<span
										class="tok-{segment.token}">{segment.text}</span
									>{:else}{segment.text}{/if}{/each}{'\n'}{/each}</code
					></pre>
			{:else}
				<pre class="output">{run.output}</pre>
			{/if}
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

<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import {
		command_detail,
		command_line,
		command_label,
		command_tone,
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

<!-- A pending command is shown in the review card until it is decided. -->
{#if run && run.status !== 'pending'}
	<section class="card command tone-{command_tone(run)}">
		<header>
			<strong>{command_label(run)}</strong>
			<code>{command_line(run)}</code>
			<span class="muted">{command_detail(run)}</span>
		</header>
		{#if run.error}<p class="danger">{run.error}</p>{/if}
		{#if run.output}
			<details open={run.status === 'running' || undefined}>
				<summary class="muted"
					>Output{run.status === 'running' ? ' (live)' : ''}</summary
				>
				<pre class="output">{run.output}</pre>
			</details>
		{:else if run.status !== 'declined' && run.status !== 'blocked'}
			<p class="muted">(no output)</p>
		{/if}
	</section>
{/if}

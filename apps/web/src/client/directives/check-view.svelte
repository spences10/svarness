<script lang="ts">
	import {
		check_failed_text,
		check_passed_text,
	} from '@svarness/view';
	import type { MarkdownNode } from '@svarness/markdown';
	import { reply_parts } from '../context.ts';

	let { node }: { node: MarkdownNode } = $props();

	const parts = reply_parts();

	const check = $derived(
		parts?.owns(node.id) ? parts.check() : undefined,
	);

	const passed = $derived(check?.exitCode === 0);
</script>

{#if check}
	<section class="card tone-{passed ? 'success' : 'danger'}">
		<header>
			<strong>{passed ? check_passed_text : check_failed_text}</strong
			>
			<span class="muted"
				>{check.command} · exit {check.exitCode ?? 'none'}</span
			>
		</header>
		{#if !passed}<pre class="output">{check.output ||
					'(no output)'}</pre>{/if}
	</section>
{/if}

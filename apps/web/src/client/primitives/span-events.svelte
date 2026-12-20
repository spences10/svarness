<script lang="ts">
	import type { TraceSpanDetail } from '@svarness/domain';
	import { trace_hash } from '@svarness/presentation';
	import EventJson from './event/json.svelte';

	let { span }: { span: TraceSpanDetail } = $props();
	let open = $state(false);
</script>

{#if span.assistant_response}
	<h3>Assistant response</h3>
	<pre class="trace-text">{span.assistant_response}</pre>
{:else if span.kind === 'request'}
	<p class="muted">
		No matching visible response. Tool-only requests and older records
		may have no saved text.
	</p>
{/if}
{#each span.child_sessions as session (session)}
	<p><a href={trace_hash({ session })}>Agent session {session}</a></p>
{/each}
{#if span.events?.length}
	<details bind:open>
		<summary>Raw events ({span.events.length})</summary>
		{#if open}
			{#each span.events as event (event.id)}
				<EventJson {event} />
			{/each}
		{/if}
	</details>
{/if}

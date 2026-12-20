<script lang="ts">
	import type { TraceRawEvent } from '@svarness/domain';
	import { clock_text } from '@svarness/presentation';
	import HighlightedCode from '../../highlighted-code.svelte';

	let { event }: { event: TraceRawEvent } = $props();
</script>

<h3 class={{ danger: event.failed }}>
	{event.type} #{event.id} · {clock_text(event.ts)}
</h3>
<pre class="trace-text"><HighlightedCode
		code={JSON.stringify(event, null, 2)}
		language="json"
	/></pre>

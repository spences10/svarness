<script lang="ts">
	import type { TraceRawEvent } from '@svarness/domain';
	import { getAbortSignal } from 'svelte';
	import EventJson from './event-json.svelte';
	import Sheet from './sheet.svelte';

	let {
		session,
		id,
		onclose,
	}: { session: string; id: number; onclose: () => void } = $props();

	async function load(): Promise<TraceRawEvent> {
		const params = new URLSearchParams({ session, id: String(id) });

		const response = await fetch(`/api/event?${params}`, {
			signal: getAbortSignal(),
		});

		if (!response.ok) throw new Error('Event unavailable.');

		return response.json();
	}

	const event = $derived(load());
</script>

<Sheet title="Event {id}" {onclose}>
	<article class="trace-detail">
		{#await event}
			<p class="muted">Loading…</p>
		{:then row}
			<EventJson event={row} />
		{:catch}
			<p class="danger">Event unavailable.</p>
		{/await}
	</article>
</Sheet>

<script lang="ts">
	import { get_app } from './context.ts';
	import { untitled_session_text } from '@svarness/view';
	import type { HistoryGroup } from '../wire/index.ts';

	const app = get_app();

	let filter = $state('');

	const request = $derived(
		filter ? '?' + new URLSearchParams({ q: filter }) : '',
	);

	async function load(search: string): Promise<HistoryGroup[]> {
		const response = await fetch('/api/history' + search);

		if (!response.ok) throw new Error('Cannot read history.');

		return response.json();
	}
</script>

<main class="usage-page">
	<h1>History</h1>
	<label
		>Search coordinator sessions <input
			type="search"
			bind:value={filter}
		/></label
	>
	{#await load(request)}<p>Loading…</p>
	{:then groups}
		{#each groups as parent (parent.id)}
			<h2>{parent.title || untitled_session_text}</h2>
			<ul>
				{#each parent.agents as agent (agent.id)}<li>
						<a
							href="#/"
							onclick={(event) => {
								event.preventDefault();
								void app.resume?.(agent.id);
							}}>Open agent {agent.name}</a
						>
						· {agent.status}
					</li>{/each}
			</ul>
		{:else}<p>No saved sessions.</p>{/each}
	{:catch error}<p role="alert">{error.message}</p>{/await}
</main>

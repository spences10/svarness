<script lang="ts">
	import { get_app, set_app } from './context';
	import Transcript from './transcript.svelte';
	import {
		untitled_session_text,
		agent_snapshot_text,
	} from '@svarness/view';
	import type { HistoryResponse } from '../wire';

	let { query }: { query: string } = $props();
	const app = get_app();

	set_app({
		...app,
		pin: undefined,
		get asset_query() {
			return query;
		},
	});

	let filter = $state('');

	const request = $derived(
		query || (filter ? '?' + new URLSearchParams({ q: filter }) : ''),
	);

	async function load(search: string): Promise<HistoryResponse> {
		const response = await fetch('/api/history' + search);

		if (!response.ok)
			throw new Error('Cannot open this history entry.');

		return response.json();
	}

	const href = (parent: string, agent: string) =>
		'#/history?' + new URLSearchParams({ parent, agent });
</script>

<main class="usage-page">
	<h1>History</h1>
	{#if !query}<label
			>Search coordinator sessions <input
				type="search"
				bind:value={filter}
			/></label
		>{/if}
	{#await load(request)}<p>Loading…</p>
	{:then entry}
		{#if Array.isArray(entry)}
			{#each entry as parent (parent.id)}
				<h2>{parent.title || untitled_session_text}</h2>
				<ul>
					{#each parent.agents as agent (agent.id)}<li>
							<a href={href(parent.id, agent.id)}
								>Agent {agent.name}</a
							>
							· {agent.status} · read-only
						</li>{/each}
				</ul>
			{:else}<p>No saved sessions.</p>{/each}
		{:else}
			<a href="#/history">Back to history</a>
			<h2>{agent_snapshot_text(entry.name, entry.status)}</h2>
			<Transcript messages={entry.messages} busy={false} />
		{/if}
	{:catch error}<p role="alert">{error.message}</p>
		<a href="#/history">Back to history</a>{/await}
</main>

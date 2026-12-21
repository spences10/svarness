<script lang="ts">
	import type { DashboardContext } from '@svarness/domain';
	import { trace_title_text } from '@svarness/presentation';
	import Tooltips from '../tooltips.svelte';

	let {
		id,
		workspace,
		info,
	}: {
		info?: DashboardContext;
		id?: string;
		workspace?: string | null;
	} = $props();

	let copied = $state(false);

	async function copy_id() {
		if (!id) return;

		try {
			await navigator.clipboard.writeText(id);
			copied = true;
		} catch {
			copied = false;
		}
	}
</script>

<header class="session-heading">
	<nav aria-label="Breadcrumb">
		<a href="#/observability">Observability</a> ›
		<a href="#/observability/sessions">Sessions</a>
		› {trace_title_text}
	</nav>
	<h1>
		{info?.title || trace_title_text}
		{#if id}
			{const session_id = $derived(id)}
			<Tooltips>
				{#snippet children(Trigger)}
					<Trigger
						payload={session_id}
						aria-label="Copy session ID"
						aria-keyshortcuts="Enter"
						onclick={copy_id}
						onblur={() => (copied = false)}
					>
						<small>
							{copied ? 'Copied' : session_id.slice(0, 8) + ' ⧉'}
						</small>
					</Trigger>
				{/snippet}
			</Tooltips>
		{/if}
	</h1>
	{#if workspace}<small>{workspace}</small>{/if}
	{#if info?.model}<small>
			{workspace ? ' · ' : ''}{info.model}
		</small>{/if}
	{#if info?.used !== undefined}
		<div class="muted">
			Context: {info.used.toLocaleString()}
			{#if info.window}/ {info.window.toLocaleString()}{/if}
			{#if info.percent !== undefined}({info.percent.toFixed(
					1,
				)}%){/if}
			{#if info.estimated}· estimated{/if}
			{#if info.timestamp}· {new Date(
					info.timestamp,
				).toLocaleString()}{/if}
		</div>
	{/if}
</header>

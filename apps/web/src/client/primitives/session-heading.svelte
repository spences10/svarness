<script lang="ts">
	import {
		pause_text,
		resume_text,
		trace_live_text,
		trace_paused_text,
		trace_title_text,
	} from '@svarness/view';

	import Tooltips from './tooltips.svelte';

	let {
		name,
		id,
		workspace,
		paused = $bindable(),
		failed,
		dashboard = false,
		info,
	}: {
		dashboard?: boolean;
		info?: import('@svarness/core').DashboardContext;
		name: string;
		id?: string;
		workspace?: string | null;
		paused: boolean;
		failed: boolean;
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
	<div>
		<nav aria-label="Breadcrumb">
			<a href="#/observability">Observability</a> /
			<a href="#/observability/sessions">Sessions</a>
			/ {trace_title_text}
		</nav>
		<h1>
			{name || trace_title_text}
			{#if id}
				{@const session_id = id}
				<Tooltips>
					{#snippet children(Trigger)}
						<Trigger
							payload={session_id}
							aria-label="Copy session ID"
							aria-keyshortcuts="Enter"
							onclick={copy_id}
							onblur={() => (copied = false)}
						>
							<small
								>{copied
									? 'Copied'
									: session_id.slice(0, 8) + ' ⧉'}</small
							>
						</Trigger>
					{/snippet}
				</Tooltips>
			{/if}
		</h1>
		{#if workspace}<small>{workspace}</small>{/if}
		{#if info?.model}<small> · {info.model}</small>{/if}
		{#if info?.used !== undefined}
			<div class="muted">
				Context: {info.used.toLocaleString()}{#if info.window}
					/ {info.window.toLocaleString()}{/if}{#if info.percent !== undefined}
					({info.percent.toFixed(1)}%){/if}{#if info.estimated}
					· estimated{/if}{#if info.timestamp}
					· {new Date(info.timestamp).toLocaleString()}{/if}
			</div>
		{/if}
	</div>
	{#if !dashboard}
		{#if !failed}
			<span class={paused ? 'warning' : 'success'} role="status"
				>● {paused ? trace_paused_text : trace_live_text}</span
			>
		{/if}
		<button
			type="button"
			onclick={() => (paused = !paused)}
			aria-pressed={paused}
			aria-keyshortcuts="p"
			>{paused ? resume_text : pause_text} <kbd>p</kbd></button
		>
	{/if}
</header>

<script lang="ts">
	import { viewing_agent_text, type Theme } from '@svarness/view';
	import type { AgentNav } from './nav.svelte';

	let { agents, theme }: { agents: AgentNav; theme: Theme } =
		$props();
</script>

<!-- Says whose conversation the log shows, over it. -->
{#if agents.viewed}
	<text
		fg={theme.accent}
		content={viewing_agent_text(
			agents.viewed.name,
			agents.viewed.status,
			agents.viewed.ended,
		)}
	></text>
{/if}

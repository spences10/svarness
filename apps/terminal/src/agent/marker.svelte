<script lang="ts">
	import type { AgentNav } from '@svarness/app/agent/nav.svelte';
	import { viewing_agent_text, type Theme } from '@svarness/view';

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
		)}
	></text>
{/if}

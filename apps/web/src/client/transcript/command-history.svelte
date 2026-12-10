<script lang="ts">
	import { commands_summary, type CommandRun } from '@svarness/core';
	import { command_outcome, command_tone } from '@svarness/view';

	let { commands }: { commands: readonly CommandRun[] } = $props();
</script>

<!-- A teammate's past commands: one row, read-only, nothing here runs. -->
<details class="command-history">
	<summary class="muted">{commands_summary(commands)}</summary>
	<ol>
		{#each commands as run, i (i)}
			<li class="tone-{command_tone(run)}">
				<code>{run.command}</code>
				<span class="muted">- {command_outcome(run)}</span>
			</li>
		{/each}
	</ol>
</details>

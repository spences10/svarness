<!--
	The hero: one turn shown twice, in the terminal and in its browser
	twin, as the README's hero image shows it. HTML mocks, not
	screenshots.
-->
<script lang="ts">
	import BarChart, { type ChartRow } from './bar-chart.svelte';
	import Pane from './pane.svelte';

	let { chart }: { chart: readonly ChartRow[] } = $props();
</script>

{#snippet turn()}
	<div class="m-user">fix the greeting and chart the tests</div>
	<div>
		Fixing <span class="m-code">greet.ts</span> so it greets by name.
	</div>
	<div class="m-diff">
		<div>
			<span class="m-ok">● Edited greet.ts +1</span>
			<span class="m-bad">-1</span>
		</div>
		<div class="m-bad m-pre">{'-   return "Hello";'}</div>
		<div class="m-ok m-pre">{'+   return `Hello, ${name}!`;'}</div>
	</div>
	<BarChart title="Tests per package" rows={chart} />
	<div class="m-ok m-line">
		● live · check pnpm test · passed 2s ago
	</div>
{/snippet}

<div class="twin" aria-hidden="true">
	<div class="terminal">
		<Pane
			kind="terminal"
			title="svarness · Auto-apply edits · check pnpm test"
			aside="OpenAI"
		>
			{@render turn()}
		</Pane>
	</div>
	<div class="browser">
		<Pane kind="browser" title="127.0.0.1:41207/?token=…">
			{@render turn()}
		</Pane>
	</div>
</div>

<style>
	.twin {
		position: relative;
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
		grid-template-rows: auto 4rem auto;
	}

	.terminal {
		grid-column: 1 / span 10;
		grid-row: 1 / span 2;
		position: relative;
		z-index: 1;
	}

	.browser {
		grid-column: 3 / -1;
		grid-row: 2 / span 2;
		position: relative;
		z-index: 2;
	}

	@media (max-width: 40rem) {
		.twin {
			grid-template-rows: auto 2rem auto;
		}

		.terminal {
			grid-column: 1 / span 11;
		}

		.browser {
			grid-column: 2 / -1;
		}
	}
</style>

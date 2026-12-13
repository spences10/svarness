<!-- The conversation with widgets pinned in a column on the right. -->
<script lang="ts">
	import Pane from '../pane.svelte';
</script>

<Pane kind="terminal" title="svarness · Auto-apply edits">
	<div class="layout">
		<div class="transcript">
			<div class="m-user">watch git status and greet.ts</div>
			<div>Pinned both. They update as you edit.</div>
		</div>
		<div class="column">
			<div class="m-box">
				<div class="m-ok m-line">● live · git_status</div>
				<div class="m-muted m-line">main · 3 changed</div>
			</div>
			<div class="m-box">
				<div class="m-ok m-line">● live · file greet.ts</div>
				<div class="m-muted m-line">export function greet(</div>
			</div>
		</div>
	</div>
</Pane>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 12rem);
		gap: 0.875rem;
		align-items: start;
	}

	.transcript,
	.column {
		display: grid;
		gap: 0.5rem;
	}
</style>

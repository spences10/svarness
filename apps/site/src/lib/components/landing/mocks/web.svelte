<!-- The browser twin: the transcript, a pinned widget and the composer. -->
<script lang="ts">
	import Pane from '../pane.svelte';
</script>

<Pane kind="browser" title="127.0.0.1:41207/?token=…">
	<div class="layout">
		<div class="transcript">
			<div class="m-user">add a --json flag to the report</div>
			<div>
				Added it to <span class="m-code">report.ts</span> and the help text.
			</div>
			<div class="m-surface m-line">
				<span class="m-ok">● Edited report.ts</span>
				<span class="m-ok">+14</span> <span class="m-bad">-2</span>
			</div>
		</div>
		<div class="pinned m-box">
			<div class="m-ok m-line">● git_status</div>
			<div class="m-muted m-line">main · 2 changed</div>
		</div>
	</div>
	<div class="composer m-box">
		<span class="m-muted">Message svarness</span>
		<span class="m-muted">Enter sends</span>
	</div>
</Pane>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 10rem);
		gap: 0.75rem;
		align-items: start;
	}

	.transcript {
		display: grid;
		gap: 0.75rem;
	}

	.composer {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
</style>

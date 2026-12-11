<!-- A reply running, with messages queued above the composer. -->
<script lang="ts">
	import Pane from '../pane.svelte';
</script>

<Pane kind="terminal" title="svarness · Auto-apply edits">
	<div class="m-user">rename the config loader</div>
	<div class="m-muted m-line">● run_command pnpm test · running</div>
	<div class="queued">
		<div class="m-line">
			<span class="m-muted">queued</span> also update the README
			<span class="m-muted">×</span>
		</div>
		<div class="m-line">
			<span class="m-muted">queued</span> /undo if the tests fail
			<span class="m-muted">×</span>
		</div>
	</div>
	<div class="m-box composer">
		<span>keep the old name as an alias</span>
		<span class="m-muted keys">
			<span class="m-key">Enter</span> steer
			<span class="m-key">Ctrl+Enter</span> queue
		</span>
	</div>
</Pane>

<style>
	.queued {
		display: grid;
		gap: 0.125rem;
		padding-left: 0.75em;
		border-left: 2px dashed var(--border);
	}

	.composer {
		display: grid;
		gap: 0.25rem;
	}

	.keys {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
	}
</style>

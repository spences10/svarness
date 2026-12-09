<!-- The review panel for a write outside the workspace. -->
<script lang="ts">
	import Pane from '../pane.svelte';
</script>

<Pane kind="terminal" title="svarness · Auto-apply edits">
	<div>Adding the alias to your shell profile.</div>
	<div class="review">
		<div class="m-warn m-heading">Review: outside the project</div>
		<div class="m-line">~/.zshrc</div>
		<div class="m-ok m-pre">{'+ alias t="pnpm test"'}</div>
	</div>
	<div class="m-muted keys">
		<span><span class="m-key">Enter</span> apply</span>
		<span><span class="m-key">E</span> edit</span>
		<span><span class="m-key">Esc</span> decline</span>
	</div>
	<div class="m-muted m-line">~/.ssh and .git stay off limits</div>
</Pane>

<style>
	.review {
		display: grid;
		gap: 0.25rem;
		padding: 0.5em 0.75em;
		border: 1px solid var(--warning);
		border-radius: 4px;
	}

	.keys {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1rem;
	}
</style>

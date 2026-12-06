<!-- /model: providers with credentials, and where each key came from. -->
<script lang="ts">
	import Pane from '../pane.svelte';

	const providers = [
		{ name: 'anthropic', from: 'stored key', chosen: true },
		{ name: 'openai', from: 'OPENAI_API_KEY', chosen: false },
	];
</script>

<Pane kind="terminal" title="svarness · /model">
	<div class="m-heading">Provider</div>
	<div class="list">
		{#each providers as provider (provider.name)}
			<div class="row" class:chosen={provider.chosen}>
				<span>{provider.chosen ? '›' : ' '}</span>
				<span>{provider.name}</span>
				<span class="m-muted m-line">{provider.from}</span>
			</div>
		{/each}
	</div>
	<div class="m-muted">
		<span class="m-key">Enter</span> pick ·
		<span class="m-key">/login</span> add a provider
	</div>
</Pane>

<style>
	.list {
		display: grid;
	}

	.row {
		display: grid;
		grid-template-columns: 1.25em 8.5em minmax(0, 1fr);
		white-space: pre;
	}

	.chosen {
		color: var(--accent);
	}
</style>

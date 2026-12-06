<!-- A reply with a tree, a callout and a progress bar, as directives draw them. -->
<script lang="ts">
	import { bar_parts } from '#lib/bars.ts';
	import Pane from '../pane.svelte';

	let { progress }: { progress: string } = $props();

	const parts = $derived(bar_parts(progress));
</script>

<Pane kind="terminal" title="svarness · Auto-apply edits">
	<div class="m-user">where do the views live?</div>
	<div>
		<div class="m-heading">packages/views</div>
		<div>
			<span class="m-muted m-pre">{'└── '}</span><span
				class="m-accent">src/</span
			>
		</div>
		<div>
			<span class="m-muted m-pre">{'    ├── '}</span>validate.ts
		</div>
		<div>
			<span class="m-muted m-pre">{'    └── '}</span>index.ts
		</div>
	</div>
	<div class="callout">
		<div class="m-ok m-heading">Tip</div>
		<div>Run the view tests after changing validate.ts.</div>
	</div>
	<div>
		<span class="m-muted m-pre">{'Steps  '}</span><span
			class="m-accent">{parts[0]}</span
		><span class="m-muted">{parts[1]}</span>{' 60%'}
	</div>
</Pane>

<style>
	.callout {
		padding: 0.25em 0.75em;
		border-left: 2px solid var(--success);
		background: var(--surface);
	}
</style>

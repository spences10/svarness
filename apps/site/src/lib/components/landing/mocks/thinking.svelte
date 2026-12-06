<!-- A reply's thinking block, collapsed to its latest line. -->
<script lang="ts">
	import Pane from '../pane.svelte';
</script>

<Pane kind="terminal" title="svarness · Auto-apply edits">
	<div class="m-user">why does the cache miss on the second run?</div>
	<div class="block">
		<div class="m-muted m-line">▸ Thought for 12s</div>
		<div class="m-muted latest">
			The key includes Date.now(), so it never repeats.
		</div>
	</div>
	<div>
		The cache key changes on every call. Drop the timestamp from
		<span class="m-code">cache_key</span> in
		<span class="m-code">key.ts</span>.
	</div>
</Pane>

<style>
	.latest {
		padding-left: 1.25em;
	}
</style>

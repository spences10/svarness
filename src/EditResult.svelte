<script lang="ts">
	import type { Edit } from './replay';
	let { edit, expanded }: { edit: Edit; expanded: boolean } = $props();
</script>

<box flexShrink={0}>
	<text fg="#eac179">Edit preview · {edit.path} · F2 {expanded ? 'collapse' : 'expand'}</text>
	{#if expanded}
		<diff diff={edit.patch} view="unified" height={4}></diff>
	{/if}
</box>

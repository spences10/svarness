<script lang="ts">
	import type { Theme } from '@svarness/view';
	import CommandPicker from './composer/command-picker.svelte';
	import type { HistoryFlow } from './history-flow.svelte.ts';

	let {
		history,
		theme,
		onclose,
	}: {
		history: HistoryFlow;
		theme: Theme;
		onclose: () => void;
	} = $props();
</script>

<CommandPicker
	title="Workspace history"
	options={history.sessions}
	onfilter={(query) => history.search(query)}
	placeholder="Search titles and messages…"
	{theme}
	onchoose={(option) => history.open(option)}
	{onclose}
/>

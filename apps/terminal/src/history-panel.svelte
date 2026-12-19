<script lang="ts">
	import type { HistoryFlow } from '@svarness/app/history/flow.svelte';
	import type { Theme } from '@svarness/presentation';
	import CommandPicker from './composer/command-picker.svelte';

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

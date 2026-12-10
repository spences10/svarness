<script lang="ts">
	import type { Choice } from '@svarness/app/commands/commands';
	import type { Theme } from '@svarness/view';
	import CommandPicker from './command-picker.svelte';

	let {
		listing,
		directory,
		query,
		theme,
		onchoose,
		onclose,
	}: {
		listing: Promise<{ entries: string[]; omitted?: boolean }>;
		directory: string;
		query: string;
		theme: Theme;
		onchoose: (option: Choice) => void;
		onclose: () => void;
	} = $props();
</script>

{#snippet file_picker(
	entries: string[],
	empty = 'No matches',
	omitted = false,
)}
	<CommandPicker
		title={'Workspace files · ' +
			(directory || '.') +
			(omitted ? ' (truncated)' : '')}
		options={entries.map((name) => ({
			id: name,
			label: name,
			description: name.endsWith('/')
				? 'Open folder'
				: 'Mention file',
		}))}
		{query}
		{empty}
		{theme}
		{onchoose}
		oncomplete={onchoose}
		{onclose}
	/>
{/snippet}

{#await listing}
	{@render file_picker([], 'Loading…')}
{:then result}
	{@render file_picker(result.entries, 'No matches', result.omitted)}
{:catch}
	{@render file_picker([], 'Cannot list this directory')}
{/await}

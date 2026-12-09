<script lang="ts">
	import { onKeyPress } from 'opentui-svelte';
	import {
		agent_snapshot_text,
		type SavedAgentTranscript,
		type Theme,
	} from '@svarness/view';
	import CommandPicker from './command-picker.svelte';
	import { use_dimensions } from './dimensions';
	import type { HistoryFlow } from './history-flow.svelte';
	import Transcript from './transcript.svelte';

	let {
		history,
		theme,
		onclose,
		max_lines,
	}: {
		history: HistoryFlow;
		theme: Theme;
		onclose: () => void;
		max_lines: number;
	} = $props();

	const dimensions = use_dimensions();
	let snapshot = $state.raw<SavedAgentTranscript>();

	onKeyPress((key) => {
		if (snapshot && key.name === 'escape') {
			snapshot = undefined;
			history.search('');
			key.preventDefault();
		}
	});
</script>

{#if snapshot}
	<box width="100%" height="100%" paddingX={1}>
		<text
			fg={theme.accent}
			content={agent_snapshot_text(snapshot.name, snapshot.status)}
		/>
		<scrollbox focused flexGrow={1} scrollX={false}>
			<Transcript
				chat={{ messages: snapshot.messages, phase: 'idle' }}
				{theme}
				width={dimensions.width - 2}
				thinking_open={false}
				{max_lines}
			/>
		</scrollbox>
		<text fg={theme.muted} content="Esc back to history" />
	</box>
{:else}
	<CommandPicker
		title="Workspace history"
		options={history.sessions}
		onfilter={(query) => history.search(query)}
		placeholder="Search titles and messages…"
		{theme}
		onchoose={(option) => {
			snapshot = history.open(option);
		}}
		{onclose}
	/>
{/if}

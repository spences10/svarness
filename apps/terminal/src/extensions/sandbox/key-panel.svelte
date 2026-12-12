<script lang="ts">
	import type { Choice } from '@svarness/app/commands/commands';
	import type { SandboxSetup } from '@svarness/app/extensions/sandbox/setup';
	import type { ProviderEntry } from '@svarness/sandbox';
	import { get_primitives } from '@svarness/ui';
	import PickerFrame from '@svarness/ui/picker-frame.svelte';
	import type { Theme } from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import { untrack } from 'svelte';
	import CommandPicker from '../../composer/command-picker.svelte';

	let {
		setup,
		provider: given,
		theme,
		onclose,
	}: {
		setup: SandboxSetup;
		// Absent: the panel asks which.
		provider?: string;
		theme: Theme;
		// message: what happened, without the key.
		onclose: (message?: string, error?: boolean) => void;
	} = $props();

	const { Box, Text, Input } = get_primitives();
	const entries = untrack(() => setup.keyed_entries());
	const stored = untrack(() => setup.keys());

	let provider = $state.raw<ProviderEntry | undefined>(
		untrack(() => entries.find((e) => e.id === given)),
	);

	let problem = $state('');
	let entry = $state('');

	const options: Choice[] = entries.map((e) => ({
		id: e.id,
		label: e.label,
		description: `${stored[e.id] ? 'key stored · ' : ''}${e.needs}`,
	}));

	// Enter on an empty entry does nothing, so the Enter that chose the
	// provider does not count.
	function save() {
		if (!provider || !entry.trim()) return;

		try {
			const label = setup.save(provider.id, entry.trim());

			onclose(
				`Saved the ${label} key · stored in ${setup.path}. /sandbox shows what agents may use.`,
			);
		} catch (error) {
			// The message never holds the key: save's errors do not quote it.
			problem =
				error instanceof Error ? error.message : String(error);
		}
	}

	onKeyPress((key) => {
		if (!provider || key.name !== 'escape') return;
		onclose('Sandbox key not saved.');
		key.preventDefault();
	});
</script>

{#if !provider}
	<CommandPicker
		title="Sandbox key · choose a provider"
		{options}
		{theme}
		onchoose={(option) =>
			(provider = entries.find((e) => e.id === option.id))}
		onclose={() => onclose()}
	/>
{:else}
	<PickerFrame title={`Sandbox key · ${provider.label}`} {theme}>
		<Text wrap fg={theme.text} content={provider.key?.format ?? ''} />
		<Text
			wrap
			fg={theme.muted}
			content={`Stored in ${setup.path} (0600). It goes only to ${provider.label}'s API, never into a sandbox or the conversation, and is not shown again.`}
		/>
		<Box marginTop={1}>
			<Input
				focused
				masked
				value={entry}
				oninput={(value) => (entry = value)}
				onsubmit={save}
				fg={theme.text}
				placeholder="paste or type"
				placeholder_color={theme.muted}
			/>
		</Box>
		{#if problem}<Text
				wrap
				fg={theme.danger}
				content={problem}
			/>{/if}
		<Box marginTop={1}>
			<Text fg={theme.muted} content="Enter save · Esc cancel" />
		</Box>
	</PickerFrame>
{/if}

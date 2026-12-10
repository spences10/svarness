<script lang="ts">
	import type { Choice } from '@svarness/app/commands/commands';
	import type { SandboxSetup } from '@svarness/app/extensions/sandbox/setup';
	import { SecretEntry } from '@svarness/app/secret-entry.svelte';
	import type { ProviderEntry } from '@svarness/sandbox';
	import type { Theme } from '@svarness/view';
	import { onKeyPress, onPaste } from 'opentui-svelte';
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

	const entries = untrack(() => setup.keyed_entries());
	const stored = untrack(() => setup.keys());

	let provider = $state.raw<ProviderEntry | undefined>(
		untrack(() => entries.find((e) => e.id === given)),
	);

	let problem = $state('');
	const entry = new SecretEntry();

	const options: Choice[] = entries.map((e) => ({
		id: e.id,
		label: e.label,
		description: `${stored[e.id] ? 'key stored · ' : ''}${e.needs}`,
	}));

	// Enter on an empty entry does nothing, so the Enter that chose the
	// provider does not count.
	function save() {
		if (!provider || !entry.value.trim()) return;

		try {
			const label = setup.save(provider.id, entry.value.trim());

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
		if (!provider) return;

		if (key.name === 'escape') onclose('Sandbox key not saved.');
		else if (key.name === 'return' || key.name === 'kpenter') save();
		else if (!entry.key(key)) return;
		key.preventDefault();
	});

	onPaste((event) => {
		if (!provider) return;
		event.preventDefault();
		entry.paste(event.bytes);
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
	<box
		title={` Sandbox key · ${provider.label} `}
		titleColor={theme.accent}
		border
		borderStyle="rounded"
		borderColor={theme.accent}
		backgroundColor={theme.surface}
		paddingX={2}
		paddingY={1}
		width={72}
		maxWidth="100%"
		flexShrink={0}
	>
		<text fg={theme.text} content={provider.key?.format ?? ''}></text>
		<text
			fg={theme.muted}
			content={`Stored in ${setup.path} (0600). It goes only to ${provider.label}'s API, never into a sandbox or the conversation, and is not shown again.`}
		></text>
		<text
			marginTop={1}
			fg={entry.value ? theme.text : theme.muted}
			content={'› ' + (entry.value ? entry.shown : 'paste or type')}
		></text>
		{#if problem}<text fg={theme.danger} content={problem}
			></text>{/if}
		<text
			marginTop={1}
			fg={theme.muted}
			content="Enter save · Esc cancel"
		></text>
	</box>
{/if}

<script lang="ts">
	import type { Choice } from '@svarness/app/commands/commands';
	import { destination, is_local, type Talk } from '@svarness/talk';
	import { get_primitives } from '@svarness/ui';
	import PickerFrame from '@svarness/ui/picker-frame.svelte';
	import type { Theme } from '@svarness/presentation';
	import { onKeyPress } from 'opentui-svelte';
	import { untrack } from 'svelte';
	import CommandPicker from '../../composer/command-picker.svelte';

	let {
		talk,
		theme,
		onclose,
	}: {
		talk: Talk;
		theme: Theme;
		// message: what happened, without the key.
		onclose: (message?: string, error?: boolean) => void;
	} = $props();

	type Provider = ReturnType<Talk['providers']>[number];

	const { Box, Text, Input } = get_primitives();
	const providers = untrack(() => talk.providers());

	let stage = $state<'provider' | 'endpoint' | 'model' | 'key'>(
		'provider',
	);

	let provider = $state.raw<Provider>(providers[0]);
	const fields = $state({ endpoint: '', model: '' });
	let problem = $state('');
	let entry = $state('');

	function key_note(p: Provider) {
		if (p.key_source) return `key: ${p.key_source}`;

		return p.key === 'optional' ? 'key optional' : 'needs a key';
	}

	const options: Choice[] = providers.map((p) => ({
		id: p.id,
		label: p.name,
		description: [
			p.streams ? 'words appear as you speak' : 'text after you stop',
			key_note(p),
		].join(' · '),
	}));

	function choose(option: Choice) {
		provider = providers.find((p) => p.id === option.id) ?? provider;
		fields.endpoint =
			provider.chosen.endpoint ?? provider.defaults.endpoint;
		fields.model = provider.chosen.model ?? provider.defaults.model;
		stage = 'endpoint';
	}

	function next(field: 'endpoint' | 'model') {
		fields[field] = fields[field].trim() || provider.defaults[field];
		stage = field === 'endpoint' ? 'model' : 'key';
	}

	let where = $derived(
		destination(fields.endpoint) +
			(is_local(fields.endpoint) ? ', on this machine' : ''),
	);

	function keep_note(p: Provider) {
		if (p.key_source)
			return `Enter with nothing uses the ${p.key_source} key.`;

		return p.key === 'optional'
			? 'Leave it empty if the server needs no key.'
			: 'This provider needs a key.';
	}

	let keep = $derived(keep_note(provider));

	function save() {
		if (!entry && !provider.key_source && provider.key === 'required')
			return void (problem = `${provider.name} needs a key.`);

		try {
			const status = talk.setup({
				provider: provider.id,
				...fields,
				key: entry || undefined,
			});

			onclose(
				`Talk is on · ${status.provider.name} (${status.model}) · audio goes to ${where}. Hold Space to dictate.`,
			);
		} catch (error) {
			onclose(
				error instanceof Error ? error.message : String(error),
				true,
			);
		}
	}

	onKeyPress((key) => {
		if (stage === 'provider' || key.name !== 'escape') return;
		onclose('Talk setup cancelled.');
		key.preventDefault();
	});
</script>

{#if stage === 'provider'}
	<CommandPicker
		title="Talk · choose a speech provider"
		{options}
		{theme}
		onchoose={choose}
		onclose={() => onclose('Talk setup cancelled.')}
	/>
{:else}
	<PickerFrame
		title={`Talk · ${provider.name}`}
		{theme}
		footer="Enter next · Esc cancel"
	>
		{#if stage !== 'key'}
			{@const field = stage}
			<Text
				wrap
				fg={theme.text}
				content={field === 'endpoint'
					? 'Endpoint · any server that speaks this protocol'
					: 'Model'}
			/>
			{#key field}
				<Input
					focused
					value={fields[field]}
					fg={theme.text}
					bg={theme.background}
					cursor_color={theme.accent}
					oninput={(value) => (fields[field] = value)}
					onsubmit={() => next(field)}
				/>
			{/key}
		{:else}
			<Text
				wrap
				fg={theme.text}
				content={`Audio goes to ${where}.`}
			/>
			<Text
				wrap
				fg={theme.muted}
				content={`The key is stored in ${talk.path} (0600), never in the conversation. ${keep}`}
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
		{/if}
	</PickerFrame>
{/if}

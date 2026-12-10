<script lang="ts">
	import type { Choice } from '@svarness/app/commands/commands';
	import { SecretEntry } from '@svarness/app/secret-entry.svelte';
	import { destination, is_local, type Talk } from '@svarness/talk';
	import type { Theme } from '@svarness/view';
	import { onKeyPress, onPaste } from 'opentui-svelte';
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

	const providers = untrack(() => talk.providers());

	let stage = $state<'provider' | 'endpoint' | 'model' | 'key'>(
		'provider',
	);

	let provider = $state.raw<Provider>(providers[0]);
	let endpoint = $state('');
	let model = $state('');
	let problem = $state('');
	const entry = new SecretEntry();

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
		endpoint = provider.chosen.endpoint ?? provider.defaults.endpoint;
		model = provider.chosen.model ?? provider.defaults.model;
		stage = 'endpoint';
	}

	let where = $derived(
		destination(endpoint) +
			(is_local(endpoint) ? ', on this machine' : ''),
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
		if (
			!entry.value &&
			!provider.key_source &&
			provider.key === 'required'
		)
			return void (problem = `${provider.name} needs a key.`);

		try {
			const status = talk.setup({
				provider: provider.id,
				endpoint,
				model,
				key: entry.value || undefined,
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
		if (stage === 'provider') return;

		if (key.name === 'escape') onclose('Talk setup cancelled.');
		else if (stage !== 'key') return;
		else if (key.name === 'return' || key.name === 'kpenter') save();
		else if (!entry.key(key)) return;
		key.preventDefault();
	});

	onPaste((event) => {
		if (stage !== 'key') return;
		event.preventDefault();
		entry.paste(event.bytes);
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
	<box
		title={` Talk · ${provider.name} `}
		titleColor={theme.accent}
		border
		borderStyle="rounded"
		borderColor={theme.accent}
		backgroundColor={theme.surface}
		paddingX={2}
		paddingY={1}
		width={72}
		flexShrink={0}
	>
		{#if stage === 'endpoint'}
			<text
				fg={theme.text}
				content="Endpoint · any server that speaks this protocol"
			></text>
			<input
				focused
				value={endpoint}
				textColor={theme.text}
				focusedTextColor={theme.text}
				backgroundColor={theme.background}
				focusedBackgroundColor={theme.background}
				cursorColor={theme.accent}
				onSubmit={(text) => {
					endpoint = text.trim() || provider.defaults.endpoint;
					stage = 'model';
				}}
			/>
		{:else if stage === 'model'}
			<text fg={theme.text} content="Model"></text>
			<input
				focused
				value={model}
				textColor={theme.text}
				focusedTextColor={theme.text}
				backgroundColor={theme.background}
				focusedBackgroundColor={theme.background}
				cursorColor={theme.accent}
				onSubmit={(text) => {
					model = text.trim() || provider.defaults.model;
					stage = 'key';
				}}
			/>
		{:else}
			<text fg={theme.text} content={`Audio goes to ${where}.`}
			></text>
			<text
				fg={theme.muted}
				content={`The key is stored in ${talk.path} (0600), never in the conversation. ${keep}`}
			></text>
			<text
				marginTop={1}
				fg={entry.value ? theme.text : theme.muted}
				content={'› ' + (entry.value ? entry.shown : 'paste or type')}
			></text>
			{#if problem}<text fg={theme.danger} content={problem}
				></text>{/if}
		{/if}
		<text
			marginTop={1}
			fg={theme.muted}
			content="Enter next · Esc cancel"
		></text>
	</box>
{/if}

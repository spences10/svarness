<script lang="ts">
	import type {
		AuthEvent,
		AuthInteraction,
		AuthPrompt,
		AuthType,
	} from '@svarness/model';
	import { mask, redact } from '@svarness/model/secrets';
	import type { Theme } from '@svarness/view';
	import { onKeyPress, onPaste } from 'opentui-svelte';
	import { onMount } from 'svelte';
	import CommandPicker from './command-picker.svelte';
	import { provider_options, type Choice } from './commands';
	import type { ModelServices } from './services';

	let {
		models,
		theme,
		open_url,
		onclose,
	}: {
		models: ModelServices;
		theme: Theme;
		// Best-effort browser opener for sign-in links.
		open_url?: (url: string) => Promise<boolean>;
		// message: what happened, without any secret.
		onclose: (message?: string, error?: boolean) => void;
	} = $props();

	type Pending = {
		prompt: AuthPrompt;
		resolve: (value: string) => void;
		reject: (reason: unknown) => void;
	};

	let stage = $state<'provider' | 'method' | 'running'>('provider');
	let providers = $state.raw<Choice[]>([]);
	let provider = $state('');
	let pending = $state.raw<Pending>();
	let lines = $state.raw<string[]>([]);
	let value = $state('');

	// Everything typed into a secret prompt, to scrub from error messages.
	const secrets = new Set<string>();
	const controller = new AbortController();

	onMount(() => {
		provider_options(models).then(
			(options) => (providers = options),
			(error) => onclose(String(error), true),
		);
	});

	let methods = $derived(
		models.providers().find((p) => p.id === provider)?.methods ?? [],
	);

	let name = $derived(models.provider_name(provider));

	function describe(event: AuthEvent): string {
		switch (event.type) {
			case 'info':
				return [
					event.message,
					...(event.links ?? []).map((l) => l.url),
				]
					.filter(Boolean)
					.join('\n');
			case 'auth_url':
				void open_url?.(event.url);

				return [
					'Open this link to sign in:',
					event.url,
					event.instructions ?? '',
				]
					.filter(Boolean)
					.join('\n');
			case 'device_code':
				return `Enter code ${event.userCode} at ${event.verificationUri}`;
			case 'progress':
				return event.message;
		}
	}

	const interaction: AuthInteraction = {
		signal: controller.signal,
		prompt(prompt) {
			return new Promise((resolve, reject) => {
				value = '';
				pending = { prompt, resolve, reject };
				prompt.signal?.addEventListener('abort', () => {
					if (pending?.prompt === prompt) pending = undefined;
					reject(prompt.signal?.reason);
				});
			});
		},
		notify(event) {
			lines = [...lines, describe(event)];
		},
	};

	async function run(type: AuthType) {
		stage = 'running';

		try {
			await models.login(provider, type, interaction);
			onclose(
				`${type === 'oauth' ? 'Signed in to' : 'Saved the API key for'} ${name} · stored in ${models.auth_path}. /model picks a model.`,
			);
		} catch (error) {
			if (controller.signal.aborted) return;

			const message =
				error instanceof Error ? error.message : String(error);

			onclose(
				`${name} sign-in failed · ${redact(message, secrets)}`,
				true,
			);
		}
	}

	function choose_provider(option: Choice) {
		provider = option.id;

		if (methods.length === 1) void run(methods[0].type);
		else if (methods.length) stage = 'method';
		else
			onclose(
				`${option.label} takes its credentials from the environment only.`,
				true,
			);
	}

	function answer(text: string) {
		const current = pending;

		if (!current) return;

		if (current.prompt.type === 'secret' && text) secrets.add(text);
		pending = undefined;
		value = '';
		current.resolve(text);
	}

	function cancel() {
		controller.abort(new Error('Cancelled'));
		pending?.reject(new Error('Cancelled'));
		pending = undefined;
		onclose('Sign-in cancelled.');
	}

	// A secret is typed here, not in an input, so it is never drawn.
	let secret = $derived(pending?.prompt.type === 'secret');

	onKeyPress((key) => {
		if (stage !== 'running' || pending?.prompt.type === 'select')
			return;

		if (key.name === 'escape') cancel();
		else if (!secret) return;
		else if (key.name === 'return' || key.name === 'kpenter')
			answer(value.trim());
		else if (key.name === 'backspace') value = value.slice(0, -1);
		else if (
			!key.ctrl &&
			!key.meta &&
			key.sequence.length === 1 &&
			key.sequence >= ' '
		)
			value += key.sequence;
		else return;
		key.preventDefault();
	});

	onPaste((event) => {
		if (!secret) return;
		event.preventDefault();
		value += new TextDecoder()
			.decode(event.bytes)
			.replace(/\s+/g, '');
	});
</script>

{#if stage === 'provider'}
	<CommandPicker
		title="Log in · choose a provider"
		options={providers}
		empty={providers.length ? 'No matches' : 'Loading…'}
		{theme}
		onchoose={choose_provider}
		onclose={() => onclose()}
	/>
{:else if stage === 'method'}
	<CommandPicker
		title={`Log in · ${name}`}
		options={methods.map((m) => ({
			id: m.type,
			label: m.label,
			description: m.type === 'oauth' ? 'Sign in' : 'Paste a key',
		}))}
		{theme}
		onchoose={(option) => void run(option.id as AuthType)}
		onclose={() => onclose()}
	/>
{:else if pending?.prompt.type === 'select'}
	<CommandPicker
		title={pending.prompt.message}
		options={pending.prompt.options.map((o) => ({
			id: o.id,
			label: o.label,
			description: o.description ?? '',
		}))}
		{theme}
		onchoose={(option) => answer(option.id)}
		onclose={cancel}
	/>
{:else}
	<box
		title={` Log in · ${name} `}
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
		{#each lines as line, i (i)}
			<text fg={theme.text} content={line}></text>
		{/each}
		{#if pending}
			<text
				marginTop={1}
				fg={theme.text}
				content={pending.prompt.message}
			></text>
			{#if secret}
				<text
					fg={value ? theme.text : theme.muted}
					content={'› ' +
						(value
							? mask(value)
							: (pending.prompt.placeholder ?? 'paste or type'))}
				></text>
			{:else}
				<input
					focused
					value=""
					placeholder={pending.prompt.placeholder ?? ''}
					textColor={theme.text}
					focusedTextColor={theme.text}
					backgroundColor={theme.background}
					focusedBackgroundColor={theme.background}
					placeholderColor={theme.muted}
					cursorColor={theme.accent}
					onSubmit={(text) => answer(text.trim())}
				/>
			{/if}
		{:else}
			<text fg={theme.muted} content="Waiting…"></text>
		{/if}
		<text
			marginTop={1}
			fg={theme.muted}
			content={pending ? 'Enter submit · Esc cancel' : 'Esc cancel'}
		></text>
	</box>
{/if}

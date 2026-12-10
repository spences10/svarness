<script lang="ts">
	import { server_now } from '@svarness/app/extensions/mcp/commands';
	import type { McpSession } from '@svarness/mcp';
	import type { Theme } from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import { onMount, untrack } from 'svelte';

	let {
		session,
		server,
		open_url,
		theme,
		onclose,
	}: {
		session: McpSession;
		server: string;
		// Best-effort browser opener for the sign-in page.
		open_url: (url: string) => Promise<boolean>;
		theme: Theme;
		onclose: (message?: string, error?: boolean) => void;
	} = $props();

	let url = $state('');

	// Set while the sign-in also takes a pasted address.
	let take_paste = $state.raw<(text: string) => void>();
	const controller = new AbortController();
	const name = untrack(() => server);

	const paste = (signal: AbortSignal) =>
		new Promise<string | undefined>((resolve) => {
			take_paste = resolve;
			signal.addEventListener('abort', () => {
				take_paste = undefined;
				resolve(undefined);
			});
		});

	const done = () =>
		onclose(
			`Signed in · ${server_now(session, name)}. /mcp logout ${name} forgets it.`,
		);

	onMount(() => {
		session
			.sign_in(name, {
				open(link) {
					url = link;
					void open_url(link);
				},
				paste,
				signal: controller.signal,
			})
			.then(done, (error) => {
				if (controller.signal.aborted) return;
				onclose(
					`${name} sign-in failed · ${error instanceof Error ? error.message : String(error)}`,
					true,
				);
			});

		return () => controller.abort();
	});

	onKeyPress((key) => {
		if (key.name !== 'escape') return;
		key.preventDefault();
		controller.abort();
		onclose('Sign-in cancelled.');
	});
</script>

<box
	title={` MCP sign-in · ${name} `}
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
	{#if url}
		<text fg={theme.text} content="Open this page to sign in:"></text>
		<text fg={theme.text} content={url}></text>
		<text
			marginTop={1}
			fg={theme.muted}
			content="If the browser runs on another machine (SSH), paste the address it ends on:"
		></text>
		<input
			focused
			value=""
			placeholder="http://127.0.0.1:…/callback?code=…"
			textColor={theme.text}
			focusedTextColor={theme.text}
			backgroundColor={theme.background}
			focusedBackgroundColor={theme.background}
			placeholderColor={theme.muted}
			cursorColor={theme.accent}
			onSubmit={(text) => {
				if (text.trim()) take_paste?.(text.trim());
			}}
		/>
	{:else}
		<text fg={theme.muted} content="Finding the sign-in page…"></text>
	{/if}
	<text
		marginTop={1}
		fg={theme.muted}
		content={url ? 'Enter submit · Esc cancel' : 'Esc cancel'}
	></text>
</box>

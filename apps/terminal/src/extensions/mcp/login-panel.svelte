<script lang="ts">
	import { server_now } from '@svarness/app/extensions/mcp/commands';
	import type { McpSession } from '@svarness/mcp';
	import { get_primitives } from '@svarness/ui';
	import PickerFrame from '@svarness/ui/picker-frame.svelte';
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

	const { Box, Text, Input } = get_primitives();
	let url = $state('');
	let address = $state('');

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

<PickerFrame title={`MCP sign-in · ${name}`} {theme}>
	{#if url}
		<Text fg={theme.text} content="Open this page to sign in:" />
		<Text wrap fg={theme.text} content={url} />
		<Box marginTop={1}>
			<Text
				wrap
				fg={theme.muted}
				content="If the browser runs on another machine (SSH), paste the address it ends on:"
			/>
			<Input
				focused
				value={address}
				placeholder="http://127.0.0.1:…/callback?code=…"
				fg={theme.text}
				bg={theme.background}
				placeholder_color={theme.muted}
				cursor_color={theme.accent}
				oninput={(value) => (address = value)}
				onsubmit={() => {
					if (address.trim()) take_paste?.(address.trim());
				}}
			/>
		</Box>
	{:else}
		<Text fg={theme.muted} content="Finding the sign-in page…" />
	{/if}
	<Box marginTop={1}>
		<Text
			fg={theme.muted}
			content={url ? 'Enter submit · Esc cancel' : 'Esc cancel'}
		/>
	</Box>
</PickerFrame>

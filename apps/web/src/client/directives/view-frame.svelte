<script lang="ts">
	import type { DirectiveArgs } from '@svarness/directives';
	import type { MarkdownNode } from '@svarness/markdown';
	import { reply_parts } from '@svarness/ui';
	import {
		theme_vars,
		view_not_available_text,
	} from '@svarness/view';
	import { frame_height } from '../../frame/protocol.ts';
	import type { WireChange, WireView } from '../../wire/index.ts';
	import { get_app } from '../context.ts';

	let { node, args }: { node: MarkdownNode; args: DirectiveArgs } =
		$props();

	const parts = reply_parts<WireChange, WireView>();
	const app = get_app();

	// Only the marker the conversation inserted shows the view.
	const view = $derived(
		parts?.owns(node.id) ? parts.view(Number(args.index)) : undefined,
	);

	const hash = $derived(
		view && /^[0-9a-f]{64}$/.test(view.hash) ? view.hash : undefined,
	);

	// The bundle is fetched first so a refused or failed build shows as a
	// warning; the frame then loads the same cached bundle in its document.
	let status = $state<{ hash: string; error?: string }>();

	$effect(() => {
		const current = hash;

		if (!current || view?.error) return;
		let live = true;
		fetch(`/views/${current}.js`)
			.then(async (response) => {
				const error = response.ok
					? undefined
					: (await response.text())
							.trim()
							.split('\n')[0]
							.slice(0, 200) || `HTTP ${response.status}`;

				if (live) status = { hash: current, error };
			})
			.catch(() => {
				if (live)
					status = { hash: current, error: view_not_available_text };
			});

		return () => {
			live = false;
		};
	});

	const ready = $derived(
		!!hash && status?.hash === hash && !status.error,
	);

	let frame = $state<HTMLIFrameElement>();

	// Counts loads, so a new document gets the data again.
	let loads = $state(0);
	let height = $state(0);

	// Data and theme go to the frame after it loads and whenever they change.
	$effect(() => {
		const data = $state.snapshot(view?.data);
		const theme = app.theme?.();
		const target = frame?.contentWindow;

		if (!loads || !target) return;
		target.postMessage(
			{
				type: 'render',
				data,
				theme_vars: theme ? theme_vars(theme) : {},
			},
			// The frame's origin is opaque, so it cannot be named.
			'*',
		);
	});
</script>

<svelte:window
	onmessage={(event) => {
		const next = frame_height(event, frame?.contentWindow);
		if (next !== undefined) height = next;
	}}
/>

{#if view}
	{#if view.error || !hash || status?.error}
		<p class="muted warn">
			⚠ view "{view.name}": {view.error ??
				status?.error ??
				view_not_available_text}
		</p>
	{:else if ready}
		<div class="view-frame">
			<div class="muted">{view.name}</div>
			<iframe
				bind:this={frame}
				title={view.name}
				src="/views/{hash}.html"
				sandbox="allow-scripts"
				referrerpolicy="no-referrer"
				loading="lazy"
				style="height:{height}px"
				onload={() => loads++}
			></iframe>
		</div>
	{/if}
{/if}

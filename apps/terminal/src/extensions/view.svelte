<script lang="ts">
	import { error_text } from '@svarness/core';
	import type {
		ExtensionView,
		ViewAction,
		ViewContext,
	} from '@svarness/domain/harness-api';
	import { get_primitives } from '@svarness/ui';
	import { onKeyPress, onKeyRelease, onResize } from 'opentui-svelte';
	import { flushSync, onMount, untrack } from 'svelte';
	import * as v from 'valibot';
	import { use_dimensions } from '../dimensions.ts';
	import { extension_key } from '../primitives/extension-key.ts';
	import PanelLayer from '../primitives/panel-layer.svelte';
	import ViewTree from '../primitives/view-tree.svelte';
	import type { ViewTab } from '../tab-title.svelte.ts';
	import type {
		ExtensionPanel,
		PanelProps,
		prompt_user,
	} from './extension.ts';
	import { PanelQueue } from './panel-queue.svelte.ts';
	import {
		provide_view_editors,
		type ViewEditor,
	} from './view/editors.ts';
	import { view_frame } from './view/frame.ts';

	let {
		spec,
		tab,
		prompt,
		signal,
		answer,
		theme,
	}: PanelProps & {
		spec: ExtensionView;
		tab: ViewTab;
		prompt: typeof prompt_user;
		signal: AbortSignal;
		answer: () => void;
	} = $props();

	const { Box, Text } = get_primitives();
	const size = use_dimensions();
	const inset = $derived(spec.frame === false ? 0 : 2);
	const lifetime = new AbortController();
	let frame = $state.raw<ReturnType<typeof view_frame>>();
	let selected = $state<string>();
	let overlay = $state.raw<ExtensionPanel>();

	const prompts = new PanelQueue(
		() => overlay,
		(next) => {
			overlay = next;
		},
	);

	let failure = $state<string>();

	const fields = new Map<string, ViewEditor>();

	const context: ViewContext = {
		get composer() {
			if (overlay || failure !== undefined || selected === undefined)
				return;

			return fields.get(selected)?.draft(context.signal);
		},
		get width() {
			return Math.max(1, size.width - inset);
		},
		get height() {
			return Math.max(1, size.height - inset);
		},
		signal: AbortSignal.any([untrack(() => signal), lifetime.signal]),
		get focused() {
			return selected;
		},
		refresh() {
			if (context.signal.aborted || failure !== undefined) return;

			try {
				frame = view_frame(spec.render(context));
				selected = current?.id;
				tab.title = v.parse(v.optional(v.string()), spec.tab_title);
			} catch (cause) {
				failure = error_text(cause);
			}
		},
		focus(id) {
			if (!context.signal.aborted) selected = id;
		},
		panel(request, cancel) {
			const active = cancel
				? AbortSignal.any([context.signal, cancel])
				: context.signal;

			return prompt(prompts.open, request, active);
		},
		close() {
			if (context.signal.aborted) return;
			lifetime.abort();
			answer();
		},
	};

	provide_view_editors({ fields, signal: context.signal });

	const controls = $derived(frame?.controls ?? []);

	const current = $derived.by(() => {
		const target =
			selected === undefined
				? undefined
				: (frame?.collapsed.get(selected) ?? selected);

		return controls.find((item) => item.id === target) ?? controls[0];
	});

	onMount(() => {
		if (context.signal.aborted) return;
		let cleanup: void | (() => void);

		try {
			cleanup = spec.mount?.(context);
			context.refresh();
		} catch (cause) {
			failure = error_text(cause);
		}

		return () => {
			lifetime.abort();

			try {
				cleanup?.();
			} catch (cause) {
				console.error(cause);
			}
		};
	});

	async function interact(action: ViewAction) {
		if (context.signal.aborted) return;

		try {
			const result = action();
			context.refresh();

			if (result instanceof Promise) {
				await result;
				context.refresh();
			}
		} catch (cause) {
			if (!context.signal.aborted) failure = error_text(cause);
		}
	}

	function key(event: Parameters<typeof extension_key>[0]) {
		if (overlay || event.defaultPrevented || context.signal.aborted)
			return;
		const input = extension_key(event);

		// The file picker's advertised preview key takes precedence over view navigation.
		if (
			input.ctrl &&
			input.name === 'g' &&
			current &&
			fields.get(current.id)?.file_picker()
		)
			return;

		if (failure === undefined && spec.on_key) {
			try {
				if (spec.on_key(input, context) || context.signal.aborted) {
					context.refresh();
					event.preventDefault();

					return;
				}
			} catch (cause) {
				failure = error_text(cause);
				event.preventDefault();

				return;
			}
		}

		if (failure === undefined && current?.node.type === 'composer') {
			const handled = fields.get(current.id)?.key(input);

			if (handled === 'picker') return;

			if (handled) {
				event.preventDefault();

				return;
			}
		}

		if (input.kind === 'release') return;

		if (input.name === 'escape') context.close();
		else if (failure !== undefined || !current) return;
		else if (input.name === 'tab') {
			const next = controls.indexOf(current) + (input.shift ? -1 : 1);
			// A following key in the same input batch belongs to the new field.
			flushSync(() =>
				context.focus(
					controls[(next + controls.length) % controls.length].id,
				),
			);
		} else if (
			current.press &&
			['return', 'kpenter', 'space'].includes(input.name)
		) {
			void interact(current.press);
		} else return;
		event.preventDefault();
	}

	onResize(context.refresh);

	onKeyPress(key);

	onKeyRelease(key);
</script>

<Box
	width="100%"
	height="100%"
	{...spec.frame === false
		? {}
		: {
				border: true,
				rounded: true,
				title: ' ' + spec.title + '   Esc close ',
				titleColor: theme.accent,
				borderColor: theme.border,
			}}
	backgroundColor={theme.surface}
	overflow="hidden"
>
	{#if failure !== undefined}
		<Text fg={theme.danger} wrap content={failure} />
	{:else}
		<svelte:boundary
			onerror={(cause) => {
				failure = error_text(cause);
			}}
		>
			{#if frame}
				{#key frame.root.id}
					<ViewTree
						item={frame.root}
						{theme}
						focused={overlay ? undefined : current?.id}
						focus={context.focus}
						{interact}
					/>
				{/key}
			{/if}
		</svelte:boundary>
	{/if}
</Box>

{#if overlay}
	<PanelLayer>
		{#key overlay}
			<overlay.component
				{...overlay.props}
				{theme}
				onclose={() => prompts.next()}
			/>
		{/key}
	</PanelLayer>
{/if}

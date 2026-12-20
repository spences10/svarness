<script lang="ts">
	import { scroll_options } from '@svarness/app/scroll-bar';
	import type { ViewAction } from '@svarness/domain/harness-api';
	import { MarkdownDocument } from '@svarness/markdown';
	import type { Theme } from '@svarness/presentation';
	import { get_primitives } from '@svarness/ui';
	import Code from '@svarness/ui/code.svelte';
	import Markdown from '@svarness/ui/markdown.svelte';
	import {
		MouseButton,
		ScrollBoxRenderable,
		type MouseEvent,
		type Renderable,
	} from 'opentui-svelte/core';
	import type { ViewItem } from '../extensions/view-frame.ts';
	import ViewTree from './view-tree.svelte';

	let {
		item,
		theme,
		focused,
		focus,
		interact,
	}: {
		item: ViewItem;
		theme: Theme;
		focused?: string;
		focus: (id: string) => void;
		interact: (action: ViewAction) => Promise<void>;
	} = $props();

	const { Text, Box, Input } = get_primitives();
	const node = $derived(item.node);
	const active = $derived(item.id === focused);

	const layout = $derived({
		width: node.width,
		height: node.height,
		flexGrow: node.grow,
		flexShrink: node.grow || node.type === 'scroll' ? 1 : 0,
	});

	let draft = $state('');

	function select(event: MouseEvent) {
		if (event.button !== MouseButton.LEFT) return;
		event.stopPropagation();
		focus(item.id);

		if (node.type === 'button') {
			event.preventDefault();
			void interact(node.on_press);
		}
	}

	function reveal({ renderable }: { renderable: Renderable }) {
		if (!active) return;

		for (
			let parent = renderable.parent;
			parent;
			parent = parent.parent
		)
			if (parent instanceof ScrollBoxRenderable)
				parent.scrollChildIntoView(renderable);
	}
</script>

{#snippet children()}
	{#each item.children as child (child.id)}
		<ViewTree item={child} {theme} {focused} {focus} {interact} />
	{/each}
{/snippet}

{#if node.type === 'scroll'}
	<scrollbox
		{...layout}
		scrollX={false}
		focused={active}
		onMouseDown={select}
		scrollbarOptions={scroll_options(theme)}
	>
		{@render children()}
	</scrollbox>
{:else if node.type === 'row' || node.type === 'column' || node.type === 'box'}
	<Box
		{...layout}
		flexDirection={node.type === 'row' ? 'row' : 'column'}
		gap={node.gap}
		padding={node.padding}
		border={node.border}
		borderColor={theme.border}
		overflow="hidden"
	>
		{@render children()}
	</Box>
{:else if node.type === 'divider'}
	<Box {...layout} border={['top']} borderColor={theme.border} />
{:else if node.type === 'button' || node.type === 'input'}
	<box {...layout} onMouseDown={select} {@attach reveal}>
		{#if node.type === 'button'}
			<Text
				fg={active ? theme.accent : theme.text}
				bold={active}
				content={(active ? '› ' : '  ') + node.label}
			/>
		{:else}
			{@const field = node}
			<Input
				focused={active}
				value={field.value ?? draft}
				placeholder={field.placeholder}
				fg={theme.text}
				bg={theme.background}
				placeholder_color={theme.muted}
				cursor_color={theme.accent}
				oninput={(value) => {
					draft = value;
					// OpenTUI also emits input when applying the rendered value.
					if (field.on_input && value !== field.value)
						void interact(() => field.on_input?.(value));
				}}
				onsubmit={() =>
					void interact(() =>
						field.on_submit?.(field.value ?? draft),
					)}
			/>
		{/if}
	</box>
{:else}
	<Box {...layout}>
		{#if node.type === 'text'}
			<Text
				fg={theme[node.tone ?? 'text']}
				pre
				wrap
				bold={node.bold}
				content={node.content}
			/>
		{:else if node.type === 'code'}
			<Code code={node.content} info={node.language} {theme} />
		{:else if node.type === 'markdown'}
			{@const doc = MarkdownDocument.parse(node.content)}
			<Markdown node={doc.root} {theme} />
		{/if}
	</Box>
{/if}

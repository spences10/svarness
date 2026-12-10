<script lang="ts">
	import {
		unknown_directive_text,
		wrong_directive_kind_text,
	} from '@svarness/view';
	import { find_spec, validate } from '@svarness/directives';
	import { set_primitives } from '@svarness/ui';
	import type { MarkdownNode } from '@svarness/markdown';
	import Markdown from '../transcript/markdown.svelte';
	import type { Theme } from '@svarness/view';
	import { terminal_primitives } from '../primitives/index.ts';
	import { component_for } from './registry.ts';

	let {
		node,
		theme,
		streaming = false,
	}: {
		node: MarkdownNode;
		theme: Theme;
		streaming?: boolean;
	} = $props();

	set_primitives(terminal_primitives());

	const name = $derived(String(node.attrs.name ?? ''));
	const spec = $derived(find_spec(name));
	const container = $derived(node.kind === 'directive_container');

	const checked = $derived.by(() => {
		if (!spec)
			return { ok: false, error: unknown_directive_text } as const;

		if (spec.kind !== (container ? 'container' : 'leaf')) {
			const marker = spec.kind === 'leaf' ? '::' : ':::';

			return {
				ok: false,
				error: wrong_directive_kind_text(spec.kind, marker, name),
			} as const;
		}

		return validate(
			name,
			node.attrs.args as Record<string, unknown> | undefined,
		);
	});

	const Component = $derived(component_for(name));
</script>

{#if checked.ok && Component}
	<Component
		{node}
		args={checked.ok ? checked.args : {}}
		{theme}
		{streaming}
	/>
{:else if !spec?.internal}
	<text flexShrink={0} fg={theme.muted} wrapMode="word"
		>{'⚠ ::' +
			name +
			': ' +
			(checked.ok ? 'no component' : checked.error)}</text
	>
	{#if container}
		<Markdown {node} {theme} {streaming} />
	{/if}
{/if}

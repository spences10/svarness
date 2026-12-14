<script lang="ts">
	import { preview_path } from '@svarness/app/transcript/link-href';
	import { MarkdownDocument } from '@svarness/markdown';
	import { path_language } from '@svarness/presentation';
	import {
		directive_data,
		get_primitives,
		set_directive_data,
	} from '@svarness/ui';
	import Markdown from '@svarness/ui/markdown.svelte';
	import { onKeyPress } from 'opentui-svelte';
	import type { PanelProps } from '../extensions/extension.ts';
	import SidePanel from '../primitives/side-panel.svelte';
	import SourceText from '../primitives/source-text.svelte';

	let {
		href,
		read,
		theme,
		onclose,
	}: PanelProps & {
		href: string;
		read: (path: string) => Promise<string>;
	} = $props();

	const { Text } = get_primitives();

	// Files are documents, not replies with access to session data.
	set_directive_data({ badge_style: directive_data().badge_style });

	const language = $derived(path_language(href.split(/[?#]/, 1)[0]));
	const markdown = $derived(language === 'markdown');
	let source = $state(false);
	const toggle = $derived(source ? 'Tab render' : 'Tab source');

	onKeyPress((key) => {
		// Esc can already have closed the panel and cleared its props.
		if (key.name !== 'tab' || !markdown) return;
		source = !source;
		key.preventDefault();
	});

	const preview = $derived(
		preview_path(href).then(async ({ file, label }) => ({
			label,
			text: await read(file),
		})),
	);
</script>

<SidePanel
	{theme}
	{onclose}
	title="File preview"
	footer={`Read only · ${markdown ? toggle : 'PgUp/PgDn'} · Esc close`}
>
	{#snippet children(width)}
		{#await preview}
			<Text fg={theme.muted} content="Reading file…" />
		{:then file}
			<Text fg={theme.accent} content={file.label} />
			{#if !file.text}
				<Text fg={theme.muted} content="(empty file)" />
			{:else if markdown && !source}
				{@const doc = MarkdownDocument.parse(file.text)}
				<Markdown node={doc.root} {theme} {width} />
			{:else}
				<SourceText text={file.text} {language} {theme} />
			{/if}
		{:catch error}
			<Text
				fg={theme.danger}
				content={error instanceof Error
					? error.message
					: 'File preview unavailable.'}
			/>
		{/await}
	{/snippet}
</SidePanel>

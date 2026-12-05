<script lang="ts">
	import type { Harness, Proposal } from '@sth/core';
	import { onKeyPress } from 'opentui-svelte';
	import {
		MouseButton,
		type ScrollBoxRenderable,
		type TextareaRenderable,
	} from 'opentui-svelte/core';
	import CommandPicker from './CommandPicker.svelte';
	import { review_commands, type Choice } from './commands';
	import { preview } from './preview';
	import type { Theme } from './theme';

	let {
		proposal,
		harness,
		theme,
		active = true,
	}: {
		proposal: Proposal;
		harness: Pick<Harness, 'approve' | 'decline'>;
		theme: Theme;
		active?: boolean;
	} = $props();
	let replacement = $derived(proposal.after);
	let lines = $derived(
		preview(proposal.before, replacement).split('\n'),
	);
	let editing = $state(false);
	let choosing = $state(false);
	let editor: TextareaRenderable;
	let scroll: ScrollBoxRenderable;

	function line_color(line: string) {
		if (line.startsWith('+ ')) return theme.success;
		if (line.startsWith('- ')) return theme.danger;
		if (line.startsWith('@@')) return theme.accent;
		if (line.startsWith('\\')) return theme.warning;
		return theme.text;
	}
	function toggle_editor() {
		if (editing) replacement = editor.plainText;
		editing = !editing;
	}
	function accept() {
		void harness.approve(
			replacement === proposal.after ? undefined : replacement,
		);
	}
	function choose(option: Choice) {
		choosing = false;
		if (option.id === 'amend') toggle_editor();
		else if (option.id === 'approve') accept();
		else if (option.id === 'decline') harness.decline();
	}
	onKeyPress((key) => {
		if (!active || choosing) return;
		if (!editing && key.sequence === '/') choosing = true;
		else if (
			key.name === 'f2' ||
			(editing &&
				key.ctrl &&
				(key.name === 'return' || key.name === 'kpenter'))
		)
			toggle_editor();
		else if (editing && key.name === 'escape') editing = false;
		else if (!editing && key.name === 'f3') accept();
		else if (!editing && key.name === 'f4') harness.decline();
		else if (!editing && key.name === 'pageup')
			scroll.scrollBy(-1, 'viewport');
		else if (!editing && key.name === 'pagedown')
			scroll.scrollBy(1, 'viewport');
		else return;
		key.preventDefault();
	});
</script>

{#snippet action(label: string, color: string, fn: () => void)}
	<text
		fg={color}
		onMouseDown={(e) => {
			if (active && e.button === MouseButton.LEFT) fn();
		}}>{label}</text
	>
{/snippet}

<text fg={theme.warning} flexShrink={0}
	>{proposal.kind === 'create' ? 'Create file' : 'Review'} · {proposal.path}</text
>
<text fg={theme.text} flexShrink={0} content={proposal.summary}
></text>
{#if editing}
	<box
		border
		borderColor={theme.accent}
		titleColor={theme.accent}
		backgroundColor={theme.surface}
		title="Full replacement"
		flexGrow={1}
		minHeight={1}
	>
		<textarea
			focused={active}
			flexGrow={1}
			initialValue={replacement}
			backgroundColor={theme.surface}
			focusedBackgroundColor={theme.surface}
			textColor={theme.text}
			focusedTextColor={theme.text}
			cursorColor={theme.accent}
			selectionBg={theme.accent}
			selectionFg={theme.background}
			keyBindings={[{ name: 'a', ctrl: true, action: 'select-all' }]}
			{@attach (el) => {
				editor = el.renderable;
			}}></textarea>
	</box>
	<box flexDirection="row" flexWrap="wrap" gap={1} flexShrink={0}>
		{@render action(
			'[Ctrl+Enter/F2 Preview edits]',
			theme.accent,
			toggle_editor,
		)}
		{@render action('[Esc Cancel edits]', theme.warning, () => {
			editing = false;
		})}
		<text fg={theme.muted}>Ctrl+A select all</text>
	</box>
{:else if choosing && active}
	<CommandPicker
		title="Review actions"
		options={review_commands}
		{theme}
		onchoose={choose}
		onclose={() => {
			choosing = false;
		}}
	/>
{:else}
	<scrollbox
		backgroundColor={theme.surface}
		flexGrow={1}
		minHeight={1}
		flexBasis={0}
		{@attach (el) => {
			scroll = el.renderable;
		}}
	>
		<text whiteSpace="pre"
			>{#each lines as line, row (row)}<span fg={line_color(line)}
					>{line}{row + 1 < lines.length ? '\n' : ''}</span
				>{/each}</text
		>
	</scrollbox>
	<box flexDirection="row" flexWrap="wrap" gap={1} flexShrink={0}>
		{@render action('[/ Actions]', theme.accent, () => {
			choosing = true;
		})}
		{@render action('[F2 Edit]', theme.accent, toggle_editor)}
		{@render action('[F3 Accept]', theme.success, accept)}
		{@render action('[F4 Decline]', theme.danger, () =>
			harness.decline(),
		)}
	</box>
{/if}

<script lang="ts">
	import { onKeyPress } from 'opentui-svelte';
	import { MouseButton } from 'opentui-svelte/core';
	import {
		fields,
		type Field,
		type Settings,
	} from './settings.svelte';
	import type { Theme } from '@svarness/view';

	let {
		settings,
		theme,
		onchange,
		onclose,
	}: {
		settings: Settings;
		theme: Theme;
		// Called after a value is saved, e.g. to apply it to the session.
		onchange?: (key: Field['key']) => void;
		onclose: () => void;
	} = $props();

	let selected = $state(0);
	let editing = $state(false);
	let error = $state('');
	let field = $derived(fields[selected]);
	const label_width =
		Math.max(...fields.map((f) => f.label.length)) + 2;

	function display(f: Field) {
		const value = settings.get(f.key);
		if (f.kind === 'text') return value || f.placeholder;
		return f.options.find((o) => o.value === value)?.label ?? value;
	}
	function save(key: Field['key'], value: string) {
		try {
			settings.set(key, value);
			error = '';
			onchange?.(key);
			return true;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
			return false;
		}
	}
	function cycle(step: number) {
		if (field.kind !== 'choice') return;
		const { options } = field;
		const at = options.findIndex(
			(o) => o.value === settings.get(field.key),
		);
		const next =
			options[(at + step + options.length) % options.length];
		save(field.key, next.value);
	}
	function activate(index: number) {
		selected = index;
		if (field.kind === 'text') editing = true;
		else cycle(1);
	}

	onKeyPress((key) => {
		if (editing) {
			if (key.name !== 'escape') return;
			editing = false;
			error = '';
		} else if (key.name === 'escape') onclose();
		else if (key.name === 'up' || (key.name === 'tab' && key.shift))
			selected = (selected - 1 + fields.length) % fields.length;
		else if (key.name === 'down' || key.name === 'tab')
			selected = (selected + 1) % fields.length;
		else if (key.name === 'left') cycle(-1);
		else if (key.name === 'right') cycle(1);
		else if (key.name === 'return' || key.name === 'space')
			activate(selected);
		else return;
		key.preventDefault();
	});
</script>

<box
	title=" Settings "
	titleColor={theme.accent}
	border
	borderStyle="rounded"
	borderColor={theme.accent}
	backgroundColor={theme.surface}
	paddingX={2}
	paddingY={1}
	width={64}
	flexShrink={0}
>
	{#each fields as f, i (f.key)}
		{@const active = i === selected}
		<box
			flexDirection="row"
			height={1}
			backgroundColor={active ? theme.background : theme.surface}
			onMouseDown={(e) => {
				if (e.button === MouseButton.LEFT) activate(i);
			}}
		>
			<box width={label_width + 2} flexShrink={0}>
				<text
					fg={active ? theme.accent : theme.muted}
					content={(active ? '› ' : '  ') + f.label}
				></text>
			</box>
			{#if active && editing && f.kind === 'text'}
				<box width={2} flexShrink={0}
					><text fg={theme.accent} content="›"></text></box
				>
				<input
					flexGrow={1}
					value={settings.get(f.key)}
					{@attach (el) => {
						el.renderable.focus();
					}}
					placeholder={f.placeholder}
					textColor={theme.text}
					focusedTextColor={theme.text}
					backgroundColor={theme.background}
					focusedBackgroundColor={theme.background}
					placeholderColor={theme.muted}
					cursorColor={theme.accent}
					onSubmit={(value) => {
						if (save(f.key, value.trim())) editing = false;
					}}
				/>
			{:else if f.kind === 'choice'}
				<box width={2} flexShrink={0}
					><text fg={theme.accent} content={active ? '‹' : ''}
					></text></box
				>
				<text
					fg={f.key === 'edit_mode'
						? settings.edit_mode === 'auto'
							? theme.success
							: theme.warning
						: active
							? theme.text
							: theme.muted}
					content={display(f)}
				></text>
				{#if active}<text fg={theme.accent} content=" ›"></text>{/if}
			{:else}
				<box width={2} flexShrink={0}></box>
				<text
					fg={settings.get(f.key) ? theme.text : theme.muted}
					content={display(f)}
				></text>
			{/if}
		</box>
	{/each}
	<text marginTop={1} fg={theme.muted} content={field.hint}></text>
	{#if error}<text fg={theme.danger} content={error}></text>{/if}
	<text marginTop={1} fg={theme.muted}
		>{editing
			? 'Enter save · Esc cancel'
			: field.kind === 'text'
				? '↑↓ move · Enter edit · Esc close'
				: '↑↓ move · ←→ change · Esc close'}</text
	>
</box>

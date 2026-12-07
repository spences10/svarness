<script lang="ts">
	import { onKeyPress } from 'opentui-svelte';
	import { MouseButton } from 'opentui-svelte/core';
	import { use_dimensions } from './dimensions';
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
		onpick,
		onclose,
		initial,
	}: {
		settings: Settings;
		theme: Theme;
		// Called after a value is saved, e.g. to apply it to the session.
		onchange?: (key: Field['key']) => void;
		// Opens the list for a provider or model field.
		onpick?: (key: 'provider' | 'model') => void;
		onclose: () => void;
		// The field selected when the panel opens.
		initial?: Field['key'];
	} = $props();

	// Model fields need the catalogue; thinking only for models that reason.
	let shown = $derived(
		fields.filter((f) =>
			f.kind === 'pick'
				? !!settings.catalog
				: f.key !== 'thinking' || settings.choices(f).length > 0,
		),
	);

	const start = () =>
		Math.max(
			0,
			shown.findIndex((f) => f.key === initial),
		);

	const dimensions = use_dimensions();
	let selected = $state(start());
	let editing = $state(false);
	let error = $state('');
	let field = $derived(shown[Math.min(selected, shown.length - 1)]);

	// Rows left for fields: the terminal less the border, padding, the
	// longest field hint (wrapped to the panel width), the key hint, their
	// gaps and one line for an error. Reserved for the longest hint so the
	// window does not jump as the selection moves.
	const hint_room = 56;

	const hint_lines = Math.max(
		...fields.map((f) => Math.ceil(f.hint.length / hint_room)),
	);

	let count = $derived(
		Math.max(3, dimensions.height - (hint_lines + 7)),
	);

	// The window follows the selection so the title and hints stay on screen.
	let first = $derived(
		Math.max(
			0,
			Math.min(
				Math.min(selected, shown.length - 1) - count + 1,
				shown.length - count,
			),
		),
	);

	let visible = $derived(shown.slice(first, first + count));

	const label_width =
		Math.max(...fields.map((f) => f.label.length)) + 2;

	function choice_color(f: Field, active: boolean) {
		if (f.key === 'edit_mode')
			return settings.edit_mode === 'auto'
				? theme.success
				: theme.warning;

		return active ? theme.text : theme.muted;
	}

	function hint(field: Field) {
		if (editing) return 'Enter save · Esc cancel';

		return field.kind === 'text'
			? '↑↓ move · Enter edit · Esc close'
			: '↑↓ move · ←→ change · Esc close';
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
		const options = settings.choices(field);

		if (!options.length) return;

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
		else if (field.kind === 'pick') onpick?.(field.key);
		else cycle(1);
	}

	onKeyPress((key) => {
		if (editing) {
			if (key.name !== 'escape') return;
			editing = false;
			error = '';
		} else if (key.name === 'escape') onclose();
		else if (key.name === 'up' || (key.name === 'tab' && key.shift))
			selected = (selected - 1 + shown.length) % shown.length;
		else if (key.name === 'down' || key.name === 'tab')
			selected = (selected + 1) % shown.length;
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
	{#each visible as f, n (f.key)}
		{@const i = first + n}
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
				<text fg={choice_color(f, active)} content={settings.shown(f)}
				></text>
				{#if active}<text fg={theme.accent} content=" ›"></text>{/if}
			{:else}
				<box width={2} flexShrink={0}></box>
				<text
					fg={settings.get(f.key) ? theme.text : theme.muted}
					content={settings.shown(f)}
				></text>
			{/if}
		</box>
	{/each}
	<text marginTop={1} fg={theme.muted} content={field.hint}></text>
	{#if error}<text fg={theme.danger} content={error}></text>{/if}
	<text marginTop={1} fg={theme.muted}>{hint(field)}</text>
</box>

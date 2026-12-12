<script lang="ts">
	import {
		mcp_row,
		no_servers,
	} from '@svarness/app/settings/mcp-fields';
	import {
		initial_section,
		settings_key_hint,
		settings_label_width,
		settings_rows,
		type SectionRow,
		type SettingsRow,
		type SettingsSection,
	} from '@svarness/app/settings/rows';
	import {
		sandbox_fields,
		sandbox_row,
		sandbox_settings,
	} from '@svarness/app/settings/sandbox-fields';
	import {
		section_of,
		settings_sections,
	} from '@svarness/app/settings/sections';
	import {
		fields,
		type Field,
		type Settings,
	} from '@svarness/app/settings/settings.svelte';
	import { row_hint } from '@svarness/app/settings/storage-fields';
	import { read_role, role_path } from '@svarness/model';
	import { image_report } from '@svarness/sandbox';
	import { set_primitives } from '@svarness/ui';
	import PickerFrame from '@svarness/ui/picker-frame.svelte';
	import { type Theme } from '@svarness/view';
	import { onKeyPress } from 'opentui-svelte';
	import { onDestroy } from 'svelte';
	import { use_dimensions } from '../dimensions.ts';
	import { terminal_primitives } from '../primitives/index.ts';
	import RoleEditor from '../role-editor.svelte';
	import Row from './row.svelte';

	let {
		settings,
		theme,
		onpick,
		onclose,
		initial,
	}: {
		settings: Settings;
		theme: Theme;
		// Opens the list for a provider or model field.
		onpick?: (key: 'provider' | 'model') => void;
		onclose: () => void;
		// The field selected when the panel opens.
		initial?: Field['key'];
	} = $props();

	// A row asked for by key shows even when its section was folded.
	function start_section() {
		const opened = section_of(initial);
		const start = initial_section(initial);

		if (opened && !start) settings.folds.set(opened.id, false);

		return start;
	}

	let section = $state<SettingsSection>(start_section());

	// What is typed to filter the rows by label, as the command picker does.
	let filter = $state('');
	let search = $derived(filter.trim().toLowerCase());

	let shown: readonly SettingsRow[] = $derived(
		settings_rows(settings, section, search),
	);

	const start = () =>
		Math.max(
			0,
			shown.findIndex((f) => f.key === initial),
		);

	// What the probes found per listed image, for the Sandbox panel.
	let images = $derived(
		section === 'sandbox' && settings.sandbox
			? [
					...(settings.sandbox.probes.running
						? ['Probing now…']
						: []),
					...image_report(
						sandbox_settings(settings).images,
						settings.sandbox.probes.results,
					),
				]
			: [],
	);

	const { Box, Input } = set_primitives(terminal_primitives());
	const dimensions = use_dimensions();
	let selected = $state(start());

	// Where the Sandbox row was, to return to it.
	let outer = 0;
	let role = $state<{ path: string; contents?: string }>();
	let editing = $state(false);
	let error = $state('');
	let notice = $state('');

	// Undefined when nothing matches the filter, or the MCP panel has no
	// servers.
	let field: SettingsRow | undefined = $derived(
		shown[Math.min(selected, shown.length - 1)],
	);

	// Reserve the longest hint so moving the selection doesn't shift the panel.
	const width = $derived(Math.min(64, dimensions.width));
	const room = $derived(Math.max(1, width - 6)); // border and padding

	const longest = Math.max(
		...[...fields, sandbox_row, mcp_row, ...settings_sections].map(
			(f) => row_hint(f, settings.database).length,
		),
	);

	const hint_lines = $derived(Math.ceil(longest / room));

	let image_rows = $derived(
		images.reduce(
			(sum, line) => sum + Math.ceil(line.length / room),
			0,
		),
	);

	let count = $derived(
		Math.max(3, dimensions.height - (hint_lines + 8 + image_rows)),
	);

	// The window follows the selection so the title and hints stay on
	// screen. On the heading of an unfolded section it reaches down to the
	// section's rows as well, as far as the heading stays in it.
	let first = $derived.by(() => {
		const at = Math.min(selected, shown.length - 1);

		const rows =
			field?.kind === 'heading' && !settings.folds.has(field.id)
				? Math.min(field.count, count - 1)
				: 0;

		return Math.max(
			0,
			Math.min(at + rows - count + 1, shown.length - count),
		);
	});

	let visible = $derived(shown.slice(first, first + count));

	// Rows kept for the list whatever shows in it: every heading and the
	// largest section, since one section is open at a time. The panel is in
	// the middle of the screen, so a list that changed height would move
	// the whole panel.
	let reserved = $derived.by(() => {
		const heads = settings_rows(settings, undefined, '').flatMap(
			(r) => (r.kind === 'heading' ? [r.count] : []),
		);

		return Math.min(count, heads.length + Math.max(0, ...heads));
	});

	const label_width = $derived(settings_label_width(room));

	function enter(group: NonNullable<SettingsSection>) {
		outer = filter ? 0 : selected;
		filter = '';
		section = group;
		selected = 0;
	}

	function leave() {
		section = undefined;
		selected = outer;
		error = '';
	}

	function move(step: number) {
		if (shown.length)
			selected = (selected + step + shown.length) % shown.length;
	}

	function save(key: Field['key'], value: string) {
		try {
			settings.set(key, value);
			error = '';

			if (sandbox_fields.some((f) => f.key === key))
				settings.sandbox?.probes.soon();

			return true;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);

			return false;
		}
	}

	// The row with this key stays the selected one while rows above it
	// come and go.
	function stay(key: string) {
		const at = shown.findIndex((r) => r.key === key);

		if (at >= 0) selected = at;
	}

	let unfolding: ReturnType<typeof setInterval> | undefined;

	// Folds or unfolds a section, a row every few milliseconds.
	function turn(head: SectionRow, folded: boolean) {
		const sizes = new Map(
			shown.flatMap((r) =>
				r.kind === 'heading' ? [[r.id, r.count] as const] : [],
			),
		);

		settings.folds.turn(head.id, folded, (id) => sizes.get(id) ?? 0);
		stay(head.key);
		clearInterval(unfolding);

		unfolding = setInterval(() => {
			const key = field?.key;

			if (!settings.folds.step()) clearInterval(unfolding);

			if (key) stay(key);
		}, 20);
	}

	onDestroy(() => {
		clearInterval(unfolding);
		settings.folds.settle();
	});

	// Moves the selection to the heading of the next or previous section.
	function jump(step: 1 | -1) {
		if (section || search) return;

		const heads = shown.flatMap((r, i) =>
			r.kind === 'heading' ? [i] : [],
		);

		const to =
			step > 0
				? (heads.find((i) => i > selected) ?? heads[0])
				: (heads.findLast((i) => i < selected) ?? heads.at(-1));

		if (to !== undefined) selected = to;
	}

	function cycle(step: number) {
		if (field?.kind === 'heading') return turn(field, step < 0);

		if (field?.kind === 'server')
			void settings.mcp?.toggle(field.label);

		if (field?.kind !== 'choice') return;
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

		if (!field) return;

		if (field.kind === 'heading')
			turn(field, !settings.folds.has(field.id));
		else if (field.kind === 'file' || field.kind === 'action') {
			try {
				error = '';
				notice = '';

				if (field.kind === 'action')
					notice = settings.session_model.save_default();
				else {
					const path = role_path();
					role = { path, contents: read_role(path) };
				}
			} catch (e) {
				error = e instanceof Error ? e.message : String(e);
			}
		} else if (field.kind === 'group') enter(field.key);
		else if (field.kind === 'server') cycle(1);
		else if (field.kind === 'text') editing = true;
		else if (field.kind === 'pick') onpick?.(field.key);
		else cycle(1);
	}

	onKeyPress((key) => {
		if (role) return;

		if (editing) {
			if (key.name !== 'escape') return;
			editing = false;
			error = '';
		} else if (key.name === 'escape') {
			if (filter) filter = '';
			else if (section) leave();
			else onclose();
		} else if (key.name === 'up' || (key.name === 'tab' && key.shift))
			move(-1);
		else if (key.name === 'down' || key.name === 'tab') move(1);
		else if (key.name === 'pageup') jump(-1);
		else if (key.name === 'pagedown') jump(1);
		else if (key.name === 'left') cycle(-1);
		else if (key.name === 'right') cycle(1);
		else if (
			key.name === 'return' ||
			(key.name === 'space' && !filter)
		)
			activate(selected);
		else return;
		key.preventDefault();
	});
</script>

{#if role}
	<RoleEditor {...role} {theme} onclose={() => (role = undefined)} />
{:else}
	<PickerFrame
		title={{
			sandbox: 'Settings · Sandbox',
			mcp: 'Settings · MCP servers',
			none: 'Settings',
		}[section ?? 'none']}
		{theme}
		{width}
		footer={settings_key_hint(field, { editing, filter, section })}
	>
		<Input
			focused={!editing}
			value={filter}
			placeholder="Type to filter…"
			oninput={(value) => {
				filter = value;
				selected = 0;
			}}
			fg={theme.text}
			bg={theme.surface}
			placeholder_color={theme.muted}
			cursor_color={theme.accent}
		/>
		{#each visible as f, n (f.key)}
			{@const i = first + n}
			{@const active = i === selected}
			<Box
				flexDirection="row"
				height={1}
				backgroundColor={active ? theme.background : theme.surface}
				onclick={() => activate(i)}
			>
				<Row
					{f}
					{active}
					{editing}
					{settings}
					{theme}
					{label_width}
					onsave={(key, value) => {
						if (save(key, value)) editing = false;
					}}
				/>
			</Box>
		{/each}
		<text
			marginTop={1 + Math.max(0, reserved - visible.length)}
			minHeight={Math.min(hint_lines, 3)}
			fg={theme.muted}
			content={(field?.kind === 'action' && notice) ||
				(field && row_hint(field, settings.database)) ||
				(search ? 'No matches' : no_servers)}
		></text>
		{#each images as line (line)}
			<text fg={theme.muted} content={line}></text>
		{/each}
		{#if error}<text fg={theme.danger} content={error}></text>{/if}
		{#if section === 'mcp' && settings.mcp?.error}<text
				fg={theme.danger}
				content={settings.mcp.error}
			></text>{/if}
	</PickerFrame>
{/if}

<script lang="ts">
	import RoleEditor from './role-editor.svelte';
	import Row from './settings-row.svelte';
	import { read_role, role_path } from '@svarness/model';
	import { onKeyPress } from 'opentui-svelte';
	import { MouseButton } from 'opentui-svelte/core';
	import { use_dimensions } from './dimensions';
	import { mcp_row, no_servers } from './mcp-fields';
	import {
		sandbox_fields,
		sandbox_row,
		sandbox_settings,
	} from './sandbox-fields';
	import { section_of, settings_sections } from './settings-sections';
	import {
		initial_section,
		settings_key_hint,
		settings_rows,
		type SettingsRow,
		type SettingsSection,
	} from './settings-rows';
	import {
		fields,
		type Field,
		type Settings,
	} from './settings.svelte';
	import { image_report } from '@svarness/sandbox';
	import { approval_title, type Theme } from '@svarness/view';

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
		onclose: (show_review?: boolean) => void;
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

	const dimensions = use_dimensions();
	let selected = $state(start());

	// Where the Sandbox row was, to return to it.
	let outer = 0;
	let role = $state<{ path: string; contents?: string }>();
	let editing = $state(false);
	let error = $state('');

	// Undefined when nothing matches the filter, or the MCP panel has no
	// servers.
	let field: SettingsRow | undefined = $derived(
		shown[Math.min(selected, shown.length - 1)],
	);

	// Rows left for fields: the terminal less the border, padding, the
	// filter line, the longest field hint (wrapped to the panel width), the
	// key hint, their gaps and one line for an error. Reserved for the longest hint so the
	// window does not jump as the selection moves.
	const hint_room = 56;

	const hint_lines = Math.max(
		...[...fields, sandbox_row, mcp_row, ...settings_sections].map(
			(f) => Math.ceil(f.hint.length / hint_room),
		),
	);

	let image_rows = $derived(
		images.reduce(
			(sum, line) => sum + Math.ceil(line.length / hint_room),
			0,
		),
	);

	let count = $derived(
		Math.max(3, dimensions.height - (hint_lines + 8 + image_rows)),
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
		Math.max(
			...fields.map((f) => f.label.length),
			...settings_sections.map((s) => s.title.length + 2),
		) + 2;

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
			onchange?.(key);

			if (sandbox_fields.some((f) => f.key === key))
				settings.sandbox?.probes.soon();

			return true;
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);

			return false;
		}
	}

	function fold(folded: boolean) {
		if (field?.kind === 'heading')
			settings.folds.set(field.id, folded);
	}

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
		if (field?.kind === 'heading') return fold(step < 0);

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

		if (field.key === 'review_outside') {
			void settings
				.set_approval(field.key, next.value)
				.then(() => onclose(true))
				.catch((e) => {
					error = e.message;
				});
		} else save(field.key, next.value);
	}

	function activate(index: number) {
		selected = index;

		if (!field) return;

		if (field.kind === 'heading')
			settings.folds.set(field.id, !settings.folds.has(field.id));
		else if (field.kind === 'file') {
			try {
				const path = role_path();
				role = { path, contents: read_role(path) };
				error = '';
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
	<box
		title={{
			approvals: ` ${approval_title} `,
			sandbox: ' Settings · Sandbox ',
			mcp: ' Settings · MCP servers ',
			none: ' Settings ',
		}[section ?? 'none']}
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
		<input
			focused={!editing}
			value={filter}
			placeholder="Type to filter…"
			onInput={(value) => {
				filter = value;
				selected = 0;
			}}
			textColor={theme.text}
			focusedTextColor={theme.text}
			backgroundColor={theme.surface}
			focusedBackgroundColor={theme.surface}
			placeholderColor={theme.muted}
			cursorColor={theme.accent}
		/>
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
			</box>
		{/each}
		<text
			marginTop={1}
			fg={theme.muted}
			content={field?.hint ?? (search ? 'No matches' : no_servers)}
		></text>
		{#if field?.key === 'review_outside' && settings.outside_lock}<text
				fg={theme.warning}
				content={settings.outside_lock}
			></text>{/if}
		{#each images as line (line)}
			<text fg={theme.muted} content={line}></text>
		{/each}
		{#if error}<text fg={theme.danger} content={error}></text>{/if}
		{#if section === 'mcp' && settings.mcp?.error}<text
				fg={theme.danger}
				content={settings.mcp.error}
			></text>{/if}
		<text marginTop={1} fg={theme.muted}
			>{settings_key_hint(field, { editing, filter, section })}</text
		>
	</box>
{/if}

// What a reply's text becomes in a saved or replayed transcript, and back.
import { untrack } from 'svelte';
import {
	command_marker,
	command_note,
	commands_summary,
	note_commands,
} from './command-run.ts';
import type {
	ChatMessage,
	CheckResult,
	FileChange,
	ViewRecord,
	WidgetRecord,
} from './contracts.ts';
import {
	change_marker,
	check_marker,
	view_marker,
	widget_marker,
} from './markers.ts';

function verb_of(change: FileChange) {
	if (change.status === 'applied')
		return change.before === null ? 'Created' : 'Edited';

	// Statuses only a session saved while changes were reviewed has.
	if (change.status === 'declined') return 'Declined change to';

	if (change.status === 'blocked')
		return 'A rule blocked a change to';

	return change.status === 'reverted'
		? 'Reverted change to'
		: 'Failed to change';
}

const change_note = (change: FileChange) =>
	`${verb_of(change)} \`${change.path}\`.`;

const check_note = (check: CheckResult) =>
	`Check \`${check.command}\`: ${check.exitCode === null ? 'no exit code' : `exit code ${check.exitCode}`}.`;

const one_line = (text: string) =>
	text.trim().split('\n')[0].replace(/\s+/g, ' ').trim();

export const args_text = (args: Record<string, string>) =>
	Object.entries(args)
		.map(([key, value]) =>
			/^[\w./:@-]+$/.test(value)
				? `${key}=${value}`
				: `${key}=${JSON.stringify(value)}`,
		)
		.join(' ');

const view_note = (view: ViewRecord) =>
	`View "${view.name}" (template + data recorded)`;

const widget_note = (widget: WidgetRecord) =>
	`Watching ${[widget.source, args_text(widget.args)].filter(Boolean).join(' ')}; current value: ${one_line(untrack(() => widget.value.text)) || '(empty)'}`;

const marker =
	/^::(?:change\(index=(\d+)\)|(check)|widget\(id=(\d+)\)|view\(index=(\d+)\))[ \t]*$/m;

// The assistant text plus a plain record of its file changes and check, so a
// saved or replayed transcript still says what happened to the workspace. The
// markers become their one-line note in place; a change or check with no
// marker gets its note at the end.
export function transcript_text({
	role,
	text,
	changes,
	check,
	widgets,
	views,
	commands,
}: ChatMessage) {
	// A user message with commands is a teammate's report: the model reads
	// how many ran, not the list.
	if (role !== 'assistant')
		return commands?.length
			? `${text}\n\n[${commands_summary(commands)} by the sender; the list is not included.]`
			: text;
	const { body: noted_text, rest } = note_commands(text, commands);
	const noted = new Set<number>();
	const watched = new Set<number>();
	const viewed = new Set<number>();
	let checked = false;
	let body = noted_text;
	const parts = noted_text.split(marker);

	if (parts.length > 1) {
		const pieces: string[] = [];
		const add = (piece: string) => piece && pieces.push(piece);

		// split() yields [text, index, check, id, view, text, ...].
		for (let i = 0; i < parts.length; i += 5) {
			add(parts[i].replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, ''));

			if (i + 1 >= parts.length) break;
			const index = parts[i + 1];
			const id = parts[i + 3];
			const view_index = parts[i + 4];

			if (view_index !== undefined) {
				const view = views?.[Number(view_index)];

				if (view && !viewed.has(Number(view_index))) {
					viewed.add(Number(view_index));
					add(`_${view_note(view)}_`);
				}
			} else if (id !== undefined) {
				const widget = widgets?.find((w) => w.id === Number(id));

				if (widget && !watched.has(widget.id)) {
					watched.add(widget.id);
					add(`_${widget_note(widget)}_`);
				}
			} else if (index !== undefined) {
				const change = changes?.[Number(index)];

				if (change && !noted.has(Number(index))) {
					noted.add(Number(index));
					add(`_${change_note(change)}_`);
				}
			} else if (check && !checked) {
				checked = true;
				add(`_${check_note(check)}_`);
			}
		}

		body = pieces.join('\n\n');
	}

	const notes: string[] = [...rest];
	changes?.forEach((change, i) => {
		if (!noted.has(i)) notes.push(change_note(change));
	});

	if (check && !checked) notes.push(check_note(check));

	for (const widget of widgets ?? [])
		if (!watched.has(widget.id)) notes.push(widget_note(widget));
	views?.forEach((view, i) => {
		if (!viewed.has(i)) notes.push(view_note(view));
	});

	if (!notes.length) return body;

	return [body, notes.map((note) => `_${note}_`).join('\n')]
		.filter(Boolean)
		.join('\n\n');
}

// The written part of a reply: its text with the notes of file changes
// and checks, and no command markers or notes, for a report that carries
// the commands apart.
export const report_text = (message: ChatMessage) =>
	transcript_text({ ...message, commands: undefined })
		.replace(/\n{3,}/g, '\n\n')
		.trim();

// The inverse for a restored message: its notes become markers again, so the
// diffs and check reappear where they happened. A note that is gone gets its
// marker at the end.
export function anchored(message: ChatMessage): ChatMessage {
	const {
		role,
		text,
		changes,
		check,
		widgets,
		views,
		images,
		thinking,
		commands,
	} = message;

	if (role === 'user')
		return {
			role,
			text,
			...(images?.length && { images }),
			...(message.delivery && {
				delivery: message.delivery.map((part) => ({ ...part })),
			}),
			...(commands?.length && {
				commands: commands.map((c) => ({ ...c })),
			}),
			...(message.compaction && {
				compaction: { ...message.compaction },
			}),
		};

	if (
		role !== 'assistant' ||
		(!changes?.length &&
			!check &&
			!widgets?.length &&
			!views?.length &&
			!commands?.length)
	)
		return thinking
			? { role, text, thinking: { ...thinking } }
			: { role, text };
	const lines = text.split('\n');
	let from = 0;

	const place = (note: string, marker: string) => {
		const at = lines.indexOf(`_${note}_`, from);

		if (at < 0) return lines.push('', marker.trim(), '');
		lines[at] = marker.trim();
		from = at + 1;
	};

	changes?.forEach((change, i) =>
		place(change_note(change), change_marker(i)),
	);

	if (check) place(check_note(check), check_marker);
	widgets?.forEach((widget) =>
		place(widget_note(widget), widget_marker(widget.id)),
	);
	views?.forEach((view, i) => place(view_note(view), view_marker(i)));
	from = 0;
	commands?.forEach((run, i) =>
		place(command_note(run), command_marker(i)),
	);

	return {
		role,
		text: lines.join('\n'),
		changes: changes?.map((c) => ({ ...c })),
		check: check && { ...check },
		// A restored widget is over: it keeps its last value and does not run.
		widgets: widgets?.map((w) => ({
			...w,
			live: false,
			pinned: false,
		})),
		views: views?.map((v) => ({ ...v })),
		commands: commands?.map((c) => ({ ...c })),
		thinking: thinking && { ...thinking },
	};
}

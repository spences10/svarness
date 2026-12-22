import type {
	ExtensionReply,
	ExtensionView,
	HarnessApi,
	ViewContext,
	ViewNode,
} from 'svarness';
import {
	diff_rows,
	fenced_diffs,
	type DiffRow,
	type RecordedChange,
} from './diff.ts';

const row_tone = {
	hunk: 'accent',
	context: 'muted',
	addition: 'success',
	deletion: 'danger',
	note: 'warning',
} as const;

function recorded_changes(reply: ExtensionReply): RecordedChange[] {
	return (reply.changes ?? []).map((change) => ({
		path: change.path,
		before: change.before,
		after: change.after,
		status: change.status,
		error: change.error,
		omitted: change.omitted,
	}));
}

function rows_view(rows: readonly DiffRow[]): ViewNode[] {
	return rows.map((row, i) => ({
		id: `diff-row-${i}`,
		type: 'text',
		content: row.text,
		tone: row_tone[row.kind],
	}));
}

function fenced_view(
	path: string,
	reply: ExtensionReply,
): ViewNode[] {
	const block = fenced_diffs(reply.text).find(
		(item) => item.path === path,
	);
	if (!block) return [];
	return [
		{
			type: 'text',
			content:
				'Reply text also contains a fenced diff for this path; it is shown separately and is not treated as recorded file contents.',
			tone: 'warning',
		},
		...block.lines.map((line, i) => ({
			id: `fenced-row-${i}`,
			type: 'text' as const,
			content: line,
			tone: line.startsWith('+')
				? ('success' as const)
				: line.startsWith('-')
					? ('danger' as const)
					: line.startsWith('@@')
						? ('accent' as const)
						: ('muted' as const),
		})),
	];
}

function review_view(
	reply: ExtensionReply,
	changes: readonly RecordedChange[],
): ExtensionView {
	let selected = 0;

	return {
		title: 'Review diff',
		get tab_title() {
			return changes[selected]?.path ?? 'Review diff';
		},
		mount(context) {
			context.focus('diff-scroll');
		},
		render(context: ViewContext) {
			const change = changes[selected];
			const rows = change ? diff_rows(change) : [];
			const source = change?.omitted
				? 'Snapshot source: selected reply; file contents omitted from history.'
				: 'Snapshot source: selected reply recorded edit; working tree not read.';
			const status = change
				? `Status: ${change.status}${change.error ? ` — ${change.error}` : ''}`
				: 'No recorded file snapshot.';
			const body = [
				...rows_view(rows),
				...(change ? fenced_view(change.path, reply) : []),
			];
			const hints =
				context.width < 64
					? 'Tab next • Shift+Tab previous\nAlt+S chat • Esc close'
					: 'Tab next file   Shift+Tab previous   Alt+S chat   Esc close';

			return {
				type: 'column',
				gap: 1,
				padding: 1,
				children: [
					{
						type: 'text',
						content: change
							? `${change.path}  •  ${selected + 1} of ${changes.length}`
							: 'No recorded changes',
						bold: true,
					},
					{ type: 'text', content: source, tone: 'muted' },
					{
						type: 'text',
						content: status,
						tone: change?.status === 'failed' ? 'danger' : 'muted',
					},
					{
						type: 'scroll',
						id: 'diff-scroll',
						grow: 1,
						children: body.length
							? body
							: [
									{
										type: 'text',
										content: 'No diff content recorded.',
										tone: 'muted',
									},
								],
					},
					{
						type: 'text',
						content: hints,
						tone: 'muted',
					},
				],
			};
		},
		on_key(key, context) {
			if (key.kind === 'release' || context.focused !== 'diff-scroll')
				return;
			if (key.name !== 'tab') return;
			selected =
				(selected + (key.shift ? -1 : 1) + changes.length) %
				changes.length;
			context.refresh();
			return true;
		},
	};
}

export default function register(api: HarnessApi) {
	api.register_reply_action({
		label: 'Review diff',
		visible: (reply) => Boolean(reply.changes?.length),
		run(reply, context) {
			const changes = recorded_changes(reply);
			if (!changes.length) return;
			context.ui.side_view?.(
				review_view(reply, changes),
				context.signal,
			);
		},
	});
}

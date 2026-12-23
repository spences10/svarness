import type {
	ExtensionReply,
	ExtensionTool,
	ExtensionView,
	HarnessApi,
	ViewNode,
} from '@svarness/domain/harness-api';
import { shortcuts } from '@svarness/presentation';
import {
	fenced_diffs,
	recorded,
	type Entry,
} from './review-files.ts';

function review_view(entries: Entry[], selected = 0): ExtensionView {
	let rows: readonly ViewNode[] | undefined;

	return {
		title: 'Review diff',
		render({ height, width }) {
			const entry = entries[selected];
			const compact = height < 10 || width < 45;
			rows ??= entry.rows();

			return {
				type: 'column',
				height: '100%',
				children: [
					{
						type: 'text',
						content: `${selected + 1} of ${entries.length} • ${entry.path}`,
						bold: true,
					},
					{ type: 'text', content: entry.source, tone: 'muted' },
					{
						type: 'scroll',
						id: `diff-${selected}`,
						grow: 1,
						children: rows,
					},
					{
						type: 'row',
						gap: 3,
						children: shortcuts(
							['Tab', compact ? 'next' : 'next file'],
							['Shift+Tab', compact ? 'back' : 'previous'],
							!compact && ['↑↓', 'scroll'],
						).map(([key, action]) => ({
							type: 'row',
							gap: 1,
							children: [
								{ type: 'text', content: key, bold: true },
								{ type: 'text', content: action, tone: 'muted' },
							],
						})),
					},
				],
			};
		},
		on_key(key) {
			if (key.kind === 'release' || key.name !== 'tab') return;
			selected =
				(selected + (key.shift ? -1 : 1) + entries.length) %
				entries.length;
			rows = undefined;

			return true;
		},
	};
}

function entries_for(reply: ExtensionReply) {
	return [
		...(reply.changes ?? []).map(recorded),
		...fenced_diffs(reply.text),
	];
}

export function review_action(
	reply: ExtensionReply,
	open: (view: ExtensionView) => void,
) {
	const entries = entries_for(reply);

	if (!entries.length) return;

	return {
		label: 'Review diff',
		click: () => open(review_view(entries)),
	};
}

export function review_tool(
	api: Pick<HarnessApi, 'session' | 'ui'>,
): ExtensionTool {
	return {
		name: 'open_diff_review',
		description:
			'Show the user the latest assistant reply with recorded file edits or a fenced patch in a docked diff viewer. Uses session snapshots, not the current working tree. Optionally focus a file by path.',
		checked: true,
		parameters: {
			type: 'object',
			properties: {
				path: {
					type: 'string',
					description: 'Exact recorded file path to review.',
				},
			},
			additionalProperties: false,
		},
		async run({ path }, signal) {
			const { side_view } = api.ui(signal);

			if (!side_view)
				return {
					is_error: true,
					text: 'Diff review needs an interactive terminal.',
				};

			const history =
				api.session(signal)?.history({ changes: true }) ?? [];

			for (let i = history.length - 1; i >= 0; i--) {
				const reply = history[i];

				if (reply.role !== 'assistant') continue;
				const entries = entries_for(reply);

				if (!entries.length) continue;

				const index = path
					? entries.findIndex((entry) => entry.path === path)
					: 0;

				if (index < 0) continue;
				side_view(review_view(entries, index));

				return { text: 'Opened the selected reply in Diff Review.' };
			}

			return {
				is_error: true,
				text: 'No matching recorded edit or patch in the session.',
			};
		},
	};
}

import { report_container } from '@svarness/core';
import type {
	CommandRun,
	FileChange,
	WidgetRecord,
} from '@svarness/domain';
import { MarkdownNode, plain_text } from '@svarness/markdown';
import type { AnsiSpan } from './ansi-spans.ts';
import { diff_rows, path_language } from './code-lines.ts';
import { command_fold } from './commands/fold.svelte.ts';
import {
	change_label,
	change_tone,
	command_tone,
	diff_not_saved_text,
	is_created,
	output_heading,
	output_summary,
	output_tail,
} from './commands/format.ts';
import { source_output, source_rows } from './commands/source.ts';
import { diff_lines } from './diff.ts';
import { read_directive } from './directive-data.ts';
import type { TextWidth } from './markdown/text.ts';
import type { ThemedText } from './styled-text.ts';
import type { CodeColors } from './theme/palettes.ts';

export type ActivityFold = {
	summary: string;
	parts: MarkdownNode[];
};

type Display = Map<number, false | ActivityFold>;

export function reply_activity(
	blocks: readonly MarkdownNode[],
	widget: (id: number) => WidgetRecord | undefined,
	show_thinking: (index: number) => boolean,
) {
	const owners = new Set<number>();
	const seen = new Set<string>();
	const display: Display = new Map();

	for (const block of blocks) {
		if (
			block.kind === 'directive_container' &&
			block.attrs.name === report_container
		) {
			const [heading, ...parts] = block.children.filter(
				(child): child is MarkdownNode =>
					child instanceof MarkdownNode &&
					child.kind !== 'line_break',
			);

			if (heading?.kind === 'code_fence')
				display.set(block.id, {
					summary: plain_text(heading),
					parts,
				});
		}

		if (block.kind !== 'directive_leaf') continue;
		const { name, checked, record } = read_directive(block);

		if (!record) continue;

		if (
			seen.has(record) ||
			(name === 'thinking' &&
				checked.ok &&
				!show_thinking(Number(checked.args.index))) ||
			(name === 'widget' &&
				checked.ok &&
				!widget(Number(checked.args.id)))
		) {
			display.set(block.id, false);
		} else {
			seen.add(record);
			owners.add(block.id);
		}
	}

	return { owners, display };
}

export type ActivityContent = {
	heading(shown: boolean, marker: string): AnsiSpan[];
	lines(): ThemedText[];
};

type Layout = {
	theme: CodeColors;
	room: () => number;
	measure: TextWidth;
	limit: number;
};

const note = (theme: CodeColors, text: string): ThemedText => ({
	theme,
	fg: theme.muted,
	spans: [{ text }],
});

export function command_row(
	run: CommandRun,
	{ theme, room, measure, limit }: Layout,
	latest: () => boolean,
) {
	const fold = command_fold(run);
	const tail = output_tail(run.output, limit);

	return {
		tone: command_tone(run),
		error: run.error,
		pre: true,
		get open() {
			return fold.open;
		},
		ontoggle: fold.toggle,
		lead: run.script ? 0 : 1 + Number(!!tail.hidden),
		heading(shown: boolean, marker: string) {
			return output_heading(run, {
				open: shown,
				marker,
				room: room(),
				measure,
				latest: latest(),
				theme,
			});
		},
		lines() {
			const lines: ThemedText[] = [];

			if (run.script)
				lines.push({ theme, code: run.script, info: 'javascript' });
			lines.push(note(theme, output_summary(run)));

			if (tail.hidden)
				lines.push(
					note(theme, '… ' + tail.hidden + ' earlier lines'),
				);

			if (!run.output) return lines;
			const source = source_output(run);
			const width = room();

			if (source) {
				for (const row of source_rows(run.output, source).slice(
					tail.hidden,
				))
					lines.push({ theme, ...row, width, wrap: !!run.tool });
			} else
				lines.push({ theme, body: tail.body(theme, width, measure) });

			return lines;
		},
	};
}

export function change_row(
	change: FileChange,
	{ theme, room, limit }: Layout,
) {
	const { status, path, omitted, error } = change;
	const failed = status === 'failed';
	const reverted = status === 'reverted';
	const diff = diff_lines(change.before ?? '', change.after);

	return {
		tone: change_tone(status),
		error,
		open: failed,
		foldable: failed
			? !!error || !!omitted || diff.lines.length > 0
			: (status === 'applying' || status === 'applied') &&
				!error &&
				!omitted &&
				diff.lines.length > 0,
		heading() {
			const title: AnsiSpan[] = [
				{
					text: change_label(status, is_created(change)),
					style: { bold: true },
				},
				{
					text: ' ' + path,
					style: {
						fg: reverted ? theme.muted : theme.text,
						strike: reverted,
					},
				},
			];

			if (!omitted && !reverted)
				title.push(
					{ text: ' +' + diff.added, style: { fg: theme.success } },
					{ text: ' −' + diff.removed, style: { fg: theme.danger } },
				);

			return title;
		},
		lines() {
			if (omitted) return [note(theme, diff_not_saved_text)];

			if (reverted || status === 'declined') return [];
			const width = room();

			const visible = diff_rows(
				diff.lines.slice(0, limit),
				path_language(path),
			);

			const rows: ThemedText[] = visible.map(
				({ marker, color, segments }) => ({
					theme,
					gutter: marker,
					gutter_color: theme[color],
					segments,
					width,
				}),
			);

			const hidden = diff.lines.length - visible.length;

			if (hidden)
				rows.push(note(theme, '… ' + hidden + ' more lines'));

			return rows;
		},
	};
}

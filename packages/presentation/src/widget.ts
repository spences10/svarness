import type { WidgetRecord, WidgetValue } from '@svarness/domain';
import * as v from 'valibot';

export const pinned_widgets_text = 'Pinned widgets';

export const no_live_widget_text = (id: number) =>
	`No live widget ${id}.`;

export const no_live_widgets_text =
	'No live widgets. /watch <source> starts one.';

export type Tone = 'muted' | 'success' | 'warning' | 'danger';

export function widget_tone(
	live: boolean,
	status: string,
	exit_code?: number | null,
): Tone {
	if (!live) return 'muted';

	if (status === 'running') return 'warning';

	if (exit_code !== undefined && exit_code !== 0) return 'danger';

	return status === 'ok' ? 'success' : 'danger';
}

export function widget_args_text(
	args: Readonly<Record<string, string>>,
) {
	return Object.entries(args)
		.map(([key, value]) => {
			const plain = /^[\w./:@-]+$/.test(value);

			if (plain && key === 'path') return value;

			return plain
				? `${key}=${value}`
				: `${key}=${JSON.stringify(value)}`;
		})
		.join(' ');
}

export function git_tone(
	status: string,
): 'success' | 'danger' | 'warning' {
	if (status.includes('?') || status.includes('A')) return 'success';

	return status.includes('D') || status.includes('U')
		? 'danger'
		: 'warning';
}

export const widget_file_lines = 40;
export const widget_git_entries = 20;
export const widget_text_lines = 12;

const file_data = v.looseObject({
	path: v.optional(v.string()),
	lines: v.optional(v.number()),
	text: v.optional(v.string()),
});

const git_data = v.looseObject({
	branch: v.optional(v.string()),
	entries: v.optional(
		v.array(v.object({ status: v.string(), path: v.string() })),
		[],
	),
});

const check_data = v.looseObject({
	command: v.string(),
	exit_code: v.nullable(v.number()),
	output: v.optional(v.string(), ''),
});

export function file_widget_data(data: WidgetValue['data']) {
	const parsed = v.safeParse(file_data, data);

	return parsed.success ? parsed.output : undefined;
}

export function git_widget_data(data: WidgetValue['data']) {
	const parsed = v.safeParse(git_data, data);

	return parsed.success ? parsed.output : undefined;
}

export function check_widget_data({ source, value }: WidgetRecord) {
	if (source !== 'check' || value.status === 'running') return;
	const parsed = v.safeParse(check_data, value.data);

	return parsed.success ? parsed.output : undefined;
}

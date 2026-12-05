export type Tone = 'muted' | 'success' | 'warning' | 'danger';

// The tone of a widget's status dot: ended widgets are muted.
export function widget_tone(live: boolean, status: string): Tone {
	return !live
		? 'muted'
		: status === 'ok'
			? 'success'
			: status === 'running'
				? 'warning'
				: 'danger';
}

// A widget's arguments as one line: `path` bare, others as key=value.
export function widget_args_text(
	args: Readonly<Record<string, string>>,
) {
	return Object.entries(args)
		.map(([key, value]) =>
			/^[\w./:@-]+$/.test(value) && key === 'path'
				? value
				: /^[\w./:@-]+$/.test(value)
					? `${key}=${value}`
					: `${key}=${JSON.stringify(value)}`,
		)
		.join(' ');
}

// The tone of a `git status --short` code: added green, deleted or unmerged red.
export function git_tone(
	status: string,
): 'success' | 'danger' | 'warning' {
	return status.includes('?') || status.includes('A')
		? 'success'
		: status.includes('D') || status.includes('U')
			? 'danger'
			: 'warning';
}

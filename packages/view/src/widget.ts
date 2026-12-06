export type Tone = 'muted' | 'success' | 'warning' | 'danger';

// The tone of a widget's status dot: ended widgets are muted.
export function widget_tone(live: boolean, status: string): Tone {
	if (!live) return 'muted';

	if (status === 'ok') return 'success';

	return status === 'running' ? 'warning' : 'danger';
}

// A widget's arguments as one line: `path` bare, others as key=value.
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

// The tone of a `git status --short` code: added green, deleted or unmerged red.
export function git_tone(
	status: string,
): 'success' | 'danger' | 'warning' {
	if (status.includes('?') || status.includes('A')) return 'success';

	return status.includes('D') || status.includes('U')
		? 'danger'
		: 'warning';
}

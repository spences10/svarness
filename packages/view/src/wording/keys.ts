// The key line under the terminal composer.
export function key_hints({
	idle,
	suggestion,
	pins,
	enter_queues,
}: {
	idle: boolean;
	suggestion?: boolean;
	pins?: boolean;
	enter_queues?: boolean;
}): string {
	const busy_keys = enter_queues
		? 'Enter queue · ^Enter steer · Esc stop'
		: 'Enter steer · ^Enter queue · Esc stop';

	return [
		idle && suggestion && 'Tab take suggestion',
		pins && '^X unpin',
		!idle && busy_keys,
		'/ commands',
		'^T thinking',
		idle && '^Z undo',
		'F2 settings',
		idle && '^C ^C quit',
	]
		.filter(Boolean)
		.join(' · ');
}

// What the first Ctrl+C says in the terminal, while a second one quits.
export const quit_again_text = 'Press Ctrl+C again to quit';

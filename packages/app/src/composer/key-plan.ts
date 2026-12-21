export type PlanKey = {
	name: string;
	ctrl?: boolean;
	meta?: boolean;
	shift?: boolean;
};

export type KeyPlanContext<K extends PlanKey = PlanKey> = {
	panel: boolean;
	picker: boolean;
	taken: (key: K) => boolean;
	tab: () => boolean;
	ctrl_enter: boolean;
	remove_chip: () => boolean;
	recall: (direction: 'up' | 'down') => boolean;
	scrolled: (key: K) => boolean;
	ready: boolean;
	idle: boolean;
	draft: string;
	pins: boolean;
};

export type KeyAction =
	| 'pass'
	| 'handled'
	| 'quit'
	| 'theme'
	| 'settings'
	| 'ctrl_enter'
	| 'undo'
	| 'thinking'
	| 'pin'
	| 'unpin'
	| 'stop'
	| 'escape';

export function key_action<K extends PlanKey>(
	key: K,
	c: KeyPlanContext<K>,
): KeyAction {
	const plain = !key.ctrl && !key.meta;

	if (!c.panel && c.taken(key)) return 'handled';

	if (key.ctrl && !key.shift && !key.meta && key.name === 'c')
		return 'quit';

	if (c.panel) return 'pass';

	if (key.name === 'f6') return 'theme';

	if (key.name === 'f2') return 'settings';

	if (c.picker) return 'pass';

	if (key.name === 'tab' && c.tab()) return 'handled';

	if (c.ctrl_enter) return 'ctrl_enter';

	if (key.name === 'backspace' && plain && c.remove_chip())
		return 'handled';

	if (
		(key.name === 'up' || key.name === 'down') &&
		plain &&
		!key.shift &&
		c.recall(key.name)
	)
		return 'handled';

	if (
		key.ctrl &&
		!key.shift &&
		key.name === 'z' &&
		c.ready &&
		!c.draft
	)
		return 'undo';

	if (key.ctrl && key.name === 't') return 'thinking';

	if (key.ctrl && key.name === 'p') return 'pin';

	if (key.ctrl && key.name === 'x' && c.pins) return 'unpin';

	if (c.scrolled(key)) return 'handled';

	if (key.name === 'escape') return c.idle ? 'escape' : 'stop';

	return 'pass';
}

export class EscapeTap {
	#last = 0;

	twice(at: number, armed = true, window = 800) {
		const hit = armed && at - this.#last < window;
		this.#last = hit ? 0 : at;

		return hit;
	}
}

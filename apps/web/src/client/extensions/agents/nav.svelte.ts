import {
	agent_panel_hint_text,
	agent_select_ended_hint_text,
	agent_select_hint_text,
	clamp_selection,
	step_selection,
	type AgentRow,
} from '@svarness/view';

// What the page does for the agents panel's keys. Set by the page, which
// owns the session the rows and the actions come from.
export type AgentActions = {
	rows(): readonly AgentRow[];
	// The agent being viewed; null for the coordinator.
	viewing(): string | null;
	open(name: string): void;
	stop(name: string): void;
	hide?(saved_id: string): void;
	back(): void;
};

const modifiers = new Set(['Shift', 'Control', 'Alt', 'Meta']);

// The panel's selection, and the keys that move it: ↓ on an empty draft
// takes the first row, ↑↓ move, Enter opens, x stops, Esc leaves; in an
// agent's view Esc returns to the coordinator (docs/keys.md).
export class PanelKeys {
	// The row the keys act on; undefined while the composer has them.
	#selected = $state<number>();
	#actions?: AgentActions;

	bind(actions: AgentActions) {
		this.#actions = actions;
	}

	// The selected row, kept inside the rows left.
	get selected() {
		return clamp_selection(
			this.#actions?.rows().length ?? 0,
			this.#selected,
		);
	}

	get hint() {
		if (!this.#actions?.rows().length) return '';

		if (this.selected === undefined) return agent_panel_hint_text;

		return this.#actions.rows()[this.selected]?.ended
			? agent_select_ended_hint_text
			: agent_select_hint_text;
	}

	// True when the key was used, so it is not typed.
	key(event: KeyboardEvent, draft: string) {
		const actions = this.#actions;
		const rows = actions?.rows() ?? [];

		if (!actions || event.type !== 'keydown' || event.isComposing)
			return false;
		const selected = this.selected;
		const plain = !event.ctrlKey && !event.metaKey && !event.altKey;

		if (selected === undefined) {
			if (event.key === 'Escape' && actions.viewing() !== null) {
				actions.back();

				return true;
			}

			if (event.key !== 'ArrowDown' || draft || !plain) return false;
			this.#selected = step_selection(rows.length, undefined, 'down');

			return this.#selected !== undefined;
		}

		const row = rows[selected];

		if (event.key === 'ArrowDown' || event.key === 'ArrowUp')
			this.#selected = step_selection(
				rows.length,
				selected,
				event.key === 'ArrowDown' ? 'down' : 'up',
			);
		else if (event.key === 'Enter' && row) {
			this.#selected = undefined;
			actions.open(row.saved_id ?? row.name);
		} else if (
			event.key === 'h' &&
			plain &&
			row?.ended &&
			row.saved_id
		) {
			actions.hide?.(row.saved_id);
		} else if (event.key === 'x' && plain && !event.shiftKey && row) {
			// An ended agent has nothing to stop; the key does nothing.
			if (!row.ended) actions.stop(row.name);
		} else if (event.key === 'Escape') this.#selected = undefined;
		else {
			// Anything but a modifier is typing: the composer takes the keys back.
			if (!modifiers.has(event.key)) this.#selected = undefined;

			return false;
		}

		return true;
	}
}

export const agent_nav = new PanelKeys();

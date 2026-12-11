import type { AgentRow } from './agents.ts';
import {
	agent_back_hint_text,
	agent_parent_hint_text,
	agent_select_ended_hint_text,
	agent_select_hint_text,
} from './wording/agents.ts';

const identity = (row: AgentRow) => row.saved_id ?? row.name;

/** The live menu keeps the highlighted agent, not its changing position. */
export class AgentPicker {
	active = $state(false);
	has_parent = $state(false);
	#id = $state<string>();
	#index = $state(0);
	readonly #rows: () => readonly AgentRow[];

	constructor(rows: () => readonly AgentRow[]) {
		this.#rows = rows;
	}

	get parent_selected() {
		return (
			this.active &&
			this.has_parent &&
			(this.#index < 0 || !this.#rows().length)
		);
	}

	get selected() {
		const rows = this.#rows();

		if (!this.active || this.parent_selected || !rows.length)
			return undefined;
		const found = rows.findIndex((row) => identity(row) === this.#id);

		return found >= 0
			? found
			: Math.min(this.#index, rows.length - 1);
	}

	get hint() {
		if (this.parent_selected) return agent_parent_hint_text;
		const index = this.selected;

		if (index === undefined) return agent_back_hint_text;
		const row = this.#rows()[index];

		return row.ended
			? agent_select_ended_hint_text
			: agent_select_hint_text(row.finished);
	}

	#select(index: number) {
		const rows = this.#rows();
		this.#index = Math.max(
			this.has_parent ? -1 : 0,
			Math.min(rows.length - 1, index),
		);
		const row = rows[this.#index];
		this.#id = row && identity(row);
	}

	show(id?: string, parent = false) {
		this.has_parent = parent;
		this.#select(
			this.#rows().findIndex((row) => identity(row) === id),
		);
		this.active = true;
	}

	close() {
		this.active = false;
	}

	key(
		name: string,
		actions: {
			open(id: string): void;
			stop(name: string): void;
			hide?(id: string): void;
			parent?(): void;
		},
	) {
		if (!this.active) return false;
		const index = this.selected;

		if (name === 'escape') this.close();
		else if (name === 'up' || name === 'down')
			this.#select((index ?? -1) + (name === 'up' ? -1 : 1));
		else if (this.parent_selected) {
			if (name === 'return') actions.parent?.();
		} else if (index !== undefined) {
			const row = this.#rows()[index];

			if (name === 'return') actions.open(identity(row));
			else if (name === 'x' && !row.finished) actions.stop(row.name);
			else if (name === 'h' && row.ended && row.saved_id)
				actions.hide?.(row.saved_id);
		}

		return true;
	}
}

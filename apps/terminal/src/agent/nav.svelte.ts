import type { Conversation } from '@svarness/core';
import {
	agent_ended_text,
	agent_ended_view_hint_text,
	agent_finished_text,
	agent_view_hint_text,
	agent_panel_hint_text,
	agent_rows,
	agent_select_ended_hint_text,
	agent_select_hint_text,
	agent_unknown_text,
	clamp_selection,
	messaging_agent_text,
	messaging_ended_agent_text,
	step_selection,
	type AgentsPort,
} from '@svarness/view';

// The keys of the agents panel, as the terminal's key handler sees them.
export type NavKey = {
	name: string;
	ctrl: boolean;
	meta: boolean;
	shift?: boolean;
};

// The agents panel's selection and which conversation the transcript
// shows: the coordinator's, or one agent's (docs/agents.md). The browser
// twin's twin of this is client/extensions/agents/nav.svelte.ts.
export class AgentNav {
	#selected = $state<number>();
	#viewing = $state<string>();
	readonly #team: () => AgentsPort | undefined;
	readonly #changed: () => void;

	/** `changed` runs when the log shows another conversation. */
	constructor(
		team: () => AgentsPort | undefined,
		changed = () => {},
	) {
		this.#team = team;
		this.#changed = changed;
	}

	get rows() {
		return agent_rows(this.#team()?.listed ?? []);
	}

	/** The row the keys act on; undefined while the composer has them. */
	get selected() {
		return clamp_selection(this.rows.length, this.#selected);
	}

	/** The agent whose conversation shows, if one does. */
	get viewed() {
		const name = this.#viewing;

		return name ? this.#team()?.agent(name) : undefined;
	}

	/** The kept branch of the agent being viewed, while the user has not decided it. */
	get review() {
		const name = this.#viewing;

		return name ? this.#team()?.branch_review(name) : undefined;
	}

	/** The conversation to show, undefined for the coordinator's own. */
	get conversation(): Conversation | undefined {
		return this.viewed?.conversation;
	}

	/** The composer's title while it sends to an agent; empty otherwise. */
	get title() {
		const agent = this.viewed;

		if (!agent) return '';

		return agent.ended
			? messaging_ended_agent_text(agent.name)
			: messaging_agent_text(agent.name, agent.status);
	}

	/** The key line: the panel's keys while it has them, else `rest` after its hint. */
	keys(rest: string) {
		const chosen =
			this.selected === undefined
				? undefined
				: this.rows[this.selected];

		if (chosen)
			return chosen.ended
				? agent_select_ended_hint_text
				: agent_select_hint_text;

		if (this.viewed)
			return this.viewed.ended
				? agent_ended_view_hint_text
				: agent_view_hint_text;

		return this.rows.length
			? `${agent_panel_hint_text} · ${rest}`
			: rest;
	}

	/** Opens an agent's conversation; throws when there is none by that name. */
	open(name: string) {
		if (!this.#team()?.agent(name))
			throw new Error(agent_unknown_text(name));
		this.#viewing = name;
		this.#selected = undefined;
		this.#changed();
	}

	/** Returns to the coordinator's conversation. */
	back() {
		this.#viewing = undefined;
		this.#selected = undefined;
		this.#changed();
	}

	stop(name: string) {
		const team = this.#team();

		if (!team?.agent(name)) throw new Error(agent_unknown_text(name));
		team.stop(name);
	}

	/** Sends the text to the agent being viewed; why it could not, if it could not. */
	send(text: string, sent: () => void) {
		const agent = this.viewed;

		try {
			if (!agent)
				throw new Error(agent_unknown_text(this.#viewing ?? ''));

			if (agent.ended) throw new Error(agent_ended_text(agent.name));

			if (agent.finished)
				throw new Error(
					agent_finished_text(agent.name, agent.status),
				);
			this.#team()?.send(agent.name, text);
			sent();

			return undefined;
		} catch (error) {
			return error instanceof Error ? error.message : String(error);
		}
	}

	/** The user sent the coordinator a message: finished agents leave the panel. */
	user_sent() {
		this.#team()?.user_sent();
	}

	/**
	 * A key press while no panel or review is open. True when it was used:
	 * ↓ on an empty composer takes the first row; then ↑↓ move, Enter opens,
	 * x stops, Esc leaves. In an agent's view Esc returns to the coordinator.
	 */
	key(key: NavKey, draft: string): boolean {
		const empty = !draft;
		const rows = this.rows;
		const selected = this.selected;
		const plain = !key.ctrl && !key.meta && !key.shift;

		// Undo is the coordinator's, not an agent's.
		if (this.#viewing && key.ctrl && key.name === 'z' && empty)
			return true;

		if (selected === undefined) {
			// An ended agent's composer cannot send, so a typed draft is no
			// reason to stay in its view.
			if (
				key.name === 'escape' &&
				this.#viewing &&
				(empty || this.viewed?.ended)
			) {
				this.back();

				return true;
			}

			if (key.name !== 'down' || !empty || !plain || !rows.length)
				return false;
			this.#selected = step_selection(rows.length, undefined, 'down');

			return true;
		}

		const row = rows[selected];

		if (key.name === 'down' || key.name === 'up')
			this.#selected = step_selection(
				rows.length,
				selected,
				key.name,
			);
		else if (key.name === 'return' && row)
			this.open(row.saved_id ?? row.name);
		else if (
			key.name === 'h' &&
			plain &&
			row?.ended &&
			row.saved_id
		) {
			const viewing = this.viewed?.saved_id === row.saved_id;

			if (this.#team()?.hide?.(row.saved_id) && viewing) this.back();
		} else if (key.name === 'x' && plain && row) {
			// An ended agent has nothing to stop; the key does nothing.
			if (!row.ended) this.stop(row.name);
		} else if (key.name === 'escape') this.#selected = undefined;
		else {
			// Anything else is typing: the composer takes the keys back.
			this.#selected = undefined;

			return false;
		}

		return true;
	}
}

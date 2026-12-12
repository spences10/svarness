import type { Conversation } from '@svarness/core';
import {
	AgentPicker,
	agent_finished_text,
	agent_rows,
	agent_unknown_text,
	agent_view_hint_text,
	coordinator_only_text,
	type AgentsPort,
} from '@svarness/view';
import { command_of, targets_agent } from '../commands/commands.ts';
import type { AppServices } from '../services.ts';

type NavSession = Pick<
	AppServices,
	'resume_session' | 'agent_parent'
>;

export type NavKey = {
	name: string;
	ctrl: boolean;
	meta: boolean;
	shift?: boolean;
};

/** The terminal's agent picker and the conversation the composer sends to. */
export class AgentNav {
	#viewing = $state<string>();
	readonly #picker = new AgentPicker(() => this.rows);
	readonly #team: () => AgentsPort | undefined;
	readonly #changed: () => void;
	readonly #session: () => NavSession | undefined;
	#return_to?: string;
	readonly #failed: (message: string) => void;

	constructor(
		team: () => AgentsPort | undefined,
		changed = () => {},
		session: () => NavSession | undefined = () => undefined,
		failed: (message: string) => void = () => {},
	) {
		this.#team = team;
		this.#changed = changed;
		this.#session = session;
		this.#failed = failed;
	}

	get rows() {
		return agent_rows(this.#team()?.listed ?? []);
	}

	get picking() {
		return this.#picker.active;
	}

	get selected() {
		return this.#picker.selected;
	}

	get has_parent() {
		return this.#picker.has_parent;
	}

	get parent_selected() {
		return this.#picker.parent_selected;
	}

	get hint() {
		return this.#picker.hint;
	}

	get viewed() {
		const name = this.#viewing;

		return name ? this.#team()?.agent(name) : undefined;
	}

	get conversation(): Conversation | undefined {
		return this.viewed?.conversation;
	}

	accepts(text: string) {
		if (!this.viewed || targets_agent(command_of(text))) return true;
		this.#failed(coordinator_only_text);

		return false;
	}

	keys(rest: string) {
		if (this.picking) return '';

		return this.viewed ? agent_view_hint_text : rest;
	}

	show_picker(retrace = false) {
		if (this.picking) return;
		const agent = this.viewed;
		this.#return_to = agent
			? undefined
			: this.#session()?.agent_parent?.();
		this.#picker.show(
			retrace ? (agent?.saved_id ?? agent?.name) : undefined,
			!!agent || !!this.#return_to,
		);

		if (retrace && this.#viewing) {
			this.#viewing = undefined;
			this.#changed();
		}
	}

	parent() {
		const session = this.#session();
		const parent = this.#return_to;

		if (parent && session?.agent_parent?.() === parent)
			session.resume_session(parent);
		this.back();
	}

	open(name: string) {
		const agent = this.#team()?.agent(name);

		if (!agent) throw new Error(agent_unknown_text(name));

		if (agent.ended && agent.saved_id) {
			this.#session()?.resume_session(agent.saved_id);
			this.back();

			return;
		}

		this.#viewing = agent.name;
		this.#picker.close();
		this.#changed();
	}

	/** Leave agent navigation altogether, for example after resuming a session. */
	back() {
		this.#viewing = undefined;
		this.#picker.close();
		this.#changed();
	}

	stop(name: string) {
		const team = this.#team();

		if (!team?.agent(name)) throw new Error(agent_unknown_text(name));
		team.stop(name);
	}

	send(text: string, sent: () => void) {
		const agent = this.viewed;

		try {
			if (!agent)
				throw new Error(agent_unknown_text(this.#viewing ?? ''));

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

	user_sent() {
		this.#team()?.user_sent();
	}

	key(key: NavKey, draft: string): boolean {
		const plain = !key.ctrl && !key.meta && !key.shift;

		if (this.picking) {
			if (key.ctrl && key.name === 'c') return false;

			try {
				return this.#picker.key(plain ? key.name : '', {
					open: (id) => this.open(id),
					parent: () => this.parent(),
					stop: (name) => this.stop(name),
					hide: (id) => this.#team()?.hide?.(id),
				});
			} catch (error) {
				this.#failed(
					error instanceof Error ? error.message : String(error),
				);

				return true;
			}
		}

		if (!this.#viewing) return false;

		if (key.name === 'escape' && plain) {
			this.show_picker(true);

			return true;
		}

		// Neither pin nor undo a coordinator turn from an agent's composer.
		return (
			key.ctrl && (key.name === 'p' || (key.name === 'z' && !draft))
		);
	}
}

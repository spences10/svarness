import {
	AgentPicker,
	agents_usage_text,
	coordinator_only_text,
	keystroke_from_dom,
	slash_parts,
} from '@svarness/view';
import type { Action } from '../../../wire/index.ts';
import { BrowserDraft } from '../../browser-draft.svelte.ts';
import type { Session } from '../../store.svelte.ts';

type AgentSession = Pick<
	Session,
	'agents' | 'viewing' | 'agent_parent' | 'act' | 'command' | 'flash'
>;

// The picker belongs to the page; only opening a conversation, stopping
// an agent, and resuming or hiding a saved session need the terminal.
export class PageAgents {
	readonly picker: AgentPicker;
	readonly #session: AgentSession;
	#parent_action?: Action;
	readonly #drafts = new Map<string | null, BrowserDraft>();

	constructor(session: AgentSession) {
		this.#session = session;
		this.picker = new AgentPicker(() => session.agents);
	}

	get draft() {
		const id = this.#session.viewing;
		const existing = this.#drafts.get(id);

		if (existing) return existing;
		const draft = new BrowserDraft();
		this.#drafts.set(id, draft);

		return draft;
	}

	show() {
		const { viewing, agent_parent } = this.#session;
		this.#parent_action = undefined;

		if (viewing) this.#parent_action = { action: 'agent_view' };
		else if (agent_parent)
			this.#parent_action = { action: 'resume', id: agent_parent };
		this.picker.show(undefined, !!this.#parent_action);

		return Promise.resolve(true);
	}

	// Escape leaves the live chat first, highlighting its row on the coordinator.
	async #leave_agent(name: string) {
		if (!(await this.#session.act({ action: 'agent_view' }))) return;
		this.#parent_action = undefined;
		this.picker.show(name, true);
	}

	parent() {
		return this.#choose(this.#parent_action);
	}

	async #choose(action?: Action) {
		if (action && !(await this.#session.act(action))) return false;
		this.picker.close();

		return true;
	}

	open(id: string) {
		const row = this.#session.agents.find(
			(row) => row.saved_id === id || row.name === id,
		);

		return this.#choose(
			row?.ended && row.saved_id
				? { action: 'resume', id: row.saved_id }
				: { action: 'agent_view', name: id },
		);
	}

	command(text: string) {
		const { label, args: name } = slash_parts(text);

		if (label !== '/agents') {
			if (!this.#session.viewing)
				return this.#session.command(text, this.draft.back.before);
			this.#session.flash(coordinator_only_text);

			return Promise.resolve(false);
		}

		if (/\s/.test(name)) {
			this.#session.flash(agents_usage_text);

			return Promise.resolve(false);
		}

		return name ? this.open(name) : this.show();
	}

	key(event: KeyboardEvent) {
		if (event.isComposing || event.defaultPrevented) return false;
		const key = keystroke_from_dom(event);

		if (!key || key.ctrl || key.alt || key.shift) return false;

		if (this.picker.active)
			return this.picker.key(key.name, {
				parent: () => void this.parent(),
				open: (id) => void this.open(id),
				stop: (name) =>
					void this.#session.act({ action: 'agent_stop', name }),
				hide: (id) =>
					void this.#session.act({ action: 'agent_hide', id }),
			});

		if (key.name !== 'escape' || !this.#session.viewing) return false;
		void this.#leave_agent(this.#session.viewing);

		return true;
	}
}

import type {
	ContextBreakdown,
	ContextMeter,
	SessionTrace,
	TraceSpanDetail,
	WidgetRecord,
} from '@svarness/core';
import { carry_command_folds } from '@svarness/view';
import type {
	Action,
	CommandOutcome,
	Phase,
	Snapshot,
	Update,
	UploadImage,
	UsageScope,
	UsageSummary,
	WebTheme,
	WireAgent,
	WireCommand,
	WireMessage,
	WirePick,
	WireQueued,
	WireScalars,
} from '../wire/index.ts';

const empty_theme: WebTheme = {
	name: '',
	background: '#101724',
	surface: '#1b2638',
	text: '#eef3fa',
	muted: '#adbad0',
	accent: '#96c6ff',
	border: '#74859e',
	success: '#89dec1',
	warning: '#f4c979',
	danger: '#ffacac',
	user: '#d4b7ff',
	syntax: {},
};

// The page's copy of the terminal's conversation. It never changes on its own:
// every change arrives from /events, and every request goes back as an action.
export class Session {
	messages = $state.raw<WireMessage[]>([]);
	phase = $state<Phase>('idle');
	activity_display = $state('compact');
	reduce_motion = $state('off');
	run_started_at = $state<number | null>(null);
	error = $state<string | null>(null);
	approvals = $state.raw<WireScalars['approvals']>();
	widgets = $state.raw<WidgetRecord[]>([]);
	theme = $state.raw<WebTheme>(empty_theme);
	check = $state('');
	queue = $state.raw<WireQueued[]>([]);
	suggestion = $state('');
	enter_queues = $state(false);
	session_name = $state('');
	agent_parent = $state<string>();
	saved_agent_name = $state<string>();
	peer_notice = $state('');
	tab_title = $state.raw<WireScalars['tab_title']>(null);
	splash = $state.raw<WireScalars['splash']>(null);
	meter = $state.raw<ContextMeter | null>(null);
	// The header's model name.
	model = $state('');
	agents = $state.raw<WireAgent[]>([]);
	// The slash commands the page may run now.
	commands = $state.raw<WireCommand[]>([]);
	// What the last command said, shown under the transcript until the next
	// message or command is sent.
	command_notice = $state.raw<
		Extract<CommandOutcome, { kind: 'message' }>['notice'] | null
	>(null);
	// The agent whose conversation shows; null for the coordinator's.
	viewing = $state<string | null>(null);
	connected = $state(false);
	notice = $state('');
	now = $state(Date.now());
	// Counts turns that finished, so usage views re-read.
	revision = $state(0);

	#source?: EventSource;
	#clock?: ReturnType<typeof setInterval>;
	#notice_timer?: ReturnType<typeof setTimeout>;

	connect() {
		this.#clock = setInterval(() => (this.now = Date.now()), 1000);
		const source = (this.#source = new EventSource('/events'));
		source.onopen = () => (this.connected = true);
		source.onerror = () => {
			this.connected = false;

			// A closed stream is not retried: the token no longer matches.
			if (source.readyState === EventSource.CLOSED)
				this.flash(
					'Session ended. TraceRun /web again in the terminal.',
				);
		};

		source.addEventListener('snapshot', (event) =>
			this.apply_snapshot(JSON.parse((event as MessageEvent).data)),
		);
		source.addEventListener('update', (event) =>
			this.apply_update(JSON.parse((event as MessageEvent).data)),
		);
	}

	close() {
		this.#source?.close();
		clearInterval(this.#clock);
		clearTimeout(this.#notice_timer);
	}

	#scalars(state: Omit<Snapshot, 'messages'>) {
		if (state.phase === 'idle' && this.phase !== 'idle')
			this.revision++;
		this.phase = state.phase;
		this.activity_display = state.activity_display;
		this.reduce_motion = state.reduce_motion;
		this.run_started_at = state.run_started_at ?? null;
		this.error = state.error;
		this.widgets = state.widgets;

		// A theme name is unique for the lifetime of this connection. Keep
		// the same object so streaming deltas don't restyle every code span.
		if (this.theme.name !== state.theme.name)
			this.theme = state.theme;

		this.check = state.check;
		this.approvals = state.approvals;
		this.queue = state.queue ?? [];
		this.suggestion = state.suggestion ?? '';
		this.enter_queues = state.enter_queues ?? false;
		this.session_name = state.session_name ?? '';
		this.agent_parent = state.agent_parent;
		this.saved_agent_name = state.saved_agent_name;
		this.peer_notice = state.peer_notice ?? '';
		this.tab_title = state.tab_title ?? null;
		this.splash = state.splash ?? null;
		this.meter = state.meter ?? null;
		this.model = state.model ?? '';
		this.agents = state.agents ?? [];
		this.commands = state.commands ?? [];
		this.viewing = state.viewing ?? null;
	}

	#message(index: number, message: WireMessage) {
		const previous = this.messages[index];

		if (previous?.key === message.key)
			carry_command_folds(previous, message);

		return message;
	}

	apply_snapshot(snapshot: Snapshot) {
		const { messages, ...state } = snapshot;
		this.messages = messages.map((message, index) =>
			this.#message(index, message),
		);
		this.#scalars(state);
	}

	apply_update(update: Update) {
		const next = this.messages.slice(0, update.count);

		for (const { index, message } of update.changes)
			next[index] = this.#message(index, message);
		this.messages = next;
		this.#scalars(update.state);
	}

	flash(text: string) {
		this.notice = text;
		clearTimeout(this.#notice_timer);
		this.#notice_timer = setTimeout(() => (this.notice = ''), 5000);
	}

	// True when the terminal accepted the action.
	async act(action: Action): Promise<boolean> {
		if (action.action === 'send') this.command_notice = null;

		try {
			const response = await fetch('/action', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(action),
			});

			if (!response.ok) {
				this.flash((await response.text()).trim() || 'Not accepted.');

				return false;
			}

			return true;
		} catch {
			this.flash('Could not reach the terminal.');

			return false;
		}
	}

	// The list a command asked the page to choose from, until chosen or closed.
	pick = $state.raw<WirePick | null>(null);

	// Runs a slash command in the terminal. True when it ran (or queued);
	// what it said shows as `command_notice`, and a refusal flashes.
	command(text: string): Promise<boolean> {
		return this.#outcome({ action: 'command', text });
	}

	// Applies a row of the open list. Sessions are resumed by the resume
	// action, as the history page does.
	async choose(id: string): Promise<boolean> {
		const open = this.pick;

		if (!open) return false;
		this.pick = null;

		if (open.pick === 'history') {
			this.command_notice = null;

			return this.act({ action: 'resume', id });
		}

		return this.#outcome({ action: 'pick', pick: open.pick, id });
	}

	async #outcome(action: Action): Promise<boolean> {
		this.command_notice = null;
		this.pick = null;

		try {
			const response = await fetch('/action', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(action),
			});

			if (!response.ok) {
				this.flash((await response.text()).trim() || 'Not accepted.');

				return false;
			}

			const { outcome }: { outcome: CommandOutcome } =
				await response.json();

			if (outcome.kind === 'message')
				this.command_notice = outcome.notice;
			else if (outcome.kind === 'pick') this.pick = outcome;

			return true;
		} catch {
			this.flash('Could not reach the terminal.');

			return false;
		}
	}

	// Takes a queued item out; its text and images, to edit.
	async unqueue(
		id: number,
	): Promise<
		| { text: string; images: UploadImage[]; before?: number }
		| undefined
	> {
		try {
			const response = await fetch('/action', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ action: 'unqueue', id }),
			});

			if (response.ok) return response.json();
			this.flash((await response.text()).trim() || 'Not accepted.');
		} catch {
			this.flash('Could not reach the terminal.');
		}

		return undefined;
	}

	async usage(scope: UsageScope): Promise<UsageSummary> {
		const response = await fetch(`/api/usage?scope=${scope}`);

		if (!response.ok) throw new Error('usage unavailable');

		return response.json();
	}

	// What filled the context of the last request; null before the first.
	async context(): Promise<ContextBreakdown | null> {
		const response = await fetch('/api/context');

		if (!response.ok) throw new Error('context unavailable');

		return response.json();
	}

	// A session's trace; the current session without an id.
	async trace(session: string | undefined): Promise<SessionTrace> {
		const query = session
			? `?session=${encodeURIComponent(session)}`
			: '';

		const response = await fetch(`/api/trace${query}`);

		if (!response.ok) throw new Error('trace unavailable');

		return response.json();
	}

	async trace_span(
		session: string | undefined,
		id: number,
	): Promise<TraceSpanDetail> {
		const params = new URLSearchParams({ id: String(id) });

		if (session) params.set('session', session);
		const response = await fetch(`/api/trace/span?${params}`);

		if (!response.ok) throw new Error('span unavailable');

		return response.json();
	}
}

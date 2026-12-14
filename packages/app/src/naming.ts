import type { Conversation, SideRequests } from '@svarness/core';
import type { ChatMessage } from '@svarness/domain';
import type { open_history, TitleSource } from '@svarness/history';
import type { open_telemetry } from '@svarness/telemetry';

type Deps = {
	side: Pick<SideRequests, 'name' | 'can_name'>;
	// The session the conversation is in now.
	current: () => string;
	title: () => { source: TitleSource } | undefined;
	// Stores the name as `auto`.
	write: (id: string, name: string) => void;
	// Read at each settle, so turning it off stops the next request.
	enabled: () => boolean;
};

// Names a session once, after its first exchange settles. The name is a
// request beside the conversation (recorded in usage like a suggestion) and
// only ever replaces a title derived from the first message: a manual name
// is kept, a failure leaves the derived title.
export function create_namer({
	side,
	current,
	title,
	write,
	enabled,
}: Deps) {
	// A session is asked about once, whatever the answer was.
	const asked = new Set<string>();
	let controller: AbortController | undefined;

	// Does nothing unless this is the first exchange of the session,
	// settled with a reply.
	function consider(messages: readonly ChatMessage[]) {
		const id = current();
		const last = messages.at(-1);

		if (
			asked.has(id) ||
			!enabled() ||
			!side.can_name ||
			last?.role !== 'assistant' ||
			!last.text.trim() ||
			messages.filter((m) => m.role === 'user').length !== 1 ||
			(title() ?? { source: 'derived' }).source !== 'derived'
		)
			return;
		asked.add(id);
		const mine = (controller = new AbortController());

		const exchange = messages.map(({ role, text }) => ({
			role,
			text,
		}));

		void side
			.name(exchange, mine.signal)
			.then((name) => {
				// The session changed, or the user named it, while this ran.
				if (
					!name ||
					mine.signal.aborted ||
					current() !== id ||
					title()?.source === 'manual'
				)
					return;
				write(id, name);
			})
			.catch(() => {
				// A name is a nicety. A failure leaves the derived title.
			})
			.finally(() => {
				if (controller === mine) controller = undefined;
			});
	}

	return {
		consider,
		// A session loaded from storage is not one whose first exchange has
		// just settled, so it is not named.
		skip: (id: string) => void asked.add(id),
		// Drops a request in flight, as the session changes or ends.
		cancel() {
			controller?.abort();
			controller = undefined;
		},
	};
}

// Wires a conversation's side requests to storage: each is recorded in
// usage against the session it was made in, and the first exchange of a
// session is named.
export function bind_side_requests({
	chat,
	telemetry,
	history,
	workspace,
	current,
	enabled,
	on_named,
}: {
	chat: Pick<Conversation, 'side'>;
	telemetry: ReturnType<typeof open_telemetry>;
	history: ReturnType<typeof open_history>;
	workspace: string;
	current: () => string;
	enabled: () => boolean;
	// Called after an automatic name is stored.
	on_named: () => void;
}) {
	const namer = create_namer({
		side: chat.side,
		current,
		title: () => history.title(workspace, current()),
		write(id, name) {
			history.set_title(workspace, id, name, 'auto');
			on_named();
		},
		enabled,
	});

	// The session it was made in is the current one unless it changed while
	// the request ran.
	const stop_recording = chat.side.on_request((request) => {
		try {
			telemetry.record_side(workspace, current(), request);
		} catch {
			/* usage is a record, not a requirement */
		}
	});

	return { namer, stop_recording };
}

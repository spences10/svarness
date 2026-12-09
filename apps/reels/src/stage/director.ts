/**
 * What a scene's script can do: type into the real composer, and
 * answer as the terminal would, by pushing the conversation to the
 * page. Still (for the stills script), every wait is skipped; paused
 * (the site's play button), every wait holds.
 */
import type { QueueKind } from '@svarness/core';
import type { ThemeData } from '@svarness/view';
import { diff_lines } from '@svarness/view/diff';
import type { WireChange } from '@svarness/web/wire';
import { create_camera } from './camera.ts';
import { create_clock } from './clock.ts';
import {
	create_conversation,
	type Conversation,
} from './conversation.ts';
import type { PageAction } from './fake-server.ts';
import { pace, stream_steps } from './pace.ts';
import type {
	Director,
	ReelChange,
	ReelCommand,
	ReelWidget,
	Shape,
} from './types.ts';

const pause = (ms: number) =>
	new Promise<void>((done) => setTimeout(done, ms));

/** Waits until the page has drawn `selector`. */
async function drawn<T extends Element>(selector: string) {
	for (;;) {
		const found = document.querySelector<T>(selector);

		if (found) return found;
		await pause(50);
	}
}

/** Sets the composer's text the way typing does, so Svelte hears it. */
function type_value(field: HTMLTextAreaElement, value: string) {
	field.value = value;
	field.dispatchEvent(new Event('input', { bubbles: true }));
}

const press_enter = (field: HTMLTextAreaElement) =>
	field.dispatchEvent(
		new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
	);

/** Types `text` into the composer, a key at a time. */
async function type_out(
	text: string,
	sleep: (ms: number) => Promise<void>,
	still: boolean,
) {
	const field = await drawn<HTMLTextAreaElement>('textarea');

	for (let end = still ? text.length : 1; end <= text.length; end++) {
		type_value(field, text.slice(0, end));
		await sleep(pace.key_ms);
	}

	return field;
}

/** A change as the page sees it, its diff made the server's way. */
const wire_change = (
	change: ReelChange,
	status: WireChange['status'],
): WireChange => ({
	path: change.path,
	status,
	created: change.before === undefined,
	diff: diff_lines(change.before ?? '', change.after),
});

/** Streams `text` onto the reply's text or its thinking. */
async function stream(
	chat: Conversation,
	text: string,
	sleep: (ms: number) => Promise<void>,
	into: 'text' | 'thinking',
) {
	// The reply's text so far; editing it first makes the reply if needed.
	let start = '';

	chat.edit_reply((reply) => {
		start = into === 'text' ? reply.text : '';

		return reply;
	});

	// Reasoning reads as seconds of work, not the reel's quick stream.
	const begun = Date.now() - 2000 - text.length * 25;

	for (const step of stream_steps(text, pace.words_per_step)) {
		chat.edit_reply((reply) =>
			into === 'text'
				? { ...reply, text: start + step }
				: {
						...reply,
						thinking: { text: step, started_at: begun },
					},
		);
		await sleep(pace.step_ms);
	}

	if (into === 'thinking')
		chat.edit_reply((reply) => ({
			...reply,
			thinking: { text, started_at: begun, ms: Date.now() - begun },
		}));
}

/** Adds a change to the reply, through the review panel if asked. */
async function add_change(
	chat: Conversation,
	change: ReelChange,
	review: boolean,
	sleep: (ms: number) => Promise<void>,
) {
	if (review) {
		chat.show({
			pending: {
				...wire_change(change, 'pending'),
				after: change.after,
			},
		});
		await sleep(2600);
		chat.show({ pending: null });
	}

	chat.edit_reply((reply) => {
		const changes = [
			...(reply.changes ?? []),
			wire_change(change, 'applied'),
		];

		return {
			...reply,
			changes,
			text: `${reply.text}\n\n::change(index=${changes.length - 1})\n\n`,
		};
	});
}

/** Adds a command to the reply and streams its output in. */
async function add_command(
	chat: Conversation,
	command: ReelCommand,
	sleep: (ms: number) => Promise<void>,
) {
	const started_at = Date.now();
	let index = 0;

	chat.edit_reply((reply) => {
		const commands = [
			...(reply.commands ?? []),
			{
				command: command.command,
				cwd: '~/project',
				status: 'running' as const,
				output: '',
				started_at,
			},
		];

		index = commands.length - 1;

		return {
			...reply,
			commands,
			text: `${reply.text}\n\n::command(index=${index})\n\n`,
		};
	});

	const lines = command.output.split('\n');

	for (let end = 1; end <= lines.length; end++) {
		const output = lines.slice(0, end).join('\n');

		chat.edit_reply((reply) => {
			const commands = [...(reply.commands ?? [])];

			commands[index] = { ...commands[index]!, output };

			return { ...reply, commands };
		});
		await sleep(260);
	}

	chat.edit_reply((reply) => {
		const commands = [...(reply.commands ?? [])];

		commands[index] = {
			...commands[index]!,
			status: (command.exit_code ?? 0) === 0 ? 'done' : 'failed',
			exit_code: command.exit_code ?? 0,
			ended_at: Date.now(),
		};

		return { ...reply, commands };
	});
}

/** Adds a live widget to the reply and to the page's widget list. */
function add_widget(
	chat: Conversation,
	id: number,
	widget: ReelWidget,
) {
	const record = {
		id,
		source: widget.source,
		args: widget.args,
		value: {
			text: widget.text ?? '',
			data: widget.data,
			status: 'ok' as const,
		},
		updated_at: Date.now(),
		live: true,
	};

	chat.edit_reply((reply) => ({
		...reply,
		widgets: [...(reply.widgets ?? []), record],
		text: `${reply.text}\n\n::widget(id=${id})\n\n`,
	}));
	chat.show({ widgets: [...chat.state.widgets, record] });

	return id;
}

/** Ends the reply, then sends what was queued, one at a time. */
async function finish_turn(
	chat: Conversation,
	sleep: (ms: number) => Promise<void>,
) {
	chat.show({ phase: 'idle' });

	for (const queued of chat.state.queue) {
		chat.show({ queue: chat.state.queue.slice(1) });
		chat.add({ role: 'user', text: queued.text });
		await sleep(500);
	}
}

/** A message sent during a reply joins the queue, as in the terminal. */
function add_to_queue(
	chat: Conversation,
	text: string,
	steer: boolean | undefined,
	id: number,
) {
	const kind: QueueKind = steer ? 'steer' : 'message';

	chat.show({
		queue: [...chat.state.queue, { id, text, kind, images: 0 }],
	});
}

export function create_director(
	theme: ThemeData,
	still: boolean,
	shape: Shape,
) {
	const chat = create_conversation(theme);
	const camera = create_camera(still);

	const { sleep, controls } = create_clock(still);

	let sent: ((text: string) => void) | undefined;
	let next_widget = 1;
	let next_queued = 1;

	/** The page sent a message: the terminal would add it and reply. */
	function on_action(action: PageAction) {
		if (action.action !== 'send' || !action.text) return;

		if (chat.state.phase === 'replying') {
			add_to_queue(chat, action.text, action.steer, next_queued++);
			sent?.(action.text);

			return;
		}

		chat.add({ role: 'user', text: action.text });
		chat.show({ phase: 'replying' });
		sent?.(action.text);
	}

	async function send(text: string) {
		const field = await type_out(text, sleep, still);
		const delivered = new Promise<string>((done) => (sent = done));

		press_enter(field);
		await delivered;
	}

	const director: Director = {
		shape,
		ask: send,
		queue: (text) => send(text),
		think: (text) => stream(chat, text, sleep, 'thinking'),
		reply: (text) => stream(chat, text, sleep, 'text'),
		change: (change, review = false) =>
			add_change(chat, change, review, sleep),
		run: (command) => add_command(chat, command, sleep),

		widget: (widget) => add_widget(chat, next_widget++, widget),

		async pin(id) {
			chat.show({
				widgets: chat.state.widgets.map((widget) =>
					widget.id === id ? { ...widget, pinned: true } : widget,
				),
			});
			await sleep(camera.move_ms);
		},

		finish: () => finish_turn(chat, sleep),

		async click(selector) {
			const target = await drawn<HTMLElement>(selector);

			target.click();
			await sleep(300);
		},

		mode: (mode) => chat.show({ mode }),
		title: (text) => camera.title(text),

		async look(selector, zoom) {
			// What it aims at may be drawn a moment after it was started.
			if (selector)
				await Promise.race([drawn(selector), pause(3000)]);

			camera.look(selector, zoom);
			await sleep(camera.move_ms);
		},

		wait: sleep,

		clear() {
			camera.look(null);
			camera.title(null);
			next_widget = 1;
			chat.reset();
		},
	};

	return {
		director,
		controls,
		on_action,
		start: () => chat.reset(),
	};
}

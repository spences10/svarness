import type {
	ChatMessage,
	ChatModel,
	Conversation,
	ConversationState,
	EditTarget,
	PrepareCreate,
} from './chat-contracts';
import type { Harness, State } from './contracts';
import { create_file_review } from './harness';

function outcome(edit: State, path: string): string | undefined {
	switch (edit.phase) {
		case 'created':
			return `Created ${path}.`;
		case 'declined':
			return `Edit to ${path} declined. Nothing was applied or checked.`;
		case 'stale':
			if (edit.proposal.kind === 'create')
				return `Did not create ${path}: the path is already in use. Nothing overwritten.`;
			return `Edit to ${path} not applied: the reviewed file changed. No check ran.`;
		case 'error':
			return `Edit to ${path} ${edit.applied ? 'applied, but the check failed' : 'not applied'}: ${edit.message}`;
		case 'checked': {
			const { command, exitCode } = edit.result;
			return `Edit to ${path} applied. Check ${command}: ${exitCode === null ? 'no exit code' : `exit code ${exitCode}`}.`;
		}
	}
}

function create_conversation(
	model: ChatModel,
	initial?: EditTarget,
	prepare_create?: PrepareCreate,
): Conversation {
	let target = initial;
	let creation: Harness | undefined;
	let state: ConversationState = {
		messages: [],
		phase: 'idle',
		...metadata(target),
	};
	let reply: AbortController | undefined;
	let edit_turn: object | undefined;
	let disposed = false;
	const listeners = new Set<(state: ConversationState) => void>();

	function metadata(selected?: EditTarget) {
		return selected
			? { target: { path: selected.path, command: selected.command } }
			: {};
	}

	function publish(next: ConversationState) {
		if (disposed) return;
		state = next;
		for (const notify of listeners) {
			if (state !== next) break;
			notify(next);
		}
	}

	// A tool decision and its eventual outcome belong to the same assistant turn.
	function append_note(note: string) {
		const last = state.messages.at(-1)?.text;
		const message: ChatMessage = {
			role: 'assistant',
			text: last ? `${last}\n\n${note}` : note,
		};
		return [...state.messages.slice(0, -1), message];
	}

	function on_edit(edit: State, path = target?.path) {
		if (!path || !edit_turn || edit.phase === 'idle' || disposed)
			return;
		const note = outcome(edit, path);
		if (note === undefined)
			return publish({
				...state,
				phase: 'editing',
				activity: undefined,
				edit,
			});
		edit_turn = undefined;
		creation?.dispose();
		creation = undefined;
		publish({
			...state,
			phase: 'idle',
			activity: undefined,
			edit,
			messages: append_note(note),
		});
	}

	let unsubscribe = target?.harness.subscribe(on_edit);

	return {
		getState: () => state,
		subscribe(fn) {
			if (!disposed) {
				listeners.add(fn);
				fn(state);
			}
			return () => {
				listeners.delete(fn);
			};
		},
		async send(text) {
			if (disposed || state.phase !== 'idle' || !text.trim()) return;
			const previous = state;
			const input: ChatMessage[] = [
				...previous.messages,
				{ role: 'user', text },
			];
			const controller = new AbortController();
			reply = controller;
			let answer = '';
			function stream(delta: string) {
				if (reply !== controller || disposed) return;
				answer += delta;
				publish({
					...state,
					phase: 'replying',
					activity: undefined,
					edit: undefined,
					error: undefined,
					messages: [...input, { role: 'assistant', text: answer }],
				});
			}
			stream('');
			if (disposed) return;
			let result: Awaited<ReturnType<ChatModel['reply']>>;
			try {
				result = await model.reply(
					input,
					target?.path,
					stream,
					controller.signal,
					(name) => {
						if (!disposed && reply === controller)
							publish({ ...state, activity: name });
					},
					!!prepare_create,
				);
				if (result.kind === 'create') {
					if (!prepare_create)
						throw new Error(
							'File creation is unavailable in this session.',
						);
					const { path, contents } = result;
					const write = await prepare_create(path, controller.signal);
					if (disposed) return;
					reply = undefined;
					edit_turn = {};
					creation = create_file_review(path, contents, write);
					creation.subscribe((edit) => on_edit(edit, path));
					return;
				}
			} catch (error) {
				reply = undefined;
				publish({
					...previous,
					error:
						error instanceof Error ? error.message : String(error),
				});
				return;
			}
			reply = undefined;
			if (disposed) return;
			if (result.kind === 'answer')
				return publish({
					...state,
					phase: 'idle',
					activity: undefined,
				});
			if (!target) {
				return publish({
					...state,
					phase: 'idle',
					activity: undefined,
					messages: append_note(
						'No edit made. Select a target before requesting an edit.',
					),
				});
			}
			const turn = (edit_turn = {});
			try {
				await target.harness.start(target.path, result.instruction);
			} catch (error) {
				if (edit_turn === turn)
					on_edit({
						phase: 'error',
						applied: false,
						message:
							error instanceof Error ? error.message : String(error),
					});
			}
		},
		restore(messages) {
			if (disposed || state.phase !== 'idle')
				throw new Error(
					'Finish the current turn before changing sessions.',
				);
			unsubscribe?.();
			unsubscribe = undefined;
			target?.harness.dispose();
			target = undefined;
			publish({ messages: [...messages], phase: 'idle' });
		},
		setTarget(next) {
			if (disposed || state.phase !== 'idle') return;
			unsubscribe?.();
			if (next.harness !== target?.harness) target?.harness.dispose();
			target = next;
			unsubscribe = next.harness.subscribe(on_edit);
			publish({ ...state, ...metadata(next), edit: undefined });
		},
		async approve(after) {
			if (
				!disposed &&
				state.phase === 'editing' &&
				state.edit?.phase === 'review'
			)
				await (creation ?? target?.harness)?.approve(after);
		},
		decline() {
			if (
				!disposed &&
				state.phase === 'editing' &&
				state.edit?.phase === 'review'
			)
				(creation ?? target?.harness)?.decline();
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			listeners.clear();
			unsubscribe?.();
			reply?.abort();
			creation?.dispose();
			target?.harness.dispose();
		},
	};
}

export { create_conversation as createConversation };

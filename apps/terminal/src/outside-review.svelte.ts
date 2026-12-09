import {
	run_change,
	type ChatMessage,
	type Conversation,
	type ReviewItem,
	type WorkspaceWriter,
} from '@svarness/core';
import type { Settings } from './settings.svelte';

// F2 and the page propose the same user-policy diff as a file tool. The
// branch/agent and model review queues keep working while it is open.
export function bind_outside_review(
	settings: Settings,
	chat: Conversation,
	writer: WorkspaceWriter,
) {
	let item = $state.raw<ReviewItem>();
	let active: AbortController | undefined;
	const other = chat.review_sources;
	chat.review_sources = () => [
		...(other?.() ?? []),
		...(item ? [item] : []),
	];
	settings.propose_outside = (enabled) => {
		if (active)
			throw new Error('A policy change is already pending.');
		const path = settings.policy().files.user;
		const turn = new AbortController();
		active = turn;
		const ready = Promise.withResolvers<void>();
		const reply: ChatMessage = { role: 'assistant', text: '' };
		void run_change({
			writer,
			reply,
			mode: 'ask',
			signal: turn.signal,
			request: {
				path,
				update(before) {
					const layer = JSON.parse(before ?? '{}');

					return (
						JSON.stringify(
							{ ...layer, review_outside: enabled },
							null,
							'\t',
						) + '\n'
					);
				},
			},
			wait() {
				const decision = Promise.withResolvers<
					{ approve: true; after?: string } | { approve: false }
				>();

				const approve = (after?: string) =>
					decision.resolve({ approve: true, after });

				const decline = () => decision.resolve({ approve: false });
				turn.signal.addEventListener('abort', decline, {
					once: true,
				});
				const change = reply.changes!.at(-1)!;
				item = {
					change,
					asked_at: change.asked_at!,
					approve,
					approve_all(after) {
						chat.mode = 'auto';
						approve(after);
					},
					decline,
				};
				ready.resolve();

				return decision.promise;
			},
		})
			.then((result) => {
				const status = reply.changes?.at(-1)?.status;

				if (status !== 'applied' && status !== 'declined')
					throw new Error(result);
			})
			.catch((error) => {
				if (item && !turn.signal.aborted) chat.error = String(error);
				ready.reject(error);
			})
			.finally(() => {
				active = undefined;
				item = undefined;
				settings.policy_changed();
			});

		return ready.promise;
	};

	return () => active?.abort();
}

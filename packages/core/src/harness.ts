import type {
	CheckResult,
	Harness,
	Model,
	State,
	Workspace,
} from './contracts';

function create_harness(model: Model, workspace: Workspace): Harness {
	let turn: AbortController | undefined;
	let disposed = false;
	const listeners = new Set<(state: State) => void>();
	let state: State = { phase: 'idle' };

	function publish(next: State) {
		if (disposed) return;
		state = next;
		for (const notify of listeners) {
			// A listener may immediately approve, decline, or start another turn.
			if (state !== next) break;
			notify(next);
		}
	}

	function fail(error: unknown, applied: boolean) {
		publish({
			phase: 'error',
			message: error instanceof Error ? error.message : String(error),
			applied,
		});
	}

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
		async start(path, instruction) {
			if (disposed) return;
			switch (state.phase) {
				case 'planning':
				case 'review':
				case 'applying':
				case 'checking':
					return;
			}
			turn = new AbortController();
			const { signal } = turn;
			publish({ phase: 'planning', path });
			if (signal.aborted) return;

			let before: string;
			let draft: Awaited<ReturnType<Model['propose']>>;
			try {
				before = await workspace.read(path);
				if (signal.aborted) return;
				draft = await model.propose(
					{ path, before, instruction },
					signal,
				);
			} catch (error) {
				return fail(error, false);
			}
			publish({
				phase: 'review',
				proposal: {
					path,
					before,
					after: draft.after,
					summary: draft.summary,
				},
			});
		},
		async approve(after) {
			if (disposed || state.phase !== 'review' || !turn) return;
			const { signal } = turn;
			const proposal = {
				...state.proposal,
				after: after ?? state.proposal.after,
			};
			publish({ phase: 'applying', proposal });
			if (signal.aborted) return;

			let outcome: 'applied' | 'stale';
			try {
				outcome = await workspace.apply(proposal);
			} catch (error) {
				return fail(error, false);
			}
			if (signal.aborted) return;
			if (outcome !== 'applied')
				return publish({ phase: 'stale', proposal });
			publish({ phase: 'checking', proposal });
			if (signal.aborted) return;

			let result: CheckResult;
			try {
				result = await workspace.check(signal);
			} catch (error) {
				return fail(error, true);
			}
			publish({ phase: 'checked', proposal, result });
		},
		decline() {
			if (state.phase === 'review')
				publish({ phase: 'declined', proposal: state.proposal });
		},
		dispose() {
			disposed = true;
			listeners.clear();
			turn?.abort();
		},
	};
}

export { create_harness as createHarness };

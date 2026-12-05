import type {
	CheckResult,
	Harness,
	Model,
	Proposal,
	State,
	Workspace,
} from './contracts';

function create_harness(model: Model, workspace: Workspace): Harness {
	return review_flow(
		async (path, instruction, signal) => {
			const before = await workspace.read(path);
			signal.throwIfAborted();
			const draft = await model.propose(
				{ path, before, instruction },
				signal,
			);
			return { path, before, ...draft };
		},
		(proposal) => workspace.apply(proposal),
		(signal) => workspace.check(signal),
	);
}

export function create_file_review(
	path: string,
	contents: string,
	write: (
		contents: string,
		signal: AbortSignal,
	) => Promise<'applied' | 'stale'>,
) {
	return review_flow(
		undefined,
		(proposal, signal) => write(proposal.after, signal),
		undefined,
		{
			kind: 'create',
			path,
			before: '',
			after: contents,
			summary: 'Create a new file.',
		},
	);
}

function review_flow(
	plan:
		| ((
				path: string,
				instruction: string,
				signal: AbortSignal,
		  ) => Promise<Proposal>)
		| undefined,
	apply: (
		proposal: Proposal,
		signal: AbortSignal,
	) => Promise<'applied' | 'stale'>,
	check?: (signal: AbortSignal) => Promise<CheckResult>,
	initial?: Proposal,
): Harness {
	let turn = initial ? new AbortController() : undefined;
	let disposed = false;
	const listeners = new Set<(state: State) => void>();
	let state: State = initial
		? { phase: 'review', proposal: initial }
		: { phase: 'idle' };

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
			if (disposed || !plan) return;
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

			try {
				const proposal = await plan(path, instruction, signal);
				if (!signal.aborted) publish({ phase: 'review', proposal });
			} catch (error) {
				if (!signal.aborted) fail(error, false);
			}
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
				outcome = await apply(proposal, signal);
			} catch (error) {
				return fail(error, false);
			}
			if (signal.aborted) return;
			if (outcome !== 'applied')
				return publish({ phase: 'stale', proposal });
			if (!check) return publish({ phase: 'created', proposal });
			publish({ phase: 'checking', proposal });
			if (signal.aborted) return;

			let result: CheckResult;
			try {
				result = await check(signal);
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

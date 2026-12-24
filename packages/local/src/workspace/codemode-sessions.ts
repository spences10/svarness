import type { CodemodeEnvironment } from '../codemode.ts';

type Store = NonNullable<CodemodeEnvironment['store']>;

type Writes = Parameters<
	NonNullable<CodemodeEnvironment['commit']>
>[0];

type Metrics = Parameters<
	NonNullable<CodemodeEnvironment['metrics']>
>[0];

/** What one session's codemode runs have measured so far. */
export type CodemodeMeasures = {
	runs: number;
	calls: number;
	/** Nested tool calls that failed. */
	failures: number;
	/** Runs that reused a warm worker. */
	reused: number;
	queueMs: number;
	startupMs: number;
	elapsedMs: number;
	toolMs: number;
	inputBytes: number;
	outputBytes: number;
};

export type CodemodeSessions = {
	/** One session's environment, created on first use. */
	environment(session: string): CodemodeEnvironment;
	/** Totals for a session that has run a script, or undefined. */
	measures(session: string): CodemodeMeasures | undefined;
	sessions(): string[];
	forget(session: string): void;
};

const empty = (): CodemodeMeasures => ({
	runs: 0,
	calls: 0,
	failures: 0,
	reused: 0,
	queueMs: 0,
	startupMs: 0,
	elapsedMs: 0,
	toolMs: 0,
	inputBytes: 0,
	outputBytes: 0,
});

function count(measures: CodemodeMeasures, metrics: Metrics) {
	measures.runs++;
	measures.calls += metrics.calls;
	measures.failures += metrics.failures;
	measures.queueMs += metrics.queueMs;
	measures.startupMs += metrics.startupMs;
	measures.elapsedMs += metrics.elapsedMs;
	measures.toolMs += metrics.toolMs;
	measures.inputBytes += metrics.inputBytes;
	measures.outputBytes += metrics.outputBytes;

	if (metrics.reused) measures.reused++;
}

/**
 * Persistent script data and measurements, one store per session. The store
 * lives in this process only: a new harness process starts each session with
 * an empty store, and a session's writes never reach another session.
 */
export function codemode_sessions(
	listen?: (session: string, metrics: Metrics) => void,
): CodemodeSessions {
	const live = new Map<
		string,
		{
			store: Store;
			measures: CodemodeMeasures;
			environment: CodemodeEnvironment;
		}
	>();

	function open(session: string) {
		const known = live.get(session);

		if (known) return known;

		const store: Store = Object.create(null);
		const measures = empty();

		const environment: CodemodeEnvironment = {
			store,
			commit(writes: Writes) {
				for (const [key, value] of Object.entries(writes.set))
					store[key] = value;

				for (const key of writes.delete) delete store[key];
			},
			metrics(metrics: Metrics) {
				count(measures, metrics);
				listen?.(session, metrics);
			},
		};

		const opened = { store, measures, environment };

		live.set(session, opened);

		return opened;
	}

	return {
		environment: (session) => open(session).environment,
		measures: (session) => live.get(session)?.measures,
		sessions: () => [...live.keys()],
		forget: (session) => void live.delete(session),
	};
}

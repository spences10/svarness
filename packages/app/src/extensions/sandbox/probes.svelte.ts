import {
	read_probe_results,
	run_probes,
	type ProbeResults,
	type ProbeRun,
	type ProviderEntry,
	type SandboxKeys,
	type SandboxSettings,
} from '@svarness/sandbox';

type ProbeDeps = {
	path: string;
	folder: string;
	keys: () => SandboxKeys;
	settings: () => SandboxSettings | undefined;
	probe?: ProbeRun['probe'];
	entries?: readonly ProviderEntry[];
};

// Probing the sandbox images (packages/sandbox/src/probe/) in the
// background: never awaited by input, one run at a time. A request made
// while one runs makes it go round again, so a setting or key changed
// meanwhile is probed with its new value.
export class Probes {
	// Counts saved results, so panels showing `results` follow them.
	#saved = $state(0);
	running = $state(false);
	#again = false;
	#force = false;
	readonly #deps: ProbeDeps;

	constructor(deps: ProbeDeps) {
		this.#deps = deps;
	}

	get results(): ProbeResults {
		// oxlint-disable-next-line no-meaningless-void-operator -- reads the state so this getter reruns when it changes
		void this.#saved;

		return read_probe_results(this.#deps.path);
	}

	// Probes what is due; `force` probes every listed image. Resolves
	// when it and any request made meanwhile are done, with how many
	// images were probed. Rejects when the keys file fails its checks.
	async run(force = false): Promise<number> {
		this.#again = true;
		this.#force ||= force;

		if (this.running) return 0;
		this.running = true;

		let count = 0;

		try {
			while (this.#again) {
				this.#again = false;

				const forced = this.#force;
				const settings = this.#deps.settings();

				this.#force = false;

				if (!settings) break;
				count += await run_probes({
					keys: this.#deps.keys(),
					settings,
					path: this.#deps.path,
					folder: this.#deps.folder,
					force: forced,
					probe: this.#deps.probe,
					entries: this.#deps.entries,
					on_result: () => (this.#saved += 1),
				});
			}
		} finally {
			this.running = false;
			this.#again = false;
		}

		return count;
	}

	// For a start or a change of settings or keys: errors are for
	// `/sandbox` to show, not for the background to raise.
	soon() {
		this.run().catch(() => undefined);
	}
}

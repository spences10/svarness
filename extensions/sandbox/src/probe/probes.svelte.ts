import { createSubscriber } from 'svelte/reactivity';
import type { ProviderEntry } from '../providers/index.ts';
import type { SandboxKeys } from '../setup/keys.ts';
import type { SandboxSettings } from '../setup/settings.ts';
import { read_probe_results, type ProbeResults } from './results.ts';
import { run_probes, type ProbeRun } from './run.ts';

type ProbeDeps = {
	path: string;
	folder: string;
	keys: () => SandboxKeys;
	settings: () => SandboxSettings | undefined;
	probe?: ProbeRun['probe'];
	entries: () => readonly ProviderEntry[];
};

export class Probes {
	#update?: () => void;
	readonly #subscribe = createSubscriber((update) => {
		this.#update = update;

		return () => {
			this.#update = undefined;
		};
	});
	running = $state(false);
	#again = false;
	#force = false;
	readonly #deps: ProbeDeps;

	constructor(deps: ProbeDeps) {
		this.#deps = deps;
	}

	get results(): ProbeResults {
		this.#subscribe();

		return read_probe_results(this.#deps.path);
	}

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
					entries: this.#deps.entries(),
					on_result: () => this.#update?.(),
				});
			}
		} finally {
			this.running = false;
			this.#again = false;
		}

		return count;
	}

	soon() {
		this.run().catch(() => undefined);
	}
}

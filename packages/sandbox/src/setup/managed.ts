// The Sandboxes at once and Sandbox longest life settings, kept in
// svarness for every provider, and the time each sandbox was open, for
// /usage. Providers that can stop a sandbox at an age (Docker Cloud) are
// told the longest life too.
import type { Sandbox, SandboxProvider } from '../types.ts';

/** How long one sandbox was open. */
export type SandboxTime = {
	provider: string;
	/** The sandbox's name: `<workspace>-<agent>` (workspace.ts). */
	name: string;
	started: number;
	ms: number;
};

type OpenSandbox = {
	provider: string;
	started: number;
	/** False while only claimed. */
	opened: boolean;
	timer?: ReturnType<typeof setTimeout>;
};

/**
 * Shared by every provider built for one session. `on_time` is the hook
 * /usage reads from: it is called once each time a sandbox stops or is
 * deleted.
 */
export class SandboxLimits {
	readonly #open = new Map<string, OpenSandbox>();

	/** Set again from the settings before an open, so F2 applies. */
	limit: number;
	/** Absent: no stop of svarness's own; the provider's applies. */
	longest_life_ms: number | undefined;
	readonly on_time: (time: SandboxTime) => void;
	readonly now: () => number;

	constructor(
		limit: number,
		longest_life_ms: number | undefined,
		on_time: (time: SandboxTime) => void = () => {},
		now: () => number = Date.now,
	) {
		this.limit = limit;
		this.longest_life_ms = longest_life_ms;
		this.on_time = on_time;
		this.now = now;
	}

	/** Sandboxes open now, with their time so far. */
	running(): SandboxTime[] {
		const now = this.now();

		return [...this.#open].map(([name, open]) => ({
			provider: open.provider,
			name,
			started: open.started,
			ms: now - open.started,
		}));
	}

	/**
	 * Counts `name` as open before the provider is asked, so two opens at
	 * once cannot pass the limit. Throws when it would pass it.
	 */
	claim(provider: string, name: string) {
		if (this.#open.has(name)) return;

		if (this.#open.size >= this.limit)
			throw new Error(
				`Sandboxes at once (F2) allows ${this.limit}, and that many are open. Wait for an agent to finish or stop one.`,
			);
		this.#open.set(name, {
			provider,
			started: this.now(),
			opened: false,
		});
	}

	/** A claim whose open failed: nothing ran, so no time is recorded. */
	release(name: string) {
		const open = this.#open.get(name);

		if (open && !open.opened) this.#open.delete(name);
	}

	/** Starts the clock and the longest-life stop. */
	opened(name: string, stop: () => void) {
		const open = this.#open.get(name);

		if (!open || open.opened) return;

		open.started = this.now();
		open.opened = true;

		if (this.longest_life_ms === undefined) return;
		open.timer = setTimeout(stop, this.longest_life_ms);
		// A pending stop does not keep svarness running.
		open.timer.unref();
	}

	closed(name: string) {
		const open = this.#open.get(name);

		if (!open) return;
		clearTimeout(open.timer);
		this.#open.delete(name);
		this.on_time({
			provider: open.provider,
			name,
			started: open.started,
			ms: this.now() - open.started,
		});
	}
}

/** `provider` within `limits`: opens are counted, and stopped at the longest life. */
export function managed(
	provider: SandboxProvider,
	limits: SandboxLimits,
): SandboxProvider {
	const wrap = (sandbox: Sandbox): Sandbox => ({
		...sandbox,
		stop: async () => {
			limits.closed(sandbox.name);
			await sandbox.stop();
		},
		destroy: async () => {
			limits.closed(sandbox.name);
			await sandbox.destroy();
		},
	});

	return {
		id: provider.id,
		async open(name, signal) {
			limits.claim(provider.id, name);
			let sandbox: Sandbox;

			try {
				sandbox = wrap(await provider.open(name, signal));
			} catch (cause) {
				limits.release(name);
				throw cause;
			}

			// A failed stop is left to the provider's own: Daytona's idle stop,
			// Docker's longest life.
			limits.opened(name, () => {
				sandbox.stop().catch(() => undefined);
			});

			return sandbox;
		},
		list: () => provider.list(),
		exists: provider.exists && ((name) => provider.exists!(name)),
		async remove(name) {
			limits.closed(name);
			await provider.remove(name);
		},
	};
}

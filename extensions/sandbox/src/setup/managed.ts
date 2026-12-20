import type { Sandbox, SandboxProvider } from '../contracts.ts';

export type SandboxTime = {
	provider: string;
	name: string;
	started: number;
	ms: number;
};

type OpenSandbox = {
	provider: string;
	started: number;
	opened: boolean;
	timer?: ReturnType<typeof setTimeout>;
};

export class SandboxLimits {
	readonly #open = new Map<string, OpenSandbox>();

	limit: number;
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

	running(): SandboxTime[] {
		const now = this.now();

		return [...this.#open].map(([name, open]) => ({
			provider: open.provider,
			name,
			started: open.started,
			ms: now - open.started,
		}));
	}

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

	release(name: string) {
		const open = this.#open.get(name);

		if (open && !open.opened) this.#open.delete(name);
	}

	opened(name: string, stop: () => void) {
		const open = this.#open.get(name);

		if (!open || open.opened) return;

		open.started = this.now();
		open.opened = true;

		if (this.longest_life_ms === undefined) return;
		open.timer = setTimeout(stop, this.longest_life_ms);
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

			limits.opened(name, () => {
				sandbox.stop().catch(() => undefined);
			});

			return sandbox;
		},
		list: () => provider.list(),
		exists: (name) => provider.exists(name),
		async remove(name) {
			limits.closed(name);
			await provider.remove(name);
		},
	};
}

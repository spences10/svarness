import {
	find_provider,
	forget_sandbox_key,
	keyed_providers,
	left_over,
	read_sandbox_keys,
	sandbox_keys_path,
	sandbox_plan,
	sandbox_providers,
	save_sandbox_key,
	type LeftOver,
	type LeftSandbox,
	type SandboxPlan,
	type SandboxSettings,
} from '@svarness/sandbox';
import { dirname, join } from 'node:path';

// The sandbox keys, settings and clean-up of one live session. Spawning
// agents in a sandbox (#134's wiring) builds its providers from `plan()`
// with build_providers.
export class SandboxSetup {
	readonly path: string;
	// Where a provider may keep state on this machine.
	readonly folder: string;
	readonly #cwd: string;
	readonly #settings?: () => SandboxSettings;

	constructor(live: {
		auth_path: string;
		cwd: string;
		sandbox?: () => SandboxSettings;
	}) {
		this.path = sandbox_keys_path(live.auth_path);
		this.folder = join(dirname(live.auth_path), 'sandboxes');
		this.#cwd = live.cwd;
		this.#settings = live.sandbox;
	}

	keys = () => read_sandbox_keys(this.path);

	// Providers that take a key, for /sandbox key.
	keyed_entries = () => sandbox_providers.filter((e) => e.key);

	// Undefined without settings (tests).
	plan(): SandboxPlan | undefined {
		const settings = this.#settings?.();

		return settings && sandbox_plan(this.keys(), settings);
	}

	// Checks the key's shape, then stores it. Returns the provider's label.
	save(id: string, key: string) {
		const entry = find_provider(id);

		if (!entry?.key) throw new Error(`No sandbox provider ${id}.`);

		if (!key) throw new Error(`${entry.label} needs a key.`);
		const wrong = entry.key.check?.(key);

		if (wrong) throw new Error(wrong);
		save_sandbox_key(this.path, id, key);

		return entry.label;
	}

	forget = (id: string) => forget_sandbox_key(this.path, id);

	// This workspace's sandboxes at every provider with a key. No agent
	// runs in a sandbox yet, so none is live.
	async left_over(): Promise<LeftOver> {
		const keys = this.keys();

		if (!Object.keys(keys).length)
			return { sandboxes: [], failed: [] };

		return left_over(
			await keyed_providers(keys, this.folder),
			this.#cwd,
		);
	}

	// Deletes them; one already gone counts as deleted.
	async remove(sandboxes: readonly LeftSandbox[]) {
		const providers = await keyed_providers(this.keys(), this.folder);

		await Promise.all(
			sandboxes.map((s) => {
				const built = providers.find(
					(p) => p.entry.id === s.provider,
				);

				if (!built)
					throw new Error(
						`No ${s.label} key: /sandbox key ${s.provider}.`,
					);

				return built.provider.remove(s.name);
			}),
		);
	}
}

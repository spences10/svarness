import {
	build_providers,
	find_provider,
	forget_sandbox_key,
	keyed_providers,
	left_over,
	open_sandbox_workspace,
	read_sandbox_keys,
	recover_sandbox,
	sandbox_keys_path,
	sandbox_plan,
	sandbox_providers,
	sandbox_text,
	SandboxLimits,
	save_sandbox_key,
	type LeftOver,
	type LeftSandbox,
	type SandboxPlan,
	type SandboxPortsOptions,
	type SandboxSettings,
} from '@svarness/sandbox';
import type { SandboxPlaces } from '@svarness/team';
import { dirname, join } from 'node:path';

/** What deleting left-over sandboxes did. */
export type Removed = {
	deleted: number;
	/** Branches their changes came back on. */
	branches: string[];
	/** Sandboxes kept because their changes could not come back, and why. */
	kept: { sandbox: LeftSandbox; error: string }[];
};

// The sandbox keys, settings and clean-up of one live session, and the
// sandboxes agents are started in (agent_spawn's workspace).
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

	// Every sandbox agents open this session shares it. Its on_time is
	// the /usage hook (setup/managed.ts); nothing records sandbox time yet.
	readonly limits = new SandboxLimits(Infinity, undefined);

	// Agents whose sandbox is open, so clean-up skips them. Set once the
	// team exists (live-model.ts).
	live: () => ReadonlySet<string> = () => new Set();

	keys = () => read_sandbox_keys(this.path);

	// Providers that take a key, for /sandbox key.
	keyed_entries = () => sandbox_providers.filter((e) => e.key);

	// Undefined without settings (tests).
	plan(): SandboxPlan | undefined {
		const settings = this.#settings?.();

		return settings && sandbox_plan(this.keys(), settings);
	}

	// What the team offers: ready providers, what the model is told about
	// them, and an agent's sandbox. A keys file that fails its checks
	// offers none; /sandbox says why.
	places(options: SandboxPortsOptions): SandboxPlaces {
		const ready = () => {
			try {
				return this.plan()?.ready ?? [];
			} catch {
				return [];
			}
		};

		return {
			providers: () => ready().map((r) => r.entry.id),
			text: () => sandbox_text(ready()),
			open: async (id, name) => {
				const settings = this.#settings?.();
				const found = ready().find((r) => r.entry.id === id);

				if (!settings || !found)
					throw new Error(`No sandbox provider ${id} is ready.`);
				this.limits.limit = settings.limit;
				this.limits.longest_life_ms = settings.longest_life_ms;

				const [built] = await build_providers(
					[found],
					this.folder,
					this.limits,
				);

				return open_sandbox_workspace(
					this.#cwd,
					built.provider,
					name,
					options,
				);
			},
		};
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

	// This workspace's sandboxes at every provider with a key, except
	// those of this session's live agents.
	async left_over(): Promise<LeftOver> {
		const keys = this.keys();

		if (!Object.keys(keys).length)
			return { sandboxes: [], failed: [] };

		return left_over(
			await keyed_providers(keys, this.folder),
			this.#cwd,
			this.live(),
		);
	}

	// Brings each one's changes back as a branch, then deletes it. One
	// whose changes cannot come back is kept, never deleted.
	async remove(sandboxes: readonly LeftSandbox[]): Promise<Removed> {
		const providers = await keyed_providers(this.keys(), this.folder);
		const removed: Removed = { deleted: 0, branches: [], kept: [] };

		await Promise.all(
			sandboxes.map(async (sandbox) => {
				const built = providers.find(
					(p) => p.entry.id === sandbox.provider,
				);

				const recovered = built
					? await recover_sandbox(this.#cwd, built.provider, sandbox)
					: {
							ok: false as const,
							error: `no ${sandbox.label} key: /sandbox key ${sandbox.provider}`,
						};

				if (!recovered.ok)
					return removed.kept.push({
						sandbox,
						error: recovered.error,
					});
				removed.deleted += 1;

				if (recovered.branch) removed.branches.push(recovered.branch);
			}),
		);

		return removed;
	}
}

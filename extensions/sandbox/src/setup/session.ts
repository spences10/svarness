import type { ExtensionSandboxProvider } from '@svarness/domain/extension-sandbox';
import { box_context, type AgentContext } from '@svarness/model';
import { dirname, join } from 'node:path';
import {
	open_sandbox_workspace,
	recover_sandbox,
	type Recovered,
} from '../agent-workspace.ts';
import { Probes } from '../probe/probes.svelte.ts';
import { sandbox_probes_path } from '../probe/results.ts';
import type { ProbeRun } from '../probe/run.ts';
import {
	sandbox_providers,
	type ProviderEntry,
} from '../providers/index.ts';
import { validate_sandbox_providers } from '../providers/registered.ts';
import { sandbox_text } from './describe.ts';
import {
	forget_sandbox_key,
	read_sandbox_keys,
	sandbox_keys_path,
	save_sandbox_key,
} from './keys.ts';
import { SandboxLimits } from './managed.ts';
import { claim_owner, other_owner } from './owners.ts';
import {
	build_providers,
	cleanup_providers,
	sandbox_plan,
	type BuiltProvider,
	type SandboxPlan,
	type SkippedProvider,
} from './plan.ts';
import type { SandboxSettings } from './settings.ts';
import {
	left_over,
	sandbox_name,
	workspace_id,
	type LeftOver,
	type LeftSandbox,
} from './workspace.ts';

export type Removed = {
	deleted: number;
	branches: string[];
	kept: { sandbox: LeftSandbox; error: string }[];
};

export class SandboxSetup {
	readonly path: string;
	readonly folder: string;
	readonly owners: string;
	readonly #cwd: string;
	readonly session: () => string | undefined;
	readonly #settings?: () => SandboxSettings;
	readonly #providers: ProviderEntry[];
	readonly prompt_left_over: () => boolean;

	constructor(live: {
		auth_path: string;
		cwd: string;
		session?: () => string | undefined;
		sandbox?: () => SandboxSettings;
		sandbox_prompt?: () => boolean;
		probe?: ProbeRun['probe'];
		providers?: readonly ProviderEntry[];
	}) {
		this.#providers = [...(live.providers ?? sandbox_providers)];
		this.path = sandbox_keys_path(live.auth_path);
		this.folder = join(dirname(live.auth_path), 'sandboxes');
		this.owners = join(dirname(live.auth_path), 'sandbox-owners');
		this.#cwd = live.cwd;
		this.session = live.session ?? (() => undefined);
		this.#settings = live.sandbox;
		this.prompt_left_over = live.sandbox_prompt ?? (() => true);
		this.probes = new Probes({
			path: sandbox_probes_path(live.auth_path),
			folder: this.folder,
			keys: () => this.keys(),
			settings: () => this.#settings?.(),
			probe: live.probe,
			entries: this.providers,
		});

		const prefix = `${workspace_id(live.cwd)}-`;

		this.limits = new SandboxLimits(Infinity, undefined, (time) => {
			const agent = time.name.slice(prefix.length);

			this.#closed.set(
				agent,
				(this.#closed.get(agent) ?? 0) + time.ms,
			);
		});
	}

	get providers(): readonly ProviderEntry[] {
		return this.#providers;
	}

	add_providers(inputs: readonly ExtensionSandboxProvider[]) {
		const added = validate_sandbox_providers(inputs, this.providers);
		this.#providers.push(...added);

		return () => {
			for (const entry of added) {
				const at = this.#providers.indexOf(entry);

				if (at !== -1) this.#providers.splice(at, 1);
			}
		};
	}

	readonly probes: Probes;

	readonly limits: SandboxLimits;
	readonly #closed = new Map<string, number>();

	time_of(agent: string): number | undefined {
		const prefix = `${workspace_id(this.#cwd)}-`;

		const running = this.limits
			.running()
			.filter((open) => open.name === prefix + agent);

		if (!this.#closed.has(agent) && !running.length) return;

		return (
			(this.#closed.get(agent) ?? 0) +
			running.reduce((sum, open) => sum + open.ms, 0)
		);
	}

	live: () => ReadonlySet<string> = () => new Set();

	keys = () => read_sandbox_keys(this.path);

	keyed_entries = () => this.providers.filter((e) => e.key);

	settings = () => this.#settings?.();

	plan(): SandboxPlan | undefined {
		const settings = this.#settings?.();

		return (
			settings &&
			sandbox_plan(
				this.keys(),
				settings,
				this.providers,
				this.probes.results,
			)
		);
	}

	places(context?: () => AgentContext) {
		const user_context =
			context &&
			((top: string) =>
				box_context(context(), { repo: top, root: '/' }).copies);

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
			open: async (id: string, name: string) => {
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
					this.session(),
				);

				const release = claim_owner(
					this.owners,
					sandbox_name(this.#cwd, name),
				);

				try {
					const opened = await open_sandbox_workspace(
						this.#cwd,
						built.provider,
						name,
						{
							user_context: settings.user_files
								? user_context
								: undefined,
							image: found.options.image
								? {
										name: found.options.image,
										contents: found.image_contents,
									}
								: undefined,
						},
					);

					return {
						...opened,
						close: () => opened.close().finally(release),
					};
				} catch (cause) {
					release();
					throw cause;
				}
			},
		};
	}

	save(id: string, key: string) {
		const entry = this.providers.find((one) => one.id === id);

		if (!entry?.key) throw new Error(`No sandbox provider ${id}.`);

		if (!key) throw new Error(`${entry.label} needs a key.`);
		const wrong = entry.key.check?.(key);

		if (wrong) throw new Error(wrong);
		save_sandbox_key(this.path, id, key);
		this.probes.soon();

		return entry.label;
	}

	forget(id: string) {
		return forget_sandbox_key(this.path, id);
	}

	#in_other_window = (name: string) =>
		other_owner(this.owners, name) !== undefined;

	#cleanup() {
		return cleanup_providers(
			this.keys(),
			this.folder,
			this.providers,
			this.settings(),
		);
	}

	async left_over(session?: string): Promise<LeftOver> {
		return left_over(
			await this.#cleanup(),
			this.#cwd,
			this.live(),
			this.#in_other_window,
			this.probes.running,
			session,
		);
	}

	async #recover(
		built: BuiltProvider | SkippedProvider | undefined,
		sandbox: LeftSandbox,
	): Promise<Recovered> {
		if (!built)
			return {
				ok: false,
				error: this.keyed_entries().some(
					(entry) => entry.id === sandbox.provider,
				)
					? `no ${sandbox.label} key: /sandbox key ${sandbox.provider}`
					: `Sandbox provider ${sandbox.provider} is unavailable.`,
			};

		if ('reason' in built) return { ok: false, error: built.reason };

		if (!sandbox.probe)
			return recover_sandbox(this.#cwd, built.provider, sandbox);

		try {
			await built.provider.remove(sandbox.name);

			return { ok: true };
		} catch (cause) {
			return {
				ok: false,
				error: cause instanceof Error ? cause.message : String(cause),
			};
		}
	}

	async remove(sandboxes: readonly LeftSandbox[]): Promise<Removed> {
		const providers = await this.#cleanup();
		const removed: Removed = { deleted: 0, branches: [], kept: [] };

		await Promise.all(
			sandboxes.map(async (sandbox) => {
				if (this.#in_other_window(sandbox.name))
					return removed.kept.push({
						sandbox,
						error: 'an agent in another svarness window is using it',
					});

				const built = providers.find(
					(p) => p.entry.id === sandbox.provider,
				);

				const recovered = await this.#recover(built, sandbox);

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

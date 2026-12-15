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
	// Who owns each open sandbox (owners.ts); beside `folder`, which a
	// provider may list as its sandboxes.
	readonly owners: string;
	readonly #cwd: string;
	readonly session: () => string | undefined;
	readonly #settings?: () => SandboxSettings;
	readonly #providers: ProviderEntry[];
	// Settles after the initial extension files have registered.
	ready?: Promise<void>;
	// Whether start offers to clean up the sandboxes left over.
	readonly prompt_left_over: () => boolean;

	constructor(live: {
		auth_path: string;
		cwd: string;
		session?: () => string | undefined;
		sandbox?: () => SandboxSettings;
		// Open the clean-up panel at start (F2 Approvals). Absent: open it.
		sandbox_prompt?: () => boolean;
		// Tests probe without a provider.
		probe?: ProbeRun['probe'];
		// The providers agents may use. Tests pass their own; the app
		// uses the registry.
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

		// on_time is the /usage hook (setup/managed.ts): the time of each
		// sandbox closed this session, added up per agent.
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

	// Probes of the listed images: results beside the keys, run in the
	// background (../probe/probes.svelte.ts).
	readonly probes: Probes;

	// Every sandbox agents open this session shares it.
	readonly limits: SandboxLimits;
	readonly #closed = new Map<string, number>();

	// How long an agent's sandboxes were open this session, including one
	// open now; undefined when it had none.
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

	// Agents whose sandbox is open, so clean-up skips them. Set once the
	// team exists (live-model.ts).
	live: () => ReadonlySet<string> = () => new Set();

	keys = () => read_sandbox_keys(this.path);

	// Providers that take a key, for /sandbox key.
	keyed_entries = () => this.providers.filter((e) => e.key);

	// The sandbox settings (F2); undefined without them (tests).
	settings = () => this.#settings?.();

	// Undefined without settings (tests).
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

	// What the team offers: ready providers, what the model is told about
	// them, and an agent's sandbox. A keys file that fails its checks
	// offers none; /sandbox says why.
	places(
		// The user's files outside the repository the agent's prompt names.
		context?: () => AgentContext,
	) {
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

				// Claimed before the provider is asked, so another window's
				// clean-up never sees it unowned.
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
							// Read at each open, so Sandbox user files applies to the next.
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

					// Held until the changes are back and it is deleted; a sandbox
					// kept after a failed hand-back is clean-up's again.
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

	// Checks the key's shape, then stores it. Returns the provider's label.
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

	// Another svarness window's running agent is using it.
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

	// This workspace's sandboxes except those of this session's live
	// agents and other windows' (owners.ts).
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

	// A probe's sandbox holds no work: deleted without bringing back.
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

	// Brings each one's changes back as a branch, then deletes it. One
	// whose changes cannot come back is kept, never deleted.
	async remove(sandboxes: readonly LeftSandbox[]): Promise<Removed> {
		const providers = await this.#cleanup();
		const removed: Removed = { deleted: 0, branches: [], kept: [] };

		await Promise.all(
			sandboxes.map(async (sandbox) => {
				// It may have been opened since the list was made.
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

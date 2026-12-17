import { extension_secrets } from '@svarness/app/extensions/credentials';
import {
	installed_entries,
	package_folder,
	package_records,
	personal_home,
	project_home,
} from '@svarness/app/extensions/package-store';
import {
	extension_audio,
	extension_session,
	type CommandSession,
} from '@svarness/app/extensions/session';
import type {
	ExtensionCommand,
	LiveContext,
} from '@svarness/app/extensions/types';
import { ExtensionSettings } from '@svarness/app/settings/extension-settings.svelte';
import { extension_ui, type Questions } from '@svarness/ask-user';
import type {
	ExtensionResult,
	HookedCall,
	ToolHooks,
} from '@svarness/domain';
import type { ExtensionContext } from '@svarness/domain/extension-api';
import type { ExtensionsInfo } from '@svarness/model';
import { homedir } from 'node:os';
import {
	basename,
	dirname,
	join,
	relative,
	resolve,
	sep,
} from 'node:path';
import { SvelteMap } from 'svelte/reactivity';
import * as v from 'valibot';
import { prompt_user, type ExtensionHost } from '../extension.ts';
import {
	extension_files,
	load_error,
	load_extensions,
	type ExtensionFile,
} from './load.ts';
import { UserExtensions } from './registry.ts';

type FileScope = ExtensionsInfo['folders'][number]['scope'] | '-e';

const edit_tools = ['edit_file', 'write_file'];

export const user_extensions_folder = (auth_path: string) =>
	join(personal_home(auth_path), 'extensions');

export const project_extensions_folder = (cwd: string) =>
	join(project_home(cwd), 'extensions');

export class UserSlot {
	readonly found: UserExtensions;
	ready: Promise<void> = Promise.resolve();
	readonly hooks: ToolHooks;
	readonly #cwd: string;
	readonly #auth_path: string;
	readonly status = new SvelteMap<string, string>();
	#status_session?: AbortSignal;
	host?: Partial<ExtensionHost>;
	command_host?: CommandSession;
	session_signal?: () => AbortSignal;
	readonly #questions?: Questions;
	readonly #settings: ExtensionSettings;
	readonly #named: string[];
	readonly #shipped = new Set<string>();
	readonly #personal: string;
	readonly #project: string;
	readonly #trusted: () => boolean;

	constructor(live: LiveContext) {
		this.#cwd = live.cwd;
		this.#auth_path = live.auth_path;
		this.#questions = live.questions;
		this.#settings = live.extensions ?? new ExtensionSettings();
		this.#personal = user_extensions_folder(live.auth_path);
		this.#project = project_extensions_folder(live.cwd);
		this.#trusted = () => live.trust?.trusted() === true;
		this.#named = (live.extension_files ?? []).map((file) =>
			resolve(live.cwd, file),
		);
		this.found = new UserExtensions(
			live.cwd,
			this.#settings,
			live.trust,
			dirname(live.auth_path),
			live.interactive,
		);
		this.found.conversation = () => this.host?.conversation?.();
		this.found.ui = (source, signal) =>
			this.context(signal, source).ui;
		this.found.add_themes = live.add_themes;

		const hooks = this.found.hooks(
			() => this.ready,
			(signal, source) => this.context(signal, source),
		);

		this.hooks = {
			before: (call, signal) => hooks.before!(call, signal),
			after: async (call, result, signal) => {
				const text = await hooks.after?.(call, result, signal);
				const note = await this.#edit_note(call, result.is_error);

				return note ? `${text ?? result.text}\n\n${note}` : text;
			},
		};
	}

	set notify(report: (text: string) => void) {
		this.found.notify = report;
	}

	get commands(): readonly ExtensionCommand[] {
		return this.found.commands;
	}

	context(
		turn: AbortSignal | undefined,
		source: string,
		after?: (() => void)[],
	): ExtensionContext {
		const signals = [this.found.signal];

		if (turn) signals.push(turn);
		const session = this.session_signal?.();

		if (session) signals.push(session);

		const signal =
			signals.length === 1 ? signals[0] : AbortSignal.any(signals);

		return {
			cwd: this.#cwd,
			signal,
			secrets: extension_secrets(
				this.#auth_path,
				this.found.identity(source),
				signal,
			),
			composer: turn ? undefined : this.host?.draft?.(signal),
			audio:
				!turn && this.command_host && this.host?.main?.()
					? extension_audio(
							this.command_host,
							signal,
							() => !!this.host?.main?.(),
						)
					: undefined,
			session:
				after && this.command_host
					? extension_session(this.command_host, signal)
					: undefined,
			after_command(callback) {
				if (!after) throw new Error('Only commands can defer work.');
				after.push(callback);
			},
			ui: {
				...extension_ui(this.#questions, signal, (text) =>
					this.found.notify(text),
				),
				panel: async (spec, cancel) => {
					if (!this.host?.open_panel) return;

					return prompt_user(
						this.host.open_panel,
						spec,
						cancel ? AbortSignal.any([signal, cancel]) : signal,
					);
				},
				open_agents: (name) => {
					signal.throwIfAborted();

					if (!after || !this.host?.open_agents)
						throw new Error('Agents are unavailable.');
					this.host.open_agents(name);
				},
			},
			set_status: (text) => {
				if (signal.aborted) return;

				if (session && session !== this.#status_session) {
					this.#status_session = session;
					session.addEventListener(
						'abort',
						() => this.status.clear(),
						{ once: true },
					);
				}

				if (text) this.status.set(source, text);
				else this.status.delete(source);
			},
		};
	}

	#entry(path: string) {
		const file = resolve(
			this.#cwd,
			path === '~' || path.startsWith('~/')
				? homedir() + path.slice(1)
				: path,
		);

		if (this.#named.includes(file))
			return { file, scope: '-e' as const };

		for (const { path: folder, scope } of this.info().folders) {
			const [top, ...rest] = relative(folder, file).split(sep);

			if (!top || top === '..' || rest.includes('..')) continue;

			const entries = extension_files(folder);

			const entry =
				entries.find((found) => found.file === file) ??
				entries.find((found) =>
					found.file.startsWith(join(folder, top) + sep),
				);

			if (entry) return { ...entry, scope };
		}

		return undefined;
	}

	async #edit_note(call: HookedCall, is_error: boolean) {
		if (
			is_error ||
			this.found.signal.aborted ||
			!edit_tools.includes(call.name)
		)
			return undefined;
		const { path } = call.input;

		const entry = v.is(v.string(), path)
			? this.#entry(path)
			: undefined;

		if (!entry) return undefined;
		const { file, scope } = entry;

		if (
			!this.#active(entry, scope) ||
			this.#settings.list.some(
				(row) => row.id === this.found.identity(file) && !row.enabled,
			)
		)
			return undefined;

		const error = await load_error(
			file,
			this.#cwd,
			dirname(this.#auth_path),
		);

		this.found.notify(
			error === undefined
				? `Extension changed: ${file}. /reload applies it.`
				: `Extension changed: ${file}, and it does not load. /extensions shows why after /reload.`,
		);

		return error === undefined
			? `The extension ${file} still loads. It takes effect when the user runs /reload.`
			: `The extension ${file} does not load: ${error}\nFix it; until it loads, /reload leaves it out.`;
	}

	info(): ExtensionsInfo {
		const { loaded, failed } = this.found;

		return {
			folders: [
				{ path: this.#personal, scope: 'user' },
				...(this.#trusted()
					? [{ path: this.#project, scope: 'project' as const }]
					: []),
			],
			loaded: loaded.filter(
				(file) => !this.#shipped.has(this.found.identity(file)),
			),
			skill_dirs: this.found.skill_dirs,
			failed: [...failed],
		};
	}

	#active({ file, pkg }: ExtensionFile, scope: FileScope) {
		if (scope === 'user' && pkg?.bundled) {
			const { id, label, hint, live_tools } = pkg.bundled;

			if (this.#shipped.has(id)) return false;
			this.found.package_ids.set(file, id);

			return (
				this.#settings.add(id, label, hint, live_tools) || live_tools
			);
		}

		const name =
			pkg?.name ??
			(/^index\.[jt]s$/.test(basename(file))
				? basename(dirname(file))
				: basename(file));

		return this.#settings.add(file, `${name} (${scope})`, file);
	}

	#load(
		files: readonly ExtensionFile[],
		scope: FileScope,
		records: string[] = [],
	) {
		const active = files.flatMap((entry) =>
			this.#active(entry, scope) ? [entry.file] : [],
		);

		for (const record of records) {
			try {
				for (const { file, id, label } of installed_entries(record)) {
					this.found.package_ids.set(file, id);

					if (this.#settings.add(id, `${label} (${scope})`, file))
						active.push(file);
				}
			} catch (error) {
				this.found.failed.push({
					file: record,
					error: String(error),
				});
			}
		}

		this.#enqueue(active);
	}

	load_shipped(id: string, files: readonly string[]) {
		this.#shipped.add(id);

		for (const file of files) this.found.package_ids.set(file, id);

		this.#enqueue(files);
	}

	#enqueue(files: readonly string[]) {
		this.ready = this.ready.then(() =>
			load_extensions(this.found, files),
		);
	}

	#records(folder: string) {
		const file = package_folder(dirname(folder));

		try {
			return package_records(file);
		} catch (error) {
			this.found.failed.push({ file, error: String(error) });

			return [];
		}
	}

	load(trust: LiveContext['trust']) {
		this.#load(
			extension_files(this.#personal),
			'user',
			this.#records(this.#personal),
		);
		this.#load(
			this.#named.map((file) => ({ file })),
			'-e',
		);

		const project = this.#records(this.#project);

		const trusted = () => {
			if (this.#trusted())
				this.#load(
					extension_files(this.#project),
					'project',
					project,
				);
		};

		trusted();

		if (trust) {
			const stop = trust.listen(trusted);
			this.found.signal.addEventListener('abort', stop, {
				once: true,
			});

			if (project.length || extension_files(this.#project).length)
				trust.ask('This project adds extensions.');
		}
	}

	describe() {
		const { loaded, failed } = this.info();
		const state = (on: boolean) => (on ? 'On' : 'Off');

		return [
			...this.#settings.list.map(({ label, active, enabled }) => {
				const pending =
					active === enabled
						? ''
						: ` → ${state(enabled)} after /reload`;

				return `${label}: ${state(active)}${pending}`;
			}),
			'Change extensions in F2. Run /reload to apply changes.',
			loaded.length
				? `Loaded:\n${loaded.map((file) => `- ${file}`).join('\n')}`
				: 'No extensions of your own are loaded.',
			...failed.map(
				({ file, error }) => `Failed: ${file}\n  ${error}`,
			),
		].join('\n');
	}

	async report(files: readonly string[], signal: AbortSignal) {
		await this.ready;

		return this.found.report(files, (source) =>
			this.context(signal, source),
		);
	}

	async run(name: string, args: string): Promise<ExtensionResult> {
		const entry = this.found.command(name);

		if (!entry) return { kind: 'done' };
		const callbacks: (() => void)[] = [];
		const ctx = this.context(undefined, entry.file, callbacks);

		try {
			await this.ready;

			if (ctx.signal.aborted) return { kind: 'done' };
			const text = await entry.command.run(args, ctx);

			if (ctx.signal.aborted) return { kind: 'done' };

			const after = () => {
				for (const run of callbacks.splice(0)) {
					if (ctx.signal.aborted) break;
					run();
				}
			};

			const result: ExtensionResult = v.is(v.string(), text)
				? { kind: 'message', text }
				: { kind: 'done' };

			if (callbacks.length) result.after = after;

			return result;
		} catch (error) {
			if (!ctx.signal.aborted)
				this.found.notify(`/${name} failed: ${String(error)}`);
		}

		return { kind: 'done' };
	}
}

export function load_user_extensions(live: LiveContext) {
	const slot = new UserSlot(live);
	slot.load(live.trust);

	return slot;
}

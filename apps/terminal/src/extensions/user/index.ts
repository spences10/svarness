import { extension_secrets } from '@svarness/app/extensions/credentials';
import { extension_ui } from '@svarness/app/extensions/forms';
import {
	installed_entries,
	package_folder,
	package_records,
	personal_home,
	project_home,
} from '@svarness/app/extensions/package-store';
import { command_output } from '@svarness/app/extensions/registered-command';
import {
	extension_audio,
	extension_session,
	type CommandSession,
} from '@svarness/app/extensions/session';
import type { LiveContext } from '@svarness/app/extensions/types';
import type { Questions } from '@svarness/app/questions';
import { ExtensionSettings } from '@svarness/app/settings/extension-settings.svelte';
import type {
	CommandReport,
	ExtensionResult,
	HookedCall,
	ToolHooks,
} from '@svarness/domain';
import type { ExtensionContext } from '@svarness/domain/harness-api';
import type { ExtensionsInfo } from '@svarness/model';
import { expand_home } from '@svarness/rules';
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
import {
	prompt_user,
	show_view,
	type ExtensionHost,
} from '../extension.ts';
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
		this.found.current_session = (signal) => {
			if (!this.command_host) return;
			const session = this.session_signal?.();

			return extension_session(
				this.command_host,
				AbortSignal.any([
					this.found.signal,
					signal,
					...(session ? [session] : []),
				]),
			);
		};

		this.found.ui = (source, signal) =>
			this.context(signal, source).ui;
		this.found.secrets = (source, signal) =>
			extension_secrets(
				this.#auth_path,
				this.found.identity(source),
				signal,
			);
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

	get commands() {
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

		const id = this.found.identity(source);
		const open = this.host?.open_panel;

		const lifetime = (cancel?: AbortSignal) =>
			cancel ? AbortSignal.any([signal, cancel]) : signal;

		return {
			cwd: this.#cwd,
			signal,
			storage: this.#settings.storage(id, signal),
			secrets: extension_secrets(this.#auth_path, id, signal),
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
				view_conversation: (view) => {
					signal.throwIfAborted();

					if (!this.host?.view_conversation)
						throw new Error('Conversation view unavailable.');
					this.host.view_conversation(view, signal);
				},
				saved_conversations: () => {
					signal.throwIfAborted();

					return this.host?.saved_conversations?.() ?? [];
				},
				parent_conversation: () => {
					signal.throwIfAborted();

					return this.host?.parent_conversation?.();
				},
				resume_conversation: (id) => {
					signal.throwIfAborted();

					if (!this.host?.resume_conversation)
						throw new Error('Conversation unavailable.');
					this.host.resume_conversation(id);
				},
				panel: async (spec, cancel) => {
					if (!this.host?.open_panel) return;

					return prompt_user(
						this.host.open_panel,
						spec,
						lifetime(cancel),
					);
				},
				view:
					open &&
					((spec, cancel) => show_view(open, spec, lifetime(cancel))),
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
		const file = resolve(this.#cwd, expand_home(path, homedir()));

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
			this.found.secrets,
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
			loaded: [...loaded],
			skill_dirs: this.found.skill_dirs,
			failed: [...failed],
		};
	}

	#active({ file, name }: ExtensionFile, scope: FileScope) {
		const label =
			name ??
			(/^index\.[jt]s$/.test(basename(file))
				? basename(dirname(file))
				: basename(file));

		return this.#settings.add(file, `${label} (${scope})`, file);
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

		this.ready = this.ready.then(() =>
			load_extensions(this.found, active),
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

	describe(): CommandReport {
		const { loaded, failed } = this.info();
		const state = (on: boolean) => (on ? 'On' : 'Off');

		const rows = this.#settings.list.map(
			({ label, active, enabled }) => ({
				label,
				value:
					state(active) +
					(active === enabled
						? ''
						: ' → ' + state(enabled) + ' after /reload'),
				tone:
					active !== enabled
						? ('warning' as const)
						: active
							? ('success' as const)
							: ('muted' as const),
			}),
		);

		return {
			title: 'Extensions',
			summary:
				loaded.length + ' loaded · ' + failed.length + ' failed',
			sections: [
				{ rows },
				...failed.map(({ file, error }) => ({
					title: 'Failed: ' + file,
					rows: [{ label: error, tone: 'danger' as const }],
				})),
				loaded.length
					? {
							title: 'Loaded files · ' + loaded.length,
							collapsed: true,
							rows: loaded.map((label) => ({ label })),
						}
					: { text: 'No extensions of your own are loaded.' },
			],
			actions: [
				{ command: 'F2', description: 'Change extensions' },
				{ command: '/reload', description: 'Apply changes' },
			],
		};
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
			const output = await entry.command.run(args, ctx);

			if (ctx.signal.aborted) return { kind: 'done' };

			const after = () => {
				for (const run of callbacks.splice(0)) {
					if (ctx.signal.aborted) break;
					run();
				}
			};

			const text = command_output(output);

			const result: ExtensionResult =
				text !== undefined
					? { kind: 'message', text }
					: { kind: 'done' };

			if (callbacks.length) result.after = after;

			return result;
		} catch (error) {
			if (!ctx.signal.aborted) {
				const message = `/${name} failed: ${String(error)}`;
				this.found.notify(
					this.command_host?.chat.redact?.(message) ?? message,
				);
			}
		}

		return { kind: 'done' };
	}
}

export function load_user_extensions(live: LiveContext) {
	const slot = new UserSlot(live);
	slot.load(live.trust);

	return slot;
}

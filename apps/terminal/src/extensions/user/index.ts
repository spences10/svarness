import { user_commands } from '@svarness/app/extensions/commands';
import type {
	ExtensionCommand,
	LiveContext,
} from '@svarness/app/extensions/types';
import { ExtensionSettings } from '@svarness/app/settings/extension-settings.svelte';
import type { Questions } from '@svarness/ask-user';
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
import * as v from 'valibot';
import type { Extension } from '../extension.ts';
import {
	extension_files,
	load_error,
	load_extensions,
} from './load.ts';
import { UserExtensions } from './registry.ts';

const yes = 'Yes';

// An omitted option list is a text input. A selection always has choices.
async function ask(
	questions: Questions | undefined,
	signal: AbortSignal,
	question: string,
	options?: readonly string[],
) {
	if (!questions || signal.aborted) return undefined;

	if (
		options &&
		(!options.length ||
			options.some((label) => !label.trim()) ||
			new Set(options).size !== options.length)
	)
		throw new Error('Provide distinct, non-empty options.');

	const answer = await questions.ask_in_turn(
		{
			question,
			options: (options ?? []).map((label) => ({ label })),
			multiple: false,
			free_text: options === undefined,
		},
		signal,
	);

	return answer.kind === 'answered'
		? (answer.picked[0] ?? answer.text)
		: undefined;
}

type FileScope = ExtensionsInfo['folders'][number]['scope'] | '-e';

const edit_tools = ['edit_file', 'write_file'];

/** Where the user's own extensions live, beside their other svarness files. */
export const user_extensions_folder = (auth_path: string) =>
	join(dirname(auth_path), 'extensions');

/** Where a project's extensions live. They load only in a trusted folder. */
export const project_extensions_folder = (cwd: string) =>
	join(cwd, '.svarness', 'extensions');

// The user's extensions in one live session.
export class UserSlot {
	readonly found: UserExtensions;
	// Settles when the files found so far have loaded.
	ready: Promise<void> = Promise.resolve();
	readonly hooks: ToolHooks;
	readonly #cwd: string;
	readonly #questions?: Questions;
	readonly #settings: ExtensionSettings;
	readonly #named: string[];
	readonly #personal: string;
	readonly #project: string;
	readonly #trusted: () => boolean;

	constructor(live: LiveContext) {
		this.#cwd = live.cwd;
		this.#questions = live.questions;
		this.#settings = live.extensions ?? new ExtensionSettings();
		this.#personal = user_extensions_folder(live.auth_path);
		this.#project = project_extensions_folder(live.cwd);
		this.#trusted = () => live.trust?.trusted() === true;
		this.#named = (live.extension_files ?? []).map((file) =>
			resolve(live.cwd, file),
		);
		this.found = new UserExtensions(live.cwd, this.#settings);
		this.found.add_themes = live.add_themes;

		const hooks = this.found.hooks(
			() => this.ready,
			(signal) => this.context(signal),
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

	context(turn?: AbortSignal): ExtensionContext {
		const lifetime = this.found.signal;

		const signal = turn
			? AbortSignal.any([turn, lifetime])
			: lifetime;

		const question = (text: string, options?: readonly string[]) =>
			ask(this.#questions, signal, text, options);

		return {
			cwd: this.#cwd,
			signal,
			ui: {
				confirm: async (text, detail) =>
					(await question(detail ? `${text}\n\n${detail}` : text, [
						yes,
						'No',
					])) === yes,
				select: question,
				input: (text) => question(text),
				notify: (text) => {
					if (!signal.aborted) this.found.notify(text);
				},
			},
		};
	}

	// The extension file an edit_file or write_file path belongs to: the
	// file itself, or the index of the folder extension it is in.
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

			const entry = extension_files(folder).find((found) =>
				rest.length
					? dirname(found) === join(folder, top)
					: found === file,
			);

			if (entry) return { file: entry, scope };
		}

		return undefined;
	}

	// Test edited files without replacing the running version. A probe imports
	// code too, so it must respect both trust and the switch in F2.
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
			!this.#active(file, scope) ||
			this.#settings.list.some(
				(row) => row.id === file && !row.enabled,
			)
		)
			return undefined;

		const error = await load_error(file, this.#cwd);

		this.found.notify(
			error === undefined
				? `Extension changed: ${file}. /reload applies it.`
				: `Extension changed: ${file}, and it does not load. /extensions shows why after /reload.`,
		);

		return error === undefined
			? `The extension ${file} still loads. It takes effect when the user runs /reload.`
			: `The extension ${file} does not load: ${error}\nFix it; until it loads, /reload leaves it out.`;
	}

	// The folders and files the model is told about.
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
			failed: [...failed],
		};
	}

	#active(file: string, scope: FileScope) {
		const name = /^index\.[jt]s$/.test(basename(file))
			? basename(dirname(file))
			: basename(file);

		return this.#settings.add(file, `${name} (${scope})`, file);
	}

	#load(files: readonly string[], scope: FileScope) {
		const active = files.flatMap((path) => {
			const file = resolve(path);

			return this.#active(file, scope) ? [file] : [];
		});

		this.ready = this.ready.then(() =>
			load_extensions(this.found, active),
		);
	}

	load(trust: LiveContext['trust']) {
		this.#load(extension_files(this.#personal), 'user');
		this.#load(this.#named, '-e');

		// Project files are code from whoever wrote the repository.
		const trusted = () => {
			if (this.#trusted())
				this.#load(extension_files(this.#project), 'project');
		};

		trusted();

		if (trust) {
			const stop = trust.listen(trusted);
			this.found.signal.addEventListener('abort', stop, {
				once: true,
			});

			if (extension_files(this.#project).length)
				trust.ask('.svarness/extensions adds extensions.');
		}
	}

	// What /extensions shows.
	describe() {
		const { loaded, failed } = this.found;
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

	async run(name: string, args: string): Promise<ExtensionResult> {
		await this.ready;

		if (name === 'extensions')
			return { kind: 'message', text: this.describe() };
		const command = this.found.command(name);

		if (!command) return { kind: 'done' };

		try {
			const text = await command.run(args, this.context());

			if (!this.found.signal.aborted && v.is(v.string(), text))
				return { kind: 'message', text };
		} catch (error) {
			this.found.notify(`/${name} failed: ${String(error)}`);
		}

		return { kind: 'done' };
	}
}

export const user: Extension<UserSlot> = {
	id: 'user',
	commands: user_commands,
	additional_commands: (slot) => slot?.commands ?? [],
	start(live) {
		const slot = new UserSlot(live);

		slot.load(live.trust);

		return slot;
	},
	tools: (slot) => slot?.found.tools ?? [],
	report: (slot) => async (files, signal) => {
		await slot.ready;

		return slot.found.report(files, slot.context(signal));
	},
	mount(host, slot) {
		if (!slot) return {};
		slot.notify = host.report;

		void slot.ready.then(() => {
			const { failed } = slot.found;

			if (failed.length)
				slot.found.notify(
					`${failed.length} extension${failed.length === 1 ? '' : 's'} failed to load. /extensions shows why.`,
				);
		});

		return {
			run: (name, args) => slot.run(name, args),
			dispose: () => slot.found.dispose(),
		};
	},
};

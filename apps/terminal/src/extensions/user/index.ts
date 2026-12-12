import { user_commands } from '@svarness/app/extensions/commands';
import type { Questions } from '@svarness/ask-user';
import type { HookedCall, ToolHooks } from '@svarness/core';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import * as v from 'valibot';
import type { Extension } from '../extension.ts';
import {
	extension_files,
	load_error,
	load_extensions,
} from './load.ts';
import { UserExtensions, type UserUi } from './registry.ts';

const yes = 'Yes';
const no = 'No';

// Yes or no on the shared question channel, after any question already
// waiting has been answered.
async function confirm(
	questions: Questions | undefined,
	question: string,
	detail: string | undefined,
	signal: AbortSignal,
) {
	if (!questions) return false;

	while (questions.pending && !signal.aborted)
		await new Promise<void>((free) => {
			const stop = questions.listen(() => {
				stop();
				free();
			});
		});

	const answer = await questions.ask(
		{
			question: detail ? `${question}\n\n${detail}` : question,
			options: [{ label: yes }, { label: no }],
			multiple: false,
			free_text: false,
			dismissed: 'counts as No',
		},
		signal,
	);

	return answer.kind === 'answered' && answer.picked[0] === yes;
}

// The folders extensions load from, and what loaded from them.
export type UserExtensionsInfo = {
	folders: { path: string; scope: 'user' | 'project' }[];
	loaded: string[];
	failed: { file: string; error: string }[];
};

const edit_tools = ['edit_file', 'write_file'];

// The user's extensions in one live session.
export class UserSlot {
	readonly found = new UserExtensions();
	// Settles when the files found so far have loaded.
	ready: Promise<void> = Promise.resolve();
	// Set once the app is mounted; until then a notice is dropped.
	notify: (text: string) => void = () => {};
	readonly hooks: ToolHooks;
	readonly #cwd: string;
	readonly #folders: { user: string; project: string };
	readonly #trusted: () => boolean;

	constructor(
		cwd: string,
		questions: Questions | undefined,
		folders: { user: string; project: string },
		trusted: () => boolean = () => false,
	) {
		this.#cwd = cwd;
		this.#folders = folders;
		this.#trusted = trusted;

		const ui = (signal: AbortSignal): UserUi => ({
			confirm: (question, detail) =>
				confirm(questions, question, detail, signal),
			notify: (text) => this.notify(text),
		});

		const hooks = this.found.hooks(
			() => this.ready,
			(signal) => ({ cwd, signal, ui: ui(signal) }),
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

	// The extension file an edit_file or write_file path belongs to: the
	// file itself, or the index of the folder extension it is in.
	#entry(path: string) {
		const file = resolve(
			this.#cwd,
			path === '~' || path.startsWith('~/')
				? homedir() + path.slice(1)
				: path,
		);

		const { loaded, failed } = this.found;

		if (loaded.includes(file) || failed.some((f) => f.file === file))
			return file;

		for (const folder of [
			this.#folders.user,
			this.#folders.project,
		]) {
			const [top, ...rest] = relative(folder, file).split(sep);

			if (!top || top === '..' || rest.includes('..')) continue;

			const entry = extension_files(folder).find((found) =>
				rest.length
					? dirname(found) === join(folder, top)
					: found === file,
			);

			if (entry) return entry;
		}

		return undefined;
	}

	// After the model edits an extension file: tell the user which, and
	// tell the model whether it still loads. The running session keeps the
	// version it loaded until /reload, which rebuilds the whole app and so
	// is the user's to run, not something to do in the middle of a turn.
	async #edit_note(call: HookedCall, is_error: boolean) {
		if (is_error || !edit_tools.includes(call.name)) return undefined;
		const { path } = call.input;

		const file = v.is(v.string(), path)
			? this.#entry(path)
			: undefined;

		if (!file) return undefined;

		const error = await load_error(file);

		this.notify(
			error === undefined
				? `Extension changed: ${file}. /reload applies it.`
				: `Extension changed: ${file}, and it does not load. /extensions shows why after /reload.`,
		);

		return error === undefined
			? `The extension ${file} still loads. It takes effect when the user runs /reload.`
			: `The extension ${file} does not load: ${error}\nFix it; until it loads, /reload leaves it out.`;
	}

	// The folders and files the model is told about.
	info(): UserExtensionsInfo {
		const { loaded, failed } = this.found;

		return {
			folders: [
				{ path: this.#folders.user, scope: 'user' },
				...(this.#trusted()
					? [
							{
								path: this.#folders.project,
								scope: 'project' as const,
							},
						]
					: []),
			],
			loaded: [...loaded],
			failed: [...failed],
		};
	}

	load(files: readonly string[]) {
		this.ready = this.ready.then(() =>
			load_extensions(this.found, files),
		);
	}

	// What /extensions shows.
	describe() {
		const { loaded, failed } = this.found;

		return [
			loaded.length
				? `Loaded:\n${loaded.map((file) => `- ${file}`).join('\n')}`
				: 'No extensions of your own are loaded.',
			...failed.map(
				({ file, error }) => `Failed: ${file}\n  ${error}`,
			),
		].join('\n');
	}
}

/** Where the user's own extensions live, beside their other svarness files. */
export const user_extensions_folder = (auth_path: string) =>
	join(dirname(auth_path), 'extensions');

/** Where a project's extensions live. They load only in a trusted folder. */
export const project_extensions_folder = (cwd: string) =>
	join(cwd, '.svarness', 'extensions');

// The user's own extensions, as Pi has them: files in a folder, each a
// function that registers handlers and tools (docs/extensions.md).
export const user: Extension<UserSlot> = {
	id: 'user',
	commands: user_commands,
	start(live) {
		const project = project_extensions_folder(live.cwd);

		const slot = new UserSlot(
			live.cwd,
			live.questions,
			{ user: user_extensions_folder(live.auth_path), project },
			() => live.trust?.trusted() === true,
		);

		slot.found.add_themes = live.add_themes;
		slot.load([
			...extension_files(user_extensions_folder(live.auth_path)),
			...(live.extension_files ?? []).map((file) =>
				resolve(live.cwd, file),
			),
		]);

		// A project's extensions are code from whoever wrote the repository.
		const trusted = () => {
			if (live.trust?.trusted() === true)
				slot.load(extension_files(project));
		};

		trusted();
		live.trust?.listen(trusted);

		if (extension_files(project).length)
			live.trust?.ask('.svarness/extensions adds extensions.');

		return slot;
	},
	tools: (slot) => slot?.found.tools ?? [],
	mount(host, slot) {
		if (!slot) return {};
		slot.notify = host.report;

		void slot.ready.then(() => {
			const { failed } = slot.found;

			if (failed.length)
				host.report(
					`${failed.length} extension${failed.length === 1 ? '' : 's'} failed to load. /extensions shows why.`,
				);
		});

		return {
			run: async () => {
				await slot.ready;

				return { kind: 'message', text: slot.describe() };
			},
		};
	},
	web: {
		terminal_only:
			'Extensions are files on this machine, loaded by the terminal app.',
	},
};

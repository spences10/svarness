import type { Questions } from '@svarness/ask-user';
import type { ToolHooks } from '@svarness/core';
import { dirname, join, resolve } from 'node:path';
import type { Extension } from '../extension.ts';
import { extension_files, load_extensions } from './load.ts';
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

// The user's extensions in one live session.
export class UserSlot {
	readonly found = new UserExtensions();
	// Settles when the files found so far have loaded.
	ready: Promise<void> = Promise.resolve();
	// Set once the app is mounted; until then a notice is dropped.
	notify: (text: string) => void = () => {};
	readonly hooks: ToolHooks;

	constructor(cwd: string, questions: Questions | undefined) {
		const ui = (signal: AbortSignal): UserUi => ({
			confirm: (question, detail) =>
				confirm(questions, question, detail, signal),
			notify: (text) => this.notify(text),
		});

		this.hooks = this.found.hooks(
			() => this.ready,
			(signal) => ({ cwd, signal, ui: ui(signal) }),
		);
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
	commands: [
		{
			id: 'extensions',
			label: '/extensions',
			description: 'List your own extensions and any that failed',
		},
	],
	start(live) {
		const slot = new UserSlot(live.cwd, live.questions);
		const project = project_extensions_folder(live.cwd);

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

import { composer_command } from '@svarness/core';
import type { ChatMessage, CommandRun } from '@svarness/domain';
import { opens_failed } from './format.ts';

type WithCommands = Pick<ChatMessage, 'commands' | 'role'>;

class OutputFold {
	#open = $state<boolean>();
	readonly #run: CommandRun;

	constructor(run: CommandRun) {
		this.#run = run;
	}

	get open() {
		return (
			this.#open ?? (!!this.#run.bang || opens_failed(this.#run))
		);
	}

	toggle = () => {
		this.#open = !this.open;
	};
}

const folds = new WeakMap<CommandRun, OutputFold>();

export function command_fold(run: CommandRun) {
	const existing = folds.get(run);

	if (existing) return existing;
	const fold = new OutputFold(run);
	folds.set(run, fold);

	return fold;
}

export function newest_run(messages: readonly WithCommands[]) {
	for (let i = messages.length - 1; i >= 0; i--) {
		const message = messages[i];

		if (message.role !== 'assistant' && !composer_command(message))
			continue;

		const run = message.commands?.findLast(
			(c) => c.status === 'running' || c.output,
		);

		if (run) return run;
	}
}

export function output_key(
	key: { ctrl: boolean; name: string },
	messages: readonly WithCommands[],
) {
	if (!key.ctrl || key.name !== 'o') return false;
	const run = newest_run(messages);

	if (run) command_fold(run).toggle();

	return !!run;
}

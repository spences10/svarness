import { error_text } from '@svarness/core';
import type { Choice } from './commands/commands.ts';
import { history_options } from './history-options.ts';
import type { AppServices } from './services.ts';

type HistoryHost = {
	services: () => AppServices | undefined;
	close: (message?: string, failed?: boolean) => void;
};

export class HistoryFlow {
	sessions = $state.raw<Choice[]>([]);
	readonly #host: HistoryHost;

	constructor(host: HistoryHost) {
		this.#host = host;
	}

	search(query: string) {
		try {
			this.sessions = history_options(this.#host.services(), query);
		} catch (error) {
			this.#host.close(error_text(error), true);
		}
	}

	open(option: Choice) {
		try {
			const services = this.#host.services();

			services?.resume_session(option.id);
			this.#host.close('Resumed · ' + option.label);
		} catch (error) {
			this.#host.close(error_text(error), true);
		}
	}
}

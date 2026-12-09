import { transcript_missing_text } from '@svarness/view';
import type { Choice } from './commands';
import { history_options } from './history-options';
import type { AppServices } from './services';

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
			this.#host.close(
				error instanceof Error ? error.message : String(error),
				true,
			);
		}
	}

	open(option: Choice) {
		try {
			const services = this.#host.services();

			if (option.agent_of !== undefined) {
				const saved = services?.agent_archive?.open(
					option.agent_of,
					option.id,
				);

				if (!saved) throw new Error(transcript_missing_text);

				return saved;
			}

			services?.resume_session(option.id);
			this.#host.close('Resumed · ' + option.label);
		} catch (error) {
			this.#host.close(
				error instanceof Error ? error.message : String(error),
				true,
			);
		}
	}
}

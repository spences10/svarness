import type { Choice } from './commands';
import { history_options } from './history-options';
import type { AppServices } from './services';

// What the flow needs from the app.
export type HistoryHost = {
	services: () => AppServices | undefined;
	// Closes the history panel.
	close: () => void;
	// Shows why a search or a resume failed.
	report: (message: string) => void;
	notice: (text: string) => void;
};

// The workspace history panel: its sessions, searching them and
// resuming one.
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
			this.#host.report(
				error instanceof Error ? error.message : String(error),
			);
			this.#host.close();
		}
	}

	resume(option: Choice) {
		try {
			this.#host.services()?.resume_session(option.id);
			this.#host.notice('Resumed · ' + option.label);
		} catch (error) {
			this.#host.report(
				error instanceof Error ? error.message : String(error),
			);
		}

		this.#host.close();
	}
}

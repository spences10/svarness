import { error_text } from '@svarness/core';
import type { NoticeContent } from '@svarness/view';

// What the app says about the last thing it did: a notice, an error, and the
// label of the work still running.
export class Feedback {
	busy = $state('');
	error = $state('');
	notice = $state<NoticeContent>();

	clear() {
		this.error = '';
		this.notice = '';
	}

	fail(cause: unknown) {
		this.error = error_text(cause);
	}

	// A panel closed, saying what it did or why it failed.
	closed(message?: string, failed?: boolean) {
		if (failed) this.error = message ?? '';
		else if (message) this.notice = message;
	}

	// Runs `work`, reporting a failure.
	attempt(work: () => void) {
		try {
			work();
		} catch (error) {
			this.fail(error);
		}
	}

	// Runs `work` under the label `label`; a failure is reported, and `failed`
	// hears of it first.
	async working(
		label: string,
		work: () => Promise<void>,
		failed?: () => void,
	) {
		this.busy = label;

		try {
			await work();
		} catch (error) {
			this.fail(error);
			failed?.();
		} finally {
			this.busy = '';
		}
	}
}

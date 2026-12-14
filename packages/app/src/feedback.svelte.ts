import type { NoticeContent } from '@svarness/presentation';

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

	fail(error: Error | string) {
		this.error = error instanceof Error ? error.message : error;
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
			this.fail(error instanceof Error ? error : String(error));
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
			this.fail(error instanceof Error ? error : String(error));
			failed?.();
		} finally {
			this.busy = '';
		}
	}
}

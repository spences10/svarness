import type { NoticeContent } from '@svarness/presentation';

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

	closed(message?: string, failed?: boolean) {
		if (failed) this.error = message ?? '';
		else if (message) this.notice = message;
	}

	attempt(work: () => void) {
		try {
			work();
		} catch (error) {
			this.fail(error instanceof Error ? error : String(error));
		}
	}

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

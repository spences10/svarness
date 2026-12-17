import type {
	ExtensionContext,
	ExtensionSessionEnd,
	ExtensionSessionStart,
} from '@svarness/domain/extension-api';
import type { FileRegistrations } from './registrations.ts';

export type ExtensionContextFor = (
	source: string,
) => ExtensionContext;

type Deliver = (file: string, label: string, run: () => void) => void;

export class ExtensionLifecycle {
	readonly #deliver: Deliver;
	readonly #files: readonly FileRegistrations[];
	readonly #signal: AbortSignal;
	#context?: ExtensionContextFor;
	#current?: ExtensionSessionStart;
	readonly #initialized = new WeakSet<FileRegistrations>();

	constructor(
		files: readonly FileRegistrations[],
		signal: AbortSignal,
		deliver: Deliver,
	) {
		this.#files = files;
		this.#signal = signal;
		this.#deliver = deliver;
	}

	ready(
		context: ExtensionContextFor,
		read?: () => ExtensionSessionStart,
	) {
		if (this.#context || this.#signal.aborted) return;
		this.#context = context;
		this.#signal.addEventListener(
			'abort',
			() => {
				this.#context = undefined;
			},
			{ once: true },
		);

		for (const file of this.#files) this.run_ready(file);

		if (read) this.#change(read);
	}

	run_ready({ file, ready }: FileRegistrations) {
		const context = this.#context;

		if (!context) return;

		for (const handler of ready.splice(0)) {
			if (this.#signal.aborted) return;
			this.#deliver(file, 'ready handler', () =>
				handler(context(file)),
			);
		}
	}

	publish(file: FileRegistrations) {
		this.run_ready(file);
		this.#initialized.add(file);
		this.start(file, file.session_start.slice());
	}

	start(
		owner: FileRegistrations,
		handlers: FileRegistrations['session_start'],
	) {
		const event = this.#current;

		if (
			!event ||
			event.signal.aborted ||
			!this.#initialized.has(owner)
		)
			return;

		for (const handler of handlers)
			this.#deliver(owner.file, 'session_start handler', () =>
				handler(event),
			);
	}

	#change(read: () => ExtensionSessionStart) {
		const session = read();
		const closing = this.#signal.aborted || session.signal.aborted;
		const previous = this.#current;
		this.#current = undefined;

		if (previous) {
			const end: ExtensionSessionEnd = Object.freeze({
				...previous,
				reason: closing ? 'dispose' : 'switch',
			});

			for (const { file, session_end } of this.#files)
				for (const handler of session_end.slice())
					this.#deliver(file, 'session_end handler', () =>
						handler(end),
					);
		}

		if (closing) return;
		const signal = AbortSignal.any([session.signal, this.#signal]);
		this.#current = Object.freeze({ ...session, signal });
		signal.addEventListener('abort', () => this.#change(read), {
			once: true,
		});

		// A listener registered during delivery already gets the current session.
		const starts = this.#files.map((file) => ({
			file,
			handlers: file.session_start.slice(),
		}));

		for (const { file, handlers } of starts)
			this.start(file, handlers);
	}
}

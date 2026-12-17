import type {
	ExtensionApi,
	ExtensionJson,
} from '@svarness/domain/extension-api';
import type { FileRegistrations } from './registrations.ts';

type Listener = (data: ExtensionJson) => Promise<void>;

export function extension_event_bus(
	signal: AbortSignal,
	notify: (message: string) => void,
) {
	const topics = new Map<string, Set<Listener>>();

	return function connect(
		file: Pick<FileRegistrations, 'file' | 'cleanup'>,
		published: () => boolean,
	): ExtensionApi['events'] {
		const subscriptions = new Set<() => void>();
		let closed = false;
		const live = () => !closed && !signal.aborted && published();

		file.cleanup.push(() => {
			closed = true;

			for (const stop of subscriptions) stop();
		});

		return {
			on(topic, handler) {
				if (closed || signal.aborted) return () => {};

				const listeners = topics.get(topic) ?? new Set<Listener>();

				const listen: Listener = async (data) => {
					if (!live()) return;

					try {
						await handler(structuredClone(data));
					} catch (error) {
						if (live())
							notify(
								`Extension event "${topic}" failed: ${file.file}: ${String(error)}`,
							);
					}
				};

				function stop() {
					if (!subscriptions.delete(stop)) return;
					listeners.delete(listen);

					if (!listeners.size) topics.delete(topic);
				}

				listeners.add(listen);
				topics.set(topic, listeners);
				subscriptions.add(stop);

				return stop;
			},
			emit(topic, data) {
				if (!live()) return;
				const listeners = topics.get(topic);

				if (!listeners) return;

				const snapshot = [...listeners];

				for (const listen of snapshot)
					if (listeners.has(listen)) void listen(data);
			},
		};
	};
}

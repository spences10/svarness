export type LocalServer = { url: string; stop(): void };

// Concurrent opens share one start; shutdown also closes a listener
// whose start is still in flight.
export function local_server(launch: () => Promise<LocalServer>) {
	let pending: Promise<LocalServer> | undefined;
	let running: string | undefined;

	return {
		async open(): Promise<string> {
			const start = (pending ??= launch());

			try {
				const { url } = await start;

				if (pending !== start) throw new Error('Session closed.');
				running = url;

				return url;
			} catch (error) {
				if (pending === start) pending = undefined;
				throw error;
			}
		},
		url: () => running,
		stop() {
			void pending?.then(
				(server) => server.stop(),
				() => {},
			);
			pending = undefined;
			running = undefined;
		},
	};
}

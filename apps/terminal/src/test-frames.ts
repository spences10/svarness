import type { testRender } from 'opentui-svelte';

// waitForFrame gives up after a fixed number of render passes, which a
// loaded machine can burn before background work finishes. Retry on
// wall-clock time instead.
type TestUi = Awaited<ReturnType<typeof testRender>>;

export function retry_frame_waits<T extends TestUi>(
	ui: T,
	ms = 10_000,
): T {
	const wait_for_pass = ui.waitForFrame.bind(ui);

	ui.waitForFrame = async (ready) => {
		const end = Date.now() + ms;

		for (;;) {
			try {
				return await wait_for_pass(ready);
			} catch (error) {
				if (Date.now() > end) throw error;
				await Bun.sleep(10);
			}
		}
	};

	return ui;
}

import type { testRender } from 'opentui-svelte';
import { setTimeout as sleep } from 'node:timers/promises';

// waitForFrame gives up after a fixed number of render passes, which a
// loaded machine can burn before background work finishes. Retry on
// wall-clock time instead.
type TestUi = Awaited<ReturnType<typeof testRender>>;

async function retry_until<R>(attempt: () => Promise<R>, ms: number) {
	const end = Date.now() + ms;

	for (;;) {
		try {
			return await attempt();
		} catch (error) {
			if (Date.now() > end) throw error;
			await sleep(10);
		}
	}
}

export function retry_frame_waits<T extends TestUi>(
	ui: T,
	ms = 10_000,
): T {
	const wait_for_pass = ui.waitForFrame.bind(ui);

	ui.waitForFrame = (ready) =>
		retry_until(() => wait_for_pass(ready), ms);

	return ui;
}

// The first frame that contains `text`, for slow background work such as a
// view compiling and importing on a cold cache.
export function frame_with(ui: TestUi, text: string, ms = 10_000) {
	return retry_until(
		() => ui.waitForFrame((frame) => frame.includes(text)),
		ms,
	);
}

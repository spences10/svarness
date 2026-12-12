import { until } from '@svarness/test-support';
import type { testRender } from 'opentui-svelte';

type TestUi = Awaited<ReturnType<typeof testRender>>;

type Matches = Parameters<TestUi['waitForFrame']>[0];

// Drive one frame per poll rather than retrying OpenTUI's pass budget.
async function wait_for_frame(
	ui: TestUi,
	ready: Matches,
	ms?: number,
	what = String(ready),
) {
	let frame = '';

	async function render() {
		await ui.renderOnce();
		frame = ui.captureCharFrame();

		return ready(frame);
	}

	await until(render, ms, `frame matching ${what}`);

	return frame;
}

export function retry_frame_waits<T extends TestUi>(
	ui: T,
	ms?: number,
): T {
	ui.waitForFrame = (ready) => wait_for_frame(ui, ready, ms);

	return ui;
}

export function frame_with(
	ui: TestUi,
	text: string | string[],
	ms?: number,
) {
	const texts = [text].flat();

	const ready = (frame: string) =>
		texts.every((t) => frame.includes(t));

	return wait_for_frame(ui, ready, ms, texts.join(', '));
}

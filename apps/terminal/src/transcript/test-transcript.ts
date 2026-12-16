import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import type { ChatMessage } from '@svarness/domain';
import { testRender } from 'opentui-svelte';
import App from '../app.svelte';
import { retry_frame_waits } from '../test/frames.ts';

export async function click_on(
	ui: Awaited<ReturnType<typeof testRender>>,
	frame: string,
	label: string,
) {
	const rows = frame.split('\n');
	const row = rows.findIndex((line) => line.includes(label));

	if (row < 0)
		throw new Error(`Missing click target: ${label}\n${frame}`);
	await ui.mockMouse.click(rows[row].indexOf(label), row);
}

export async function render_transcript({
	chat = new Conversation({ model: { async reply() {} } }),
	messages,
	width = 90,
	height = 40,
	activity,
	kitty = true,
}: {
	chat?: Conversation;
	messages?: ChatMessage[];
	width?: number;
	height?: number;
	activity?: 'expanded' | 'compact';
	kitty?: boolean;
}) {
	if (messages) chat.restore(messages);
	const settings = new Settings();

	if (activity) settings.activity_display = activity;

	const ui = await testRender(App, {
		width,
		height,
		kittyKeyboard: kitty,
		props: { conversation: chat, mode: 'Offline fixture', settings },
	});

	retry_frame_waits(ui);

	return {
		...ui,
		chat,
		settings,
		frame: (text: string) => ui.waitForFrame((s) => s.includes(text)),
		gone: (text: string) => ui.waitForFrame((s) => !s.includes(text)),
		ctrl: (key: string) => ui.mockInput.pressKey(key, { ctrl: true }),
		async [Symbol.asyncDispose]() {
			await ui.dispose();
			chat.dispose();
		},
	};
}

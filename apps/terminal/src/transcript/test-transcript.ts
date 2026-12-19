import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import type { ChatMessage } from '@svarness/domain';
import { testRender } from 'opentui-svelte';
import { render_app } from '../test/app.ts';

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

	const ui = await render_app(chat, {
		width,
		height,
		kitty,
		settings,
	});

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

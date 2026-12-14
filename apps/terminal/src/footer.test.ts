import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import type {
	ChatMessage,
	ChatModel,
	RequestRecord,
} from '@svarness/domain';
import { themes } from '@svarness/presentation';
import { testRender } from 'opentui-svelte';
import { RGBA } from 'opentui-svelte/core';
import { expect, test } from 'vite-plus/test';
import App from './app.svelte';
import Footer from './footer.svelte';
import { frame_with, retry_frame_waits } from './test/frames.ts';

const theme = themes[0];
const hint = '/ commands · ^T thinking · F2 settings';

const request = (over: Partial<RequestRecord>): RequestRecord => ({
	started_at: 0,
	ended_at: 1,
	input_tokens: 0,
	output_tokens: 10,
	cache_read_tokens: 0,
	cache_write_tokens: 0,
	cost_usd: 0,
	context_window: 200_000,
	...over,
});

const reply = (...requests: RequestRecord[]): ChatMessage => ({
	role: 'assistant',
	text: 'ok',
	telemetry: { requests, tools: [] },
});

async function footer(messages: ChatMessage[], width = 84) {
	const ui = retry_frame_waits(
		await testRender(Footer, {
			width,
			height: 3,
			props: { theme, hint, messages },
		}),
	);

	await ui.renderOnce();

	return ui;
}

const spans_of = (ui: Awaited<ReturnType<typeof footer>>) =>
	ui.captureSpans().lines.flatMap((line) => line.spans);

test('the footer shows the last request against the window, right of the hints', async () => {
	const ui = await footer([
		reply(
			request({
				input_tokens: 2000,
				cache_read_tokens: 38_000,
				cache_write_tokens: 2300,
			}),
		),
	]);

	try {
		const row = ui
			.captureCharFrame()
			.split('\n')
			.find((r) => r.includes('commands'));

		expect(row).toStartWith(hint);
		expect(row?.trimEnd()).toEndWith('42k / 200k · 21%');

		const meter = spans_of(ui).find((s) => s.text.includes('21%'));

		expect(meter?.fg.toInts()).toEqual(
			RGBA.fromHex(theme.muted).toInts(),
		);
	} finally {
		await ui.dispose();
	}
});

test('from 80 percent the meter takes the warning colour', async () => {
	const ui = await footer([
		reply(request({ input_tokens: 170_000 })),
	]);

	try {
		const meter = spans_of(ui).find((s) => s.text.includes('85%'));

		expect(meter?.text).toContain('170k / 200k · 85%');
		expect(meter?.fg.toInts()).toEqual(
			RGBA.fromHex(theme.warning).toInts(),
		);
	} finally {
		await ui.dispose();
	}
});

test('before a request, or with an unknown window, there is no meter', async () => {
	for (const messages of [
		[],
		[
			reply(
				request({ input_tokens: 5000, context_window: undefined }),
			),
		],
	]) {
		const ui = await footer(messages);

		try {
			const frame = ui.captureCharFrame();

			expect(frame).toContain(hint);
			expect(frame).not.toContain('%');
		} finally {
			await ui.dispose();
		}
	}
});

test('on a narrow terminal the hints give up columns and the meter stays whole', async () => {
	const ui = await footer(
		[reply(request({ input_tokens: 42_000 }))],
		40,
	);

	try {
		const row = ui
			.captureCharFrame()
			.split('\n')
			.find((r) => r.includes('commands'));

		expect(row?.trimEnd()).toEndWith('42k / 200k · 21%');
		expect(row).toContain('…');
	} finally {
		await ui.dispose();
	}
});

test('the app footer shows the meter once a reply has reported its request', async () => {
	const model: ChatModel = {
		async reply({ on_event }) {
			on_event({ type: 'text', delta: 'ok' });
			on_event({
				type: 'request',
				...request({ input_tokens: 1200, cache_read_tokens: 40_800 }),
			});
		},
	};

	const chat = new Conversation({ model });

	const ui = retry_frame_waits(
		await testRender(App, {
			width: 84,
			height: 24,
			kittyKeyboard: true,
			props: {
				conversation: chat,
				mode: 'Offline fixture',
				settings: new Settings(),
			},
		}),
	);

	try {
		await ui.renderOnce();
		expect(ui.captureCharFrame()).not.toContain('200k');
		await chat.send('hello');
		await frame_with(ui, '42k / 200k · 21%');
	} finally {
		await ui.dispose();
		chat.dispose();
	}
});

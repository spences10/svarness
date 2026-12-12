import {
	model_label,
	model_options,
} from '@svarness/app/model-choices';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { Conversation } from '@svarness/core';
import { open_model_access, type ModelAccess } from '@svarness/model';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import { afterAll, beforeAll, expect, test } from 'vite-plus/test';
import App from './app.svelte';
import { retry_frame_waits } from './test/frames.ts';

for (const key of Object.keys(process.env))
	if (/_API_KEY$|_TOKEN$/.test(key)) delete process.env[key];

let dir: string;
let access: ModelAccess;

beforeAll(async () => {
	dir = mkdtempSync(join(tmpdir(), 'svarness-picker-'));
	access = await open_model_access({
		auth_path: join(dir, 'svarness', 'auth.json'),
	});
});

afterAll(() => {
	delete process.env.OPENAI_API_KEY;
	delete process.env.FIREWORKS_API_KEY;
	rmSync(dir, { recursive: true });
});

function settings_store() {
	const data = new Map<string, string>();

	return {
		getSetting: (key: string) => data.get(key),
		setSetting(key: string, value?: string) {
			if (value === undefined) data.delete(key);
			else data.set(key, value);
		},
	};
}

async function mount(settings: Settings, width = 100) {
	const chat = new Conversation({ model: { async reply() {} } });

	const ui = await testRender(App, {
		width,
		height: 40,
		kittyKeyboard: true,
		props: {
			conversation: chat,
			mode: 'Live',
			settings,
			models: access,
		},
	});

	retry_frame_waits(ui);

	return { ui, chat, keys: ui.mockInput };
}

test('model choices show names, mark thinking, and filter on id and provider', async () => {
	process.env.OPENAI_API_KEY = 'sk-test';
	const options = await model_options(access);

	const reasoning = access
		.models('openai')
		.find((m) => m.thinking.length)!;

	const option = options.find(
		(o) => o.id === `openai/${reasoning.id}`,
	)!;

	expect(option.label).toBe(reasoning.name);
	expect(option.group).toBe('OpenAI');
	expect(option.marker).toBe('◆');
	expect(option.search).toContain(reasoning.id);
	expect(option.search).toContain('openai');
	expect(model_label(access, 'openai', reasoning.id)).toBe(
		reasoning.name,
	);
	expect(model_label(access, 'openai', 'gone')).toBe('openai/gone');
});

test('names that look the same get a short id', async () => {
	process.env.OPENAI_API_KEY = 'sk-test';
	process.env.FIREWORKS_API_KEY = 'fw-test';
	const options = await model_options(access);
	const count = new Map<string, number>();

	for (const o of options) {
		const key = o.label.toLowerCase();
		count.set(key, (count.get(key) ?? 0) + 1);
	}

	for (const o of options) {
		const twin = (count.get(o.label.toLowerCase()) ?? 0) > 1;
		expect(!!o.hint).toBe(twin);

		if (o.hint) expect(o.id.endsWith(o.hint)).toBe(true);
	}
});

test('/model groups under provider headings only with two providers', async () => {
	process.env.OPENAI_API_KEY = 'sk-test';
	delete process.env.FIREWORKS_API_KEY;
	const first = access.models('openai')[0];
	let ctx = await mount(new Settings(settings_store(), '/w', access));

	try {
		await ctx.keys.typeText('/model');
		ctx.keys.pressEnter();

		const one = await ctx.ui.waitForFrame((s) =>
			s.includes(first.name),
		);

		expect(one).not.toMatch(/^\s*│?\s*OpenAI\s*│?\s*$/m);
		expect(one).not.toContain('openai/');
		expect(one).toContain('◆ thinking');
	} finally {
		await ctx.ui.dispose();
		ctx.chat.dispose();
	}

	process.env.FIREWORKS_API_KEY = 'fw-test';
	ctx = await mount(new Settings(settings_store(), '/w', access));

	try {
		await ctx.keys.typeText('/model');
		ctx.keys.pressEnter();

		const two = await ctx.ui.waitForFrame((s) =>
			/^\s*│?\s*(OpenAI|Fireworks)\s*│?\s*$/m.test(s),
		);

		console.log(two);
		const id = access.models('fireworks')[0].id;
		await ctx.keys.typeText(id.slice(-10));

		const filtered = await ctx.ui.waitForFrame((s) =>
			/^\s*│?\s*Fireworks\s*│?\s*$/m.test(s),
		);

		expect(filtered).not.toMatch(/^\s*│?\s*OpenAI\s*│?\s*$/m);
	} finally {
		await ctx.ui.dispose();
		ctx.chat.dispose();
	}
});

test.each([48, 120])(
	'F2 saves the session model and thinking for new sessions at %i columns',
	async (width) => {
		const store = settings_store();
		const settings = new Settings(store, '/w', access);
		const other = new Settings(store, '/other', access);
		const { ui, keys, chat } = await mount(settings, width);

		try {
			await ui.renderOnce();
			keys.pressKey('F2');
			await ui.waitForFrame((s) => s.includes('Settings'));
			await keys.typeText('default');
			await ui.waitForFrame((s) => s.includes('› Save as default'));
			keys.pressEnter();
			await ui.waitForFrame((s) => s.includes('Choose a model'));
			expect(store.getSetting('model')).toBeUndefined();

			const choice = {
				provider: 'openai',
				model: 'test-model',
				thinking: 'high',
			} as const;

			settings.session_model.select(choice);
			expect(store.getSetting('model')).toBeUndefined();
			keys.pressEnter();
			await ui.waitForFrame((s) =>
				s.includes('Default for new sessions'),
			);
			expect(new Settings(store).session_model.value).toEqual(choice);
			expect(other.model).toBe('');
		} finally {
			await ui.dispose();
			chat.dispose();
		}
	},
);

test.each([60, 100])(
	'the header shows the effective model at %i columns',
	async (width) => {
		process.env.OPENAI_API_KEY = 'sk-test';
		const m = access.models('openai')[0];

		const override =
			width === 60 ? { provider: 'openai', model: m.id } : undefined;

		const settings = new Settings(
			settings_store(),
			'/w',
			access,
			override,
		);

		settings.set('provider', 'openai');
		settings.set('model', override ? 'saved-other' : m.id);
		const ctx = await mount(settings, width);

		try {
			const frame = await ctx.ui.waitForFrame((s) =>
				s.includes('SVARNESS'),
			);

			expect(frame).toContain(m.name.slice(0, 20));
			expect(frame).not.toContain(`openai/${m.id}`);
		} finally {
			await ctx.ui.dispose();
			ctx.chat.dispose();
		}
	},
);
